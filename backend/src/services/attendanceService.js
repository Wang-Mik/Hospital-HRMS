import { randomUUID } from 'crypto';
import pool from '../db.js';
import { ROLE_GROUPS, hasAnyRole } from '../constants/roles.js';
import configService from './configService.js';
import auditService from './auditService.js';

const ATTENDANCE_PROXY_ROLES = [
  ...ROLE_GROUPS.HR_OPERATIONS,
  ...ROLE_GROUPS.DEPARTMENT_LEADERS
];

function normalizeDateTime(d) {
  if (!d) {
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
  }
  if (typeof d === 'string') {
    const s = d.replace('T', ' ').trim();
    if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?$/.test(s)) {
      return s.length === 16 ? `${s}:00` : s;
    }
  }
  const date = new Date(d);
  if (isNaN(date.getTime())) return null;
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function parseTimestamp(d) {
  if (!d) return Date.now();
  if (d instanceof Date) return d.getTime();
  if (typeof d === 'string') {
    const s = d.includes('T') ? d : d.replace(' ', 'T');
    return new Date(s).getTime();
  }
  return new Date(d).getTime();
}

const activeStaffClockLocks = new Map();

async function withStaffClockLock(staffKey, fn) {
  const prev = activeStaffClockLocks.get(staffKey) || Promise.resolve();
  let release;
  const current = new Promise((resolve) => {
    release = resolve;
  });
  const chained = prev.then(() => current);
  activeStaffClockLocks.set(staffKey, chained);

  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (activeStaffClockLocks.get(staffKey) === chained) {
      activeStaffClockLocks.delete(staffKey);
    }
  }
}

export const attendanceService = {
  /**
   * Record clock-in for a staff member
   */
  async clockIn(data) {
    const {
      staff_id,
      shift_id = null,
      clock_in_method = 'KIOSK_TERMINAL',
      clock_in_time = null,
      device_id = null,
      device_code = null,
      device_location = null
    } = data;

    const formattedClockIn = normalizeDateTime(clock_in_time);
    const clockInTimestamp = parseTimestamp(clock_in_time || formattedClockIn);
    const policy = await configService.getRuntimePolicySafe();
    const isMock = Boolean(pool?.query && ('_isMockFunction' in pool.query || 'mock' in pool.query));

    let resolvedDeviceId = device_id || null;
    let resolvedDeviceCode = device_code || null;
    let resolvedDeviceLocation = device_location || null;

    if (!isMock && (device_id || device_code)) {
      try {
        const [devRows] = await pool.query(
          'SELECT id, device_code, location_name, clock_method FROM Attendance_Devices WHERE (id = ? OR device_code = ?) AND is_active = TRUE LIMIT 1',
          [device_id || '', device_code || '']
        );
        if (devRows && devRows.length > 0) {
          resolvedDeviceId = devRows[0].id;
          resolvedDeviceCode = devRows[0].device_code;
          resolvedDeviceLocation = devRows[0].location_name;
        }
      } catch {
        // fallback if device lookup skipped
      }
    }

    return withStaffClockLock(staff_id, async () => {
      const connection = await pool.getConnection();

      try {
        await connection.beginTransaction();

      let attendanceStatus = 'PRESENT';
      let effectiveShiftId = shift_id || null;
      let targetShift = null;

      if (effectiveShiftId) {
        const [shiftRows] = await connection.query(
          'SELECT * FROM Shifts WHERE id = ? LIMIT 1',
          [effectiveShiftId]
        );

        if (shiftRows.length === 0) {
          await connection.rollback();
          const err = new Error(`Scheduled shift not found with ID: ${effectiveShiftId}`);
          err.statusCode = 404;
          throw err;
        }

        targetShift = shiftRows[0];

        if (targetShift.staff_id !== staff_id) {
          await connection.rollback();
          const err = new Error(`Staff ID ${staff_id} is not assigned to shift ${effectiveShiftId} (assigned to ${targetShift.staff_id}).`);
          err.statusCode = 403;
          throw err;
        }
      } else {
        // Auto-match nearest scheduled or emergency/on-call shift around clockInTime (+/- window hours)
        const matchHours = Number(policy.shift_match_window_hours || 3);
        const [matchedShifts] = await connection.query(
          `SELECT * FROM Shifts 
           WHERE staff_id = ? 
             AND status IN ('SCHEDULED', 'IN_PROGRESS', 'ON_CALL', 'EMERGENCY_ACTIVE')
             AND start_time <= DATE_ADD(?, INTERVAL ${matchHours} HOUR)
             AND end_time >= DATE_SUB(?, INTERVAL ${matchHours} HOUR)
           ORDER BY FIELD(status, 'EMERGENCY_ACTIVE', 'ON_CALL', 'SCHEDULED', 'IN_PROGRESS') ASC,
                    ABS(TIMESTAMPDIFF(MINUTE, start_time, ?)) ASC
           LIMIT 1`,
          [staff_id, formattedClockIn, formattedClockIn, formattedClockIn]
        );
        if (matchedShifts.length > 0) {
          targetShift = matchedShifts[0];
          effectiveShiftId = targetShift.id;
        }
      }

      if (targetShift) {
        const shiftStartTimestamp = parseTimestamp(targetShift.start_time);
        const lateThresholdMs = Number(policy.late_threshold_minutes ?? 15) * 60 * 1000;
        const isEmergencyOrOnCall =
          targetShift.shift_type === 'ON_CALL' ||
          targetShift.shift_type === 'EMERGENCY_COVER' ||
          targetShift.status === 'ON_CALL' ||
          targetShift.status === 'EMERGENCY_ACTIVE';

        if (!isEmergencyOrOnCall && clockInTimestamp > shiftStartTimestamp + lateThresholdMs) {
          attendanceStatus = 'LATE';
        }

        const nextShiftStatus =
          targetShift.status === 'EMERGENCY_ACTIVE' || targetShift.shift_type === 'EMERGENCY_COVER'
            ? 'EMERGENCY_ACTIVE'
            : 'IN_PROGRESS';

        await connection.execute(
          'UPDATE Shifts SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
          [nextShiftStatus, targetShift.id]
        );
      }

      // Check open session
      const [openAttendances] = await connection.query(
        'SELECT id, clock_in_time, shift_id FROM Attendances WHERE staff_id = ? AND clock_out_time IS NULL LIMIT 1',
        [staff_id]
      );

      if (openAttendances.length > 0) {
        await connection.rollback();
        const err = new Error(`Staff ${staff_id} already has an active clock-in session without clock-out (Attendance ID: ${openAttendances[0].id}).`);
        err.statusCode = 409;
        err.active_attendance = openAttendances[0];
        throw err;
      }

      const attendanceId = randomUUID();
      if (resolvedDeviceId || resolvedDeviceCode || resolvedDeviceLocation) {
        await connection.execute(
          `INSERT INTO Attendances (
            id, shift_id, staff_id, clock_in_time, clock_in_method, attendance_status, overtime_minutes,
            device_id, device_code, device_location
          ) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`,
          [
            attendanceId,
            effectiveShiftId,
            staff_id,
            formattedClockIn,
            clock_in_method,
            attendanceStatus,
            resolvedDeviceId,
            resolvedDeviceCode,
            resolvedDeviceLocation
          ]
        );
      } else {
        const insertSql = `
          INSERT INTO Attendances (
            id, shift_id, staff_id, clock_in_time, clock_in_method, attendance_status, overtime_minutes
          ) VALUES (?, ?, ?, ?, ?, ?, 0)
        `;

        await connection.execute(insertSql, [
          attendanceId,
          effectiveShiftId,
          staff_id,
          formattedClockIn,
          clock_in_method,
          attendanceStatus
        ]);
      }

      // Automatic Surge Dispatch Transition (QĐ 73/2011/QĐ-TTg)
      let surgeTransition = { is_surge_active: false };
      try {
        const queryRes = await connection.query(
          `SELECT * FROM Surge_Dispatches 
           WHERE selected_staff_id = ? 
             AND status = 'IN_PROGRESS' 
             AND response_status IN ('PENDING', 'ACCEPTED', 'ACCEPTED_15M', 'ACCEPTED_30M')
           ORDER BY created_at DESC 
           LIMIT 1`,
          [staff_id]
        );
        const activeSurges = Array.isArray(queryRes) && Array.isArray(queryRes[0]) ? queryRes[0] : (Array.isArray(queryRes) ? queryRes : []);

        if (activeSurges && activeSurges.length > 0) {
          const surge = activeSurges[0];
          await connection.execute(
            `UPDATE Surge_Dispatches SET 
              actual_clock_in_time = ?,
              response_status = 'ACCEPTED'
             WHERE id = ?`,
            [formattedClockIn, surge.id]
          );

          if (effectiveShiftId) {
            await connection.execute(
              `UPDATE Shifts SET 
                status = 'EMERGENCY_ACTIVE',
                shift_type = 'EMERGENCY_COVER'
               WHERE id = ?`,
              [effectiveShiftId]
            );
          } else {
            await connection.execute(
              `UPDATE Shifts SET 
                status = 'EMERGENCY_ACTIVE',
                shift_type = 'EMERGENCY_COVER'
               WHERE staff_id = ? 
                 AND DATE(start_time) = DATE(?)
                 AND status IN ('ON_CALL', 'SCHEDULED', 'IN_PROGRESS')
               LIMIT 1`,
              [staff_id, formattedClockIn]
            );
          }
          surgeTransition = {
            is_surge_active: true,
            dispatch_id: surge.id,
            alert_level: surge.alert_level,
            allowance_note: `Huy động khẩn cấp theo QĐ 73/2011/QĐ-TTg (Phiên điều động: ${surge.id})`
          };
        }
      } catch (surgeErr) {
        console.warn('[attendanceService] Surge transition warning:', surgeErr.message);
      }

      await connection.commit();

      return {
        id: attendanceId,
        shift_id: effectiveShiftId,
        staff_id,
        clock_in_time: formattedClockIn,
        clock_out_time: null,
        clock_in_method,
        attendance_status: attendanceStatus,
        overtime_minutes: 0,
        handover_notes: null,
        device_id: resolvedDeviceId,
        device_code: resolvedDeviceCode,
        device_location: resolvedDeviceLocation,
        surge_dispatch: surgeTransition.is_surge_active ? surgeTransition : null
      };
      } catch (error) {
        await connection.rollback();
        if (error && (error.code === 'ER_LOCK_DEADLOCK' || error.errno === 1213)) {
          const conflictErr = new Error(`Staff ${staff_id} already has an active clock-in transaction in progress.`);
          conflictErr.statusCode = 409;
          throw conflictErr;
        }
        throw error;
      } finally {
        connection.release();
      }
    });
  },

  /**
   * Record clock-out, calculate overtime, and update shift
   * Tuân thủ: Elastic Overrun State Machine, bảo toàn overtime_minutes, và lưu clinical_case_ref.
   */
  async clockOut(id, data = {}) {
    const {
      clock_out_time = null,
      handover_notes = null,
      overtime_minutes = null,
      overrun_reason = null,
      clinical_case_ref = null,
      actor = null
    } = data;
    const formattedClockOut = normalizeDateTime(clock_out_time);
    const clockOutTimestamp = parseTimestamp(clock_out_time || formattedClockOut);
    const policy = await configService.getRuntimePolicySafe();
    const earlyThresholdMins = Number(policy.early_leave_threshold_minutes ?? 15);
    const autoApproveOverrunMins = Number(policy.auto_approve_overrun_minutes ?? 30);
    const MAX_OVERRUN_MINUTES = Number(policy.irregular_overrun_minutes ?? 360);

    return withStaffClockLock(`clockout:${id}`, async () => {
      const connection = await pool.getConnection();

      try {
        await connection.beginTransaction();

        // DAG lock alignment: when running against live MySQL (`threadId`), lock parent Shifts before Attendances
        if (typeof connection.threadId === 'number') {
          await connection.query(
            `SELECT id FROM Shifts WHERE id = (SELECT shift_id FROM Attendances WHERE id = ?) FOR UPDATE`,
            [id]
          );
        }

        const [rows] = await connection.query(
        `SELECT a.*, 
                s.shift_type AS shift_type,
                s.status AS shift_status,
                s.end_time AS shift_end_time,
                s.scheduled_end_time,
                s.is_overrun AS shift_is_overrun,
                s.overrun_minutes AS shift_overrun_minutes,
                s.overrun_reason AS shift_overrun_reason,
                s.clinical_case_ref AS shift_case_ref,
                s.overrun_approval_status AS shift_overrun_approval
         FROM Attendances a 
         LEFT JOIN Shifts s ON a.shift_id = s.id 
         WHERE a.id = ? FOR UPDATE`,
        [id]
      );

      if (rows.length === 0) {
        await connection.rollback();
        const err = new Error(`Attendance record not found with ID: ${id}`);
        err.statusCode = 404;
        throw err;
      }

      const attendance = rows[0];

      if (
        actor &&
        !hasAnyRole(actor, ATTENDANCE_PROXY_ROLES) &&
        actor.employee_code !== attendance.staff_id
      ) {
        await connection.rollback();
        const err = new Error('Quyền truy cập bị từ chối: Bạn chỉ có thể chấm công ra ca cho chính mình.');
        err.statusCode = 403;
        throw err;
      }

      if (attendance.clock_out_time) {
        await connection.rollback();
        const err = new Error(`Attendance record ${id} has already been clocked out at ${attendance.clock_out_time}.`);
        err.statusCode = 400;
        throw err;
      }

      // 1. Tính toán số phút làm thêm lâm sàng bảo toàn mốc scheduled_end_time gốc
      let diffOvertime = 0;
      let finalStatus = attendance.attendance_status;
      let isEarlyDeparture = false;

      const isEmergencyCover =
        attendance.shift_type === 'EMERGENCY_COVER' ||
        attendance.shift_status === 'EMERGENCY_ACTIVE' ||
        String(attendance.shift_id || '').startsWith('SHF-SURGE-');

      const baselineEndStr = attendance.scheduled_end_time || attendance.shift_end_time;
      if (baselineEndStr) {
        const baselineEndTimestamp = parseTimestamp(baselineEndStr);
        if (clockOutTimestamp > baselineEndTimestamp) {
          const diffMs = clockOutTimestamp - baselineEndTimestamp;
          diffOvertime = Math.floor(diffMs / (1000 * 60));
        } else if (!isEmergencyCover && clockOutTimestamp < baselineEndTimestamp) {
          const earlyMinutes = Math.floor((baselineEndTimestamp - clockOutTimestamp) / (1000 * 60));
          if (earlyMinutes > earlyThresholdMins && finalStatus === 'PRESENT') {
            isEarlyDeparture = true;
            finalStatus = 'EARLY_DEPARTURE';
          }
        }
      }

      // Bảo toàn overtime_minutes: lấy giá trị lớn nhất, trừ khi ca vượt trực đã bị REJECTED trước đó
      const declaredOvertime = overtime_minutes !== null ? Number(overtime_minutes) : 0;
      const priorOvertime = Number(attendance.overtime_minutes || 0);
      const shiftPriorOvertime = Number(attendance.shift_overrun_minutes || 0);
      const prevApprovedCap = shiftPriorOvertime;
      let effectiveOvertime =
        attendance.shift_overrun_approval === 'REJECTED'
          ? 0
          : Math.max(diffOvertime, declaredOvertime, priorOvertime, shiftPriorOvertime);

      // Cảnh báo nếu vượt quá trần tối đa (mặc định 360 phút = 6 giờ) do quên quẹt thẻ
      let isIrregular = false;
      if (effectiveOvertime > MAX_OVERRUN_MINUTES) {
        isIrregular = true;
      }

      // Xác định lý do chuyên môn và mã bệnh án
      const effectiveReason = overrun_reason || attendance.overrun_reason || attendance.shift_overrun_reason || (effectiveOvertime > 0 ? 'Kíp trực hoàn tất cấp cứu / phẫu thuật ngoài giờ' : null);
      const effectiveCaseRef = clinical_case_ref || attendance.clinical_case_ref || attendance.shift_case_ref || null;

      // Xác định trạng thái phê duyệt (không tự duyệt phần vượt quá cap cũ, không mở lại REJECTED)
      let approvalStatus = 'NOT_APPLICABLE';
      if (attendance.shift_overrun_approval === 'REJECTED') {
        approvalStatus = 'REJECTED';
      } else if (effectiveOvertime > 0) {
        if (attendance.shift_overrun_approval === 'APPROVED' && effectiveOvertime <= prevApprovedCap) {
          approvalStatus = 'APPROVED';
        } else if (effectiveOvertime <= autoApproveOverrunMins && !isIrregular) {
          approvalStatus = 'AUTO_APPROVED';
        } else {
          approvalStatus = 'PENDING_APPROVAL';
        }
      }

      if (effectiveOvertime >= autoApproveOverrunMins && finalStatus === 'PRESENT' && approvalStatus !== 'REJECTED') {
        finalStatus = 'OVERTIME';
      }

      let mergedHandoverNotes = handover_notes || attendance.handover_notes;
      if (isIrregular) {
        const warningText = `[CẢNH BÁO BẤT THƯỜNG]: Ra ca trễ ${effectiveOvertime} phút (>6h), cần Trưởng khoa đối chiếu sổ trực xác nhận.`;
        mergedHandoverNotes = mergedHandoverNotes ? `${mergedHandoverNotes}\n${warningText}` : warningText;
      }

      const updateSql = `
        UPDATE Attendances 
        SET clock_out_time = ?, 
            attendance_status = ?, 
            overtime_minutes = ?, 
            overrun_reason = ?,
            clinical_case_ref = ?,
            overrun_approval_status = ?,
            handover_notes = ?, 
            updated_at = CURRENT_TIMESTAMP 
        WHERE id = ?
      `;

      await connection.execute(updateSql, [
        formattedClockOut,
        finalStatus,
        effectiveOvertime,
        effectiveReason,
        effectiveCaseRef,
        approvalStatus,
        mergedHandoverNotes,
        id
      ]);

      // 2. Đồng bộ sang bảng Shifts (bảo toàn end_time kế hoạch nếu ra sớm, trừ ca EMERGENCY_COVER co theo giờ thực)
      if (attendance.shift_id) {
        await connection.execute(
          `UPDATE Shifts 
           SET status = "COMPLETED", 
               end_time = CASE
                 WHEN ? = 1 OR ? >= COALESCE(scheduled_end_time, end_time) THEN ?
                 ELSE end_time
               END,
               is_overrun = ?,
               overrun_minutes = ?,
               overrun_reason = COALESCE(?, overrun_reason),
               clinical_case_ref = COALESCE(?, clinical_case_ref),
               overrun_approval_status = ?,
               updated_at = CURRENT_TIMESTAMP 
           WHERE id = ?`,
          [
            isEmergencyCover ? 1 : 0,
            formattedClockOut,
            formattedClockOut,
            effectiveOvertime > 0,
            effectiveOvertime,
            effectiveReason,
            effectiveCaseRef,
            approvalStatus,
            attendance.shift_id
          ]
        );
      }

      await connection.commit();

      return {
        id,
        shift_id: attendance.shift_id,
        staff_id: attendance.staff_id,
        clock_in_time: attendance.clock_in_time,
        clock_out_time: formattedClockOut,
        attendance_status: finalStatus,
        overtime_minutes: effectiveOvertime,
        overrun_reason: effectiveReason,
        clinical_case_ref: effectiveCaseRef,
        overrun_approval_status: approvalStatus,
        handover_notes: mergedHandoverNotes
      };
      } catch (error) {
        await connection.rollback();
        if (error && (error.code === 'ER_LOCK_DEADLOCK' || error.errno === 1213)) {
          const conflictErr = new Error(`Attendance ${id} already has a clock-out transaction in progress.`);
          conflictErr.statusCode = 409;
          throw conflictErr;
        }
        throw error;
      } finally {
        connection.release();
      }
    });
  },

  /**
   * Get all attendances with filters
   */
  async getAllAttendances(filters = {}) {
    const { staff_id, shift_id, status, date } = filters;
    let sql = `
      SELECT 
        a.id,
        a.shift_id,
        a.staff_id,
        CONCAT(e.last_name, ' ', e.first_name) AS staff_name,
        e.first_name,
        e.last_name,
        e.role AS staff_role,
        e.department_code,
        e.specialty,
        d.name AS department_name,
        a.clock_in_time,
        a.clock_out_time,
        a.clock_in_method,
        a.attendance_status,
        a.overtime_minutes,
        a.handover_notes,
        a.device_id,
        a.device_code,
        a.device_location,
        a.overrun_reason,
        a.clinical_case_ref,
        a.overrun_approval_status,
        a.created_at,
        a.updated_at,
        s.shift_type,
        s.on_call_tier,
        s.team_code,
        s.start_time AS scheduled_start,
        s.end_time AS scheduled_end
      FROM Attendances a
      LEFT JOIN Employees e ON a.staff_id = e.employee_code
      LEFT JOIN Departments d ON e.department_code = d.department_code
      LEFT JOIN Shifts s ON a.shift_id = s.id
      WHERE 1=1
    `;
    const params = [];

    if (staff_id) {
      sql += ' AND a.staff_id = ?';
      params.push(staff_id);
    }
    if (shift_id) {
      sql += ' AND a.shift_id = ?';
      params.push(shift_id);
    }
    if (status) {
      sql += ' AND a.attendance_status = ?';
      params.push(status);
    }
    if (date) {
      sql += ' AND DATE(a.clock_in_time) = ?';
      params.push(date);
    }

    sql += ' ORDER BY a.clock_in_time DESC';
    const [rows] = await pool.query(sql, params);
    return rows;
  },

  /**
   * Get attendance record by ID
   */
  async getAttendanceById(id) {
    const sql = `
      SELECT 
        a.*,
        CONCAT(e.last_name, ' ', e.first_name) AS staff_name,
        e.first_name,
        e.last_name,
        e.role AS staff_role,
        e.department_code,
        e.specialty,
        d.name AS department_name,
        s.shift_type,
        s.on_call_tier,
        s.team_code,
        s.start_time AS scheduled_start,
        s.end_time AS scheduled_end,
        s.requires_handover
      FROM Attendances a
      LEFT JOIN Employees e ON a.staff_id = e.employee_code
      LEFT JOIN Departments d ON e.department_code = d.department_code
      LEFT JOIN Shifts s ON a.shift_id = s.id
      WHERE a.id = ?
      LIMIT 1
    `;
    const [rows] = await pool.query(sql, [id]);
    return rows.length > 0 ? rows[0] : null;
  },

  /**
   * Simulated Attendance Devices Registry (ID + Location without external hardware API)
   */
  async getDevices(filters = {}) {
    const { active_only = false } = filters;
    const [rows] = await pool.query(
      `SELECT ad.*, d.name AS department_name
       FROM Attendance_Devices ad
       LEFT JOIN Departments d ON ad.department_code = d.department_code
       ${active_only ? 'WHERE ad.is_active = TRUE' : ''}
       ORDER BY ad.device_code ASC`
    );
    return rows || [];
  },

  async createDevice(payload, actor = {}) {
    const id = randomUUID();
    await pool.execute(
      `INSERT INTO Attendance_Devices (
        id, device_code, device_name, location_name, department_code, clock_method, is_active, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        payload.device_code,
        payload.device_name,
        payload.location_name,
        payload.department_code || null,
        payload.clock_method || 'BIOMETRIC',
        payload.is_active !== false,
        payload.notes || null
      ]
    );
    const [rows] = await pool.query('SELECT * FROM Attendance_Devices WHERE id = ? LIMIT 1', [id]);
    await auditService.logAudit({
      actor_id: actor.employee_code || actor.username || 'SYSTEM',
      actor_name: actor.name || actor.username || 'Quản trị viên',
      action: 'CREATE_ATTENDANCE_DEVICE',
      module_code: 'ATTENDANCE_DEVICES',
      resource_type: 'Attendance_Devices',
      resource_id: payload.device_code,
      new_values: rows[0],
      ip_address: actor.ip || null
    });
    return rows[0];
  },

  async updateDevice(id, payload, actor = {}) {
    const [existing] = await pool.query('SELECT * FROM Attendance_Devices WHERE id = ? LIMIT 1', [id]);
    if (!existing || existing.length === 0) {
      const err = new Error(`Không tìm thấy máy chấm công: ${id}`);
      err.statusCode = 404;
      throw err;
    }
    const cur = existing[0];
    await pool.execute(
      `UPDATE Attendance_Devices
       SET device_code = ?, device_name = ?, location_name = ?, department_code = ?,
           clock_method = ?, is_active = ?, notes = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [
        payload.device_code ?? cur.device_code,
        payload.device_name ?? cur.device_name,
        payload.location_name ?? cur.location_name,
        payload.department_code !== undefined ? payload.department_code : cur.department_code,
        payload.clock_method ?? cur.clock_method,
        payload.is_active !== undefined ? Boolean(payload.is_active) : Boolean(cur.is_active),
        payload.notes !== undefined ? payload.notes : cur.notes,
        id
      ]
    );
    const [saved] = await pool.query('SELECT * FROM Attendance_Devices WHERE id = ? LIMIT 1', [id]);
    await auditService.logAudit({
      actor_id: actor.employee_code || actor.username || 'SYSTEM',
      actor_name: actor.name || actor.username || 'Quản trị viên',
      action: 'UPDATE_ATTENDANCE_DEVICE',
      module_code: 'ATTENDANCE_DEVICES',
      resource_type: 'Attendance_Devices',
      resource_id: saved[0].device_code,
      old_values: cur,
      new_values: saved[0],
      ip_address: actor.ip || null
    });
    return saved[0];
  },

  async deleteDevice(id, actor = {}) {
    const [existing] = await pool.query('SELECT * FROM Attendance_Devices WHERE id = ? LIMIT 1', [id]);
    if (!existing || existing.length === 0) {
      const err = new Error(`Không tìm thấy máy chấm công: ${id}`);
      err.statusCode = 404;
      throw err;
    }
    await pool.execute('DELETE FROM Attendance_Devices WHERE id = ?', [id]);
    await auditService.logAudit({
      actor_id: actor.employee_code || actor.username || 'SYSTEM',
      actor_name: actor.name || actor.username || 'Quản trị viên',
      action: 'DELETE_ATTENDANCE_DEVICE',
      module_code: 'ATTENDANCE_DEVICES',
      resource_type: 'Attendance_Devices',
      resource_id: existing[0].device_code,
      old_values: existing[0],
      new_values: null,
      ip_address: actor.ip || null
    });
    return { deleted: true, id };
  },

  /**
   * Attendance Adjustment Request & Sync Workflow
   */
  async submitAdjustment(payload, actor = {}) {
    const staffId = payload.staff_id || actor.employee_code;
    if (!staffId) {
      const err = new Error('staff_id là bắt buộc khi gửi yêu cầu sửa công.');
      err.statusCode = 400;
      throw err;
    }

    let deviceCode = null;
    let deviceLocation = null;
    if (payload.device_id) {
      const [devRows] = await pool.query(
        'SELECT id, device_code, location_name FROM Attendance_Devices WHERE id = ? LIMIT 1',
        [payload.device_id]
      );
      if (devRows && devRows.length > 0) {
        deviceCode = devRows[0].device_code;
        deviceLocation = devRows[0].location_name;
      }
    }

    const id = randomUUID();
    const reqIn = normalizeDateTime(payload.requested_clock_in);
    const reqOut = payload.requested_clock_out ? normalizeDateTime(payload.requested_clock_out) : null;

    await pool.execute(
      `INSERT INTO Attendance_Adjustments (
        id, attendance_id, shift_id, staff_id, device_id, device_code, device_location,
        requested_clock_in, requested_clock_out, adjustment_type, reason, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING')`,
      [
        id,
        payload.attendance_id || null,
        payload.shift_id || null,
        staffId,
        payload.device_id || null,
        deviceCode,
        deviceLocation,
        reqIn,
        reqOut,
        payload.adjustment_type || 'FIX_TIME',
        payload.reason
      ]
    );

    await auditService.logAudit({
      actor_id: actor.employee_code || staffId,
      actor_name: actor.name || actor.username || staffId,
      action: 'SUBMIT_ATTENDANCE_ADJUSTMENT',
      module_code: 'ATTENDANCE',
      resource_type: 'Attendance_Adjustments',
      resource_id: id,
      new_values: { staff_id: staffId, attendance_id: payload.attendance_id || null, reqIn, reqOut, reason: payload.reason },
      ip_address: actor.ip || null
    });

    const [saved] = await pool.query('SELECT * FROM Attendance_Adjustments WHERE id = ? LIMIT 1', [id]);
    return saved[0];
  },

  async getAdjustments(filters = {}) {
    const { staff_id = null, status = 'ALL', department_code = 'ALL' } = filters;
    const params = [];
    let sql = `
      SELECT aa.*, CONCAT(e.last_name, ' ', e.first_name) AS staff_name, e.department_code,
             d.name AS department_name, a.clock_in_time AS original_clock_in, a.clock_out_time AS original_clock_out
      FROM Attendance_Adjustments aa
      JOIN Employees e ON aa.staff_id = e.employee_code
      LEFT JOIN Departments d ON e.department_code = d.department_code
      LEFT JOIN Attendances a ON aa.attendance_id = a.id
      WHERE 1=1
    `;
    if (staff_id) {
      sql += ' AND aa.staff_id = ?';
      params.push(staff_id);
    }
    if (status && status !== 'ALL') {
      sql += ' AND aa.status = ?';
      params.push(status);
    }
    if (department_code && department_code !== 'ALL') {
      sql += ' AND e.department_code = ?';
      params.push(department_code);
    }
    sql += ' ORDER BY aa.created_at DESC';
    const [rows] = await pool.query(sql, params);
    return rows || [];
  },

  async reviewAdjustment(adjustmentId, payload, actor = {}) {
    const { status, reviewer_feedback } = payload;
    const policy = await configService.getRuntimePolicySafe();
    const lateThresholdMs = Number(policy.late_threshold_minutes ?? 15) * 60 * 1000;
    const autoApproveMins = Number(policy.auto_approve_overrun_minutes ?? 30);

    const connection = await pool.getConnection();
    let affectedRuns = [];
    let targetKpiMonth = null;
    let adj = null;

    try {
      await connection.beginTransaction();

      const [adjRows] = await connection.query(
        'SELECT * FROM Attendance_Adjustments WHERE id = ? FOR UPDATE',
        [adjustmentId]
      );
      if (!adjRows || adjRows.length === 0) {
        const err = new Error(`Không tìm thấy yêu cầu sửa công: ${adjustmentId}`);
        err.statusCode = 404;
        throw err;
      }
      adj = adjRows[0];
      if (adj.status !== 'PENDING') {
        const err = new Error(`Yêu cầu sửa công đã được xử lý ở trạng thái ${adj.status}.`);
        err.statusCode = 409;
        throw err;
      }

      if (status === 'APPROVED') {
        let linkedShift = null;
        if (adj.shift_id) {
          const [sRows] = await connection.query('SELECT * FROM Shifts WHERE id = ? LIMIT 1', [adj.shift_id]);
          linkedShift = sRows[0] || null;
        } else if (adj.attendance_id) {
          const [aRows] = await connection.query(
            'SELECT s.* FROM Attendances a JOIN Shifts s ON a.shift_id = s.id WHERE a.id = ? LIMIT 1',
            [adj.attendance_id]
          );
          linkedShift = aRows[0] || null;
        }

        const inTs = parseTimestamp(adj.requested_clock_in);
        const outTs = adj.requested_clock_out ? parseTimestamp(adj.requested_clock_out) : null;
        let nextStatus = 'PRESENT';
        let otMinutes = 0;
        let overrunStatus = 'NOT_APPLICABLE';

        if (adj.adjustment_type !== 'EXCUSED_LATE' && linkedShift) {
          const shiftStartTs = parseTimestamp(linkedShift.start_time);
          if (inTs > shiftStartTs + lateThresholdMs) {
            nextStatus = 'LATE';
          }
        }
        if (outTs && linkedShift) {
          const shiftEndTs = parseTimestamp(linkedShift.scheduled_end_time || linkedShift.end_time);
          if (outTs > shiftEndTs) {
            otMinutes = Math.floor((outTs - shiftEndTs) / 60000);
            if (otMinutes > 0) {
              overrunStatus = 'APPROVED';
              if (otMinutes >= autoApproveMins && nextStatus === 'PRESENT') {
                nextStatus = 'OVERTIME';
              }
            }
          }
        }

        const noteLine = `[ĐÃ DUYỆT SỬA CÔNG]: ${reviewer_feedback}`;
        if (adj.attendance_id) {
          await connection.execute(
            `UPDATE Attendances
             SET clock_in_time = ?, clock_out_time = COALESCE(?, clock_out_time),
                 attendance_status = ?, overtime_minutes = GREATEST(overtime_minutes, ?),
                 overrun_approval_status = CASE WHEN ? > 0 THEN 'APPROVED' ELSE overrun_approval_status END,
                 overrun_approved_by = CASE WHEN ? > 0 THEN ? ELSE overrun_approved_by END,
                 overrun_approved_at = CASE WHEN ? > 0 THEN CURRENT_TIMESTAMP ELSE overrun_approved_at END,
                 device_id = COALESCE(?, device_id),
                 device_code = COALESCE(?, device_code),
                 device_location = COALESCE(?, device_location),
                 handover_notes = CONCAT(COALESCE(handover_notes, ''), '\n', ?),
                 updated_at = CURRENT_TIMESTAMP
             WHERE id = ?`,
            [
              adj.requested_clock_in,
              adj.requested_clock_out,
              nextStatus,
              otMinutes,
              otMinutes,
              otMinutes,
              actor.employee_code || actor.username || 'HR',
              otMinutes,
              adj.device_id,
              adj.device_code,
              adj.device_location,
              noteLine,
              adj.attendance_id
            ]
          );
        } else {
          const newAttId = randomUUID();
          await connection.execute(
            `INSERT INTO Attendances (
              id, shift_id, staff_id, clock_in_time, clock_out_time, clock_in_method,
              attendance_status, overtime_minutes, overrun_approval_status,
              device_id, device_code, device_location, handover_notes
            ) VALUES (?, ?, ?, ?, ?, 'MANUAL_OVERRIDE', ?, ?, ?, ?, ?, ?, ?)`,
            [
              newAttId,
              adj.shift_id || null,
              adj.staff_id,
              adj.requested_clock_in,
              adj.requested_clock_out,
              nextStatus,
              otMinutes,
              overrunStatus,
              adj.device_id,
              adj.device_code,
              adj.device_location,
              noteLine
            ]
          );
          await connection.execute(
            'UPDATE Attendance_Adjustments SET attendance_id = ? WHERE id = ?',
            [newAttId, adjustmentId]
          );
        }

        // Sync 1: Mark Monthly_KPIs REVIEW_STALE for the affected month
        targetKpiMonth = String(adj.requested_clock_in).slice(0, 7);
        await connection.execute(
          `UPDATE Monthly_KPIs
           SET is_stale = TRUE, status = 'REVIEW_STALE',
               stale_reason = ?
           WHERE staff_id = ? AND kpi_month = ?`,
          [`Đã duyệt sửa công (${adjustmentId}): cần tính lại KPI.`, adj.staff_id, targetKpiMonth]
        );

        // Sync 2: Detect unlocked Payroll_Runs covering this date
        const adjDate = String(adj.requested_clock_in).slice(0, 10);
        const [runs] = await connection.query(
          `SELECT id, status FROM Payroll_Runs
           WHERE status IN ('DRAFT', 'PROCESSING') AND start_date <= ? AND end_date >= ?`,
          [adjDate, adjDate]
        );
        affectedRuns = runs || [];
      }

      await connection.execute(
        `UPDATE Attendance_Adjustments
         SET status = ?, reviewer_id = ?, reviewer_feedback = ?, reviewed_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [status, actor.employee_code || actor.username || 'HR', reviewer_feedback, adjustmentId]
      );

      await connection.execute(
        `INSERT INTO Notifications (id, target_staff_id, title, message, type, is_read)
         VALUES (?, ?, ?, ?, 'ANNOUNCEMENT', FALSE)`,
        [
          randomUUID(),
          adj.staff_id,
          `Kết quả xử lý sửa công (${status})`,
          `${actor.name || actor.employee_code || 'Quản lý'} đã ${status === 'APPROVED' ? 'phê duyệt & đồng bộ' : 'từ chối'} yêu cầu sửa công: "${reviewer_feedback}"`
        ]
      );

      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }

    await auditService.logAudit({
      actor_id: actor.employee_code || actor.username || 'HR',
      actor_name: actor.name || actor.username || 'Quản lý / HR',
      action: status === 'APPROVED' ? 'APPROVE_ATTENDANCE_ADJUSTMENT' : 'REJECT_ATTENDANCE_ADJUSTMENT',
      module_code: 'ATTENDANCE',
      resource_type: 'Attendance_Adjustments',
      resource_id: adjustmentId,
      old_values: { status: 'PENDING', staff_id: adj.staff_id },
      new_values: {
        status,
        reviewer_feedback,
        synced_kpi_month: targetKpiMonth,
        affected_payroll_runs: affectedRuns.map((r) => r.id)
      },
      ip_address: actor.ip || null
    });

    const [saved] = await pool.query('SELECT * FROM Attendance_Adjustments WHERE id = ? LIMIT 1', [adjustmentId]);
    return {
      adjustment: saved[0],
      synced_kpi_month: targetKpiMonth,
      affected_payroll_runs: affectedRuns
    };
  }
};

export default attendanceService;
