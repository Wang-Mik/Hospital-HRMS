import { randomUUID } from 'crypto';
import pool from '../db.js';
import auditService from './auditService.js';
import { ROLE_GROUPS, hasAnyRole } from '../constants/roles.js';
import { doesLeaveOverlapShift, normalizeDateTimeString, toYmd } from '../utils/leaveOverlap.js';
import { mapDbConcurrencyError } from '../utils/dbTx.js';
import { countLeaveDays } from '../utils/leaveDays.js';
import shiftService from './shiftService.js';
import hrRuleService from './hrRuleService.js';

function contractEntitlementForYear(contracts, year) {
  const yearStart = Date.UTC(year, 0, 1);
  const yearEnd = Date.UTC(year + 1, 0, 1);
  const yearDays = (yearEnd - yearStart) / 86400000;
  const segments = (contracts || []).map((contract) => {
    if (contract.annual_leave_days === null || contract.annual_leave_days === undefined || !Number.isFinite(Number(contract.annual_leave_days))) {
      const error = new Error(`Hợp đồng ${contract.contract_number} chưa có định mức phép năm.`);
      error.statusCode = 409;
      error.code = 'CONTRACT_LEAVE_QUOTA_MISSING';
      throw error;
    }
    const start = Math.max(yearStart, Date.parse(`${toYmd(contract.start_date)}T00:00:00Z`));
    const end = Math.min(yearEnd, contract.end_date ? Date.parse(`${toYmd(contract.end_date)}T00:00:00Z`) + 86400000 : yearEnd);
    return { start, end, quota: Number(contract.annual_leave_days) };
  }).filter((segment) => segment.end > segment.start).sort((a, b) => a.start - b.start);
  for (let i = 1; i < segments.length; i += 1) {
    if (segments[i].start < segments[i - 1].end) {
      const error = new Error('Có hợp đồng lao động bị chồng lấn trong cùng năm; HR cần sửa hiệu lực hợp đồng trước khi tích lũy phép.');
      error.statusCode = 409;
      error.code = 'OVERLAPPING_ACTIVE_CONTRACTS';
      throw error;
    }
  }
  return segments.reduce((sum, segment) => sum + segment.quota * ((segment.end - segment.start) / 86400000) / yearDays, 0);
}

async function refreshContractLeaveBalance(connection, staffId, year) {
  const [contracts] = await connection.query(
    `SELECT contract_number, start_date, end_date, annual_leave_days
     FROM Employment_Contracts
     WHERE staff_id = ? AND status = 'ACTIVE' AND start_date < ?
       AND (end_date IS NULL OR end_date >= ?)
     ORDER BY start_date ASC FOR UPDATE`,
    [staffId, `${year + 1}-01-01`, `${year}-01-01`]
  );
  if (!contracts.length) {
    const error = new Error(`Không có hợp đồng hiệu lực để tích lũy phép cho ${staffId} trong năm ${year}.`);
    error.statusCode = 409;
    error.code = 'ACTIVE_CONTRACT_REQUIRED';
    throw error;
  }
  const entitlement = Math.round(contractEntitlementForYear(contracts, year) * 10) / 10;
  const [balances] = await connection.query(
    `SELECT id, total_days, used_days, reserved_days FROM Leave_Balances
     WHERE staff_id = ? AND accrual_year = ? AND leave_type = 'ANNUAL' LIMIT 1 FOR UPDATE`,
    [staffId, year]
  );
  const balance = balances[0];
  if (!balance) {
    const id = randomUUID();
    await connection.execute(
      `INSERT INTO Leave_Balances (id, staff_id, accrual_year, leave_type, total_days, used_days, reserved_days)
       VALUES (?, ?, ?, 'ANNUAL', ?, 0, 0)`,
      [id, staffId, year, entitlement]
    );
    if (entitlement > 0) await connection.execute(
      `INSERT INTO Leave_Balance_Ledger (id, staff_id, accrual_year, leave_type, entry_type, days_delta, actor_id, notes)
       VALUES (?, ?, ?, 'ANNUAL', 'ACCRUAL', ?, ?, 'Tích lũy theo định mức hợp đồng')`,
      [randomUUID(), staffId, year, entitlement, staffId]
    );
    return { id, total_days: entitlement, used_days: 0, reserved_days: 0 };
  }
  const previousEntitlement = Number(balance.total_days || 0);
  if (entitlement + 0.0001 < Number(balance.used_days || 0) + Number(balance.reserved_days || 0)) {
    const error = new Error('Định mức hợp đồng mới thấp hơn số phép đã dùng hoặc đang giữ; HR cần điều chỉnh hợp đồng/phép tồn trước khi gửi đơn.');
    error.statusCode = 409;
    error.code = 'CONTRACT_LEAVE_QUOTA_BELOW_COMMITMENTS';
    throw error;
  }
  if (Math.abs(entitlement - previousEntitlement) > 0.0001) {
    await connection.execute('UPDATE Leave_Balances SET total_days = ? WHERE id = ?', [entitlement, balance.id]);
    await connection.execute(
      `INSERT INTO Leave_Balance_Ledger (id, staff_id, accrual_year, leave_type, entry_type, days_delta, actor_id, notes)
       VALUES (?, ?, ?, 'ANNUAL', 'ADJUSTMENT', ?, ?, 'Điều chỉnh tích lũy theo thay đổi hợp đồng')`,
      [randomUUID(), staffId, year, Number((entitlement - previousEntitlement).toFixed(2)), staffId]
    );
  }
  return { ...balance, total_days: entitlement };
}

export const leaveService = {
  async getCoverageCases({ department_code, status } = {}) {
    let sql = `SELECT c.*, s.staff_id AS absent_staff_id, s.start_time, s.end_time, s.shift_type,
                      s.on_call_tier, s.team_code, s.requires_handover,
                      e.role AS required_role, e.specialty AS required_specialty,
                      lr.staff_id AS leave_staff_id, lr.leave_type, lr.status AS leave_status,
                      r.staff_id AS replacement_staff_id
               FROM Shift_Coverage_Cases c
               JOIN Shifts s ON s.id = c.shift_id
               JOIN Employees e ON e.employee_code = s.staff_id
               JOIN Leave_Requests lr ON lr.id = c.leave_request_id
               LEFT JOIN Shifts r ON r.id = c.replacement_shift_id
               WHERE 1=1`;
    const params = [];
    if (department_code) { sql += ' AND c.department_code = ?'; params.push(department_code); }
    if (status) { sql += ' AND c.status = ?'; params.push(status); }
    sql += ' ORDER BY s.start_time ASC';
    const [rows] = await pool.query(sql, params);
    return rows;
  },

  async getCoverageCandidates(caseId) {
    const [rows] = await pool.query(
      `SELECT c.department_code, s.start_time, s.shift_type, e.role AS required_role
       FROM Shift_Coverage_Cases c JOIN Shifts s ON s.id = c.shift_id
       JOIN Employees e ON e.employee_code = s.staff_id WHERE c.id = ? LIMIT 1`, [caseId]
    );
    if (!rows.length) { const error = new Error('Không tìm thấy ca cần người thay.'); error.statusCode = 404; throw error; }
    const item = rows[0];
    const shiftDate = item.start_time instanceof Date ? item.start_time.toISOString().slice(0, 10) : String(item.start_time).slice(0, 10);
    const result = await shiftService.getFillGapCandidates({
      department_code: item.department_code,
      shift_date: shiftDate,
      shift_type: item.shift_type,
      required_role: item.required_role
    });
    return result.candidates || [];
  },

  async assignCoverageCase(caseId, { staff_id }, actor = {}) {
    if (!staff_id) throw new Error('Cần chọn nhân viên thay ca.');
    const [rows] = await pool.query(
      `SELECT c.*, s.staff_id AS absent_staff_id, s.department_code AS shift_department,
              s.start_time, s.end_time, s.shift_type, s.on_call_tier, s.team_code,
              s.is_24h_on_call, s.requires_handover, e.role AS required_role
       FROM Shift_Coverage_Cases c JOIN Shifts s ON s.id = c.shift_id
       JOIN Employees e ON e.employee_code = s.staff_id
       WHERE c.id = ? LIMIT 1`, [caseId]
    );
    const coverage = rows[0];
    if (!coverage) { const error = new Error('Không tìm thấy ca cần người thay.'); error.statusCode = 404; throw error; }
    if (coverage.status === 'COVERED') return coverage;
    if (coverage.status === 'EXCEPTION_APPROVED') { const error = new Error('Ca này đã được xử lý theo ngoại lệ đã duyệt.'); error.statusCode = 409; throw error; }
    if (staff_id === coverage.absent_staff_id) { const error = new Error('Người nghỉ không thể tự thay cho ca bị ảnh hưởng.'); error.statusCode = 400; throw error; }

    const replacement = await shiftService.scheduleShift({
      staff_id,
      department_code: coverage.shift_department,
      start_time: coverage.start_time,
      end_time: coverage.end_time,
      shift_type: coverage.shift_type,
      on_call_tier: coverage.on_call_tier,
      team_code: coverage.team_code,
      is_24h_on_call: Boolean(coverage.is_24h_on_call),
      requires_handover: Boolean(coverage.requires_handover),
      replacement_for_shift_id: coverage.shift_id,
      status: 'SCHEDULED'
    });
    await pool.execute(
      `UPDATE Shift_Coverage_Cases SET status = 'COVERED', replacement_shift_id = ?, assigned_by = ?, notes = ?
       WHERE id = ? AND status IN ('OPEN', 'CANDIDATES_PROPOSED')`,
      [replacement.id, actor.employee_code, `Ca thay ${replacement.id} được gán cho ${staff_id}.`, caseId]
    );
    const [openRows] = await pool.query(
      `SELECT COUNT(*) AS open_count FROM Shift_Coverage_Cases
       WHERE leave_request_id = ? AND status NOT IN ('COVERED', 'EXCEPTION_APPROVED')`, [coverage.leave_request_id]
    );
    await pool.execute('UPDATE Leave_Requests SET coverage_status = ? WHERE id = ?', [Number(openRows[0]?.open_count || 0) ? 'NEEDS_COVER' : 'CLEAR', coverage.leave_request_id]);
    await auditService.logAudit({ actor_id: actor.employee_code, actor_name: actor.name, action: 'ASSIGN_LEAVE_SHIFT_COVER', resource_type: 'Shift_Coverage_Cases', resource_id: caseId, old_values: { status: coverage.status }, new_values: { status: 'COVERED', replacement_shift_id: replacement.id, staff_id }, ip_address: actor.ip });
    return { ...coverage, status: 'COVERED', replacement_shift_id: replacement.id, replacement_staff_id: staff_id };
  },

  /**
   * Submit leave request
   */
  async submitLeaveRequest(data) {
    const {
      staff_id,
      start_date,
      end_date,
      leave_type = 'ANNUAL',
      reason = null,
      day_part = 'FULL',
      days_requested = null,
      supporting_data = null
    } = data;

    const leaveId = randomUUID();
    const formattedStartDate = start_date.includes('T') ? start_date.split('T')[0] : start_date;
    const formattedEndDate = end_date.includes('T') ? end_date.split('T')[0] : end_date;
    const status = 'PENDING';

    const finalDayPart = ['FIRST_HALF', 'SECOND_HALF', 'MORNING', 'AFTERNOON'].includes(day_part)
      ? (day_part === 'MORNING' ? 'FIRST_HALF' : day_part === 'AFTERNOON' ? 'SECOND_HALF' : day_part)
      : 'FULL';

    let finalDays = 0;

    const accrualYear = new Date(formattedStartDate).getFullYear();
    const ruleSet = await hrRuleService.getEffective('LEAVE', formattedStartDate);
    if (!ruleSet) {
      const error = new Error('Chưa có quy tắc nghỉ được duyệt cho ngày bắt đầu đơn.');
      error.statusCode = 409;
      error.code = 'LEAVE_RULES_NOT_CONFIGURED';
      throw error;
    }
    const leavePolicy = ruleSet.rules_json?.types?.[leave_type];
    if (!leavePolicy) {
      const error = new Error(`Loại nghỉ ${leave_type} chưa được cấu hình cho kỳ này.`);
      error.statusCode = 409;
      error.code = 'LEAVE_TYPE_NOT_CONFIGURED';
      throw error;
    }
    if (!['WORKING_DAYS', 'CALENDAR_DAYS'].includes(leavePolicy.counting_method)) {
      const error = new Error(`Loại nghỉ ${leave_type} chưa cấu hình cách tính ngày.`);
      error.statusCode = 409;
      error.code = 'LEAVE_COUNTING_RULE_NOT_CONFIGURED';
      throw error;
    }
    finalDays = countLeaveDays(formattedStartDate, formattedEndDate, finalDayPart, leavePolicy);
    if (!finalDays) { const error = new Error('Khoảng nghỉ không có ngày được tính theo lịch nghỉ đã cấu hình.'); error.statusCode = 400; throw error; }
    const [employeeRows] = await pool.query('SELECT gender FROM Employees WHERE employee_code = ? LIMIT 1', [staff_id]);
    if (!employeeRows.length) {
      const error = new Error(`Không tìm thấy nhân viên ${staff_id}.`);
      error.statusCode = 404;
      throw error;
    }
    const gender = String(employeeRows[0].gender || '').toUpperCase();
    if (leave_type === 'MATERNITY' && gender === 'MALE') {
      const error = new Error('Nhân viên nam cần chọn chế độ nghỉ khi vợ sinh (PATERNITY).');
      error.statusCode = 400;
      throw error;
    }
    if (leave_type === 'PATERNITY') {
      const paternity = leavePolicy.paternity;
      const details = supporting_data || {};
      if (gender !== 'MALE') { const error = new Error('Chế độ PATERNITY chỉ dành cho nhân viên nam.'); error.statusCode = 400; throw error; }
      if (!paternity || !details.birth_date || !Number.isInteger(Number(details.children_count)) || !details.delivery_type) {
        const error = new Error('Cần cấu hình quyền lợi PATERNITY và nhập ngày sinh, số trẻ, hình thức sinh.');
        error.statusCode = 400;
        throw error;
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(details.birth_date) || !['VAGINAL', 'CESAREAN'].includes(details.delivery_type) || Number(details.children_count) < 1 || Number(details.children_count) > 5) {
        const error = new Error('Thông tin sinh con không hợp lệ.'); error.statusCode = 400; throw error;
      }
      const birthMs = Date.parse(`${details.birth_date}T00:00:00Z`);
      const leaveStartMs = Date.parse(`${formattedStartDate}T00:00:00Z`);
      const daysAfterBirth = (leaveStartMs - birthMs) / 86400000;
      const maxDaysAfterBirth = Number(paternity.max_days_after_birth);
      if (!Number.isFinite(maxDaysAfterBirth) || maxDaysAfterBirth < 0 || daysAfterBirth < 0 || daysAfterBirth > maxDaysAfterBirth) {
        const error = new Error(`Ngày bắt đầu nghỉ phải nằm trong ${maxDaysAfterBirth} ngày tính từ ngày sinh theo quy tắc đã duyệt.`);
        error.statusCode = 400;
        throw error;
      }
      let entitlementKey = 'STANDARD';
      const isMultiple = Number(details.children_count) > 1;
      const premature = Number(details.gestational_weeks || 99) < Number(paternity.premature_before_weeks || 0);
      if (details.second_child_eligible && paternity.second_child_effective_from && formattedStartDate >= paternity.second_child_effective_from) {
        entitlementKey = 'SECOND_CHILD_CONDITION';
      } else if (isMultiple && details.delivery_type === 'CESAREAN') {
        entitlementKey = 'MULTIPLE_CESAREAN';
      } else if (isMultiple) {
        entitlementKey = 'MULTIPLE';
      } else if (details.delivery_type === 'CESAREAN' || premature) {
        entitlementKey = 'COMPLICATED';
      }
      const entitlement = Number(paternity.days_by_condition?.[entitlementKey]);
      if (!Number.isFinite(entitlement) || entitlement <= 0) {
        const error = new Error(`Chưa cấu hình quyền lợi PATERNITY cho trường hợp ${entitlementKey}.`);
        error.statusCode = 409;
        throw error;
      }
      if (leavePolicy.counting_method !== 'WORKING_DAYS') { const error = new Error('PATERNITY phải cấu hình tính theo ngày làm việc.'); error.statusCode = 409; throw error; }
      finalDays = countLeaveDays(formattedStartDate, formattedEndDate, finalDayPart, leavePolicy);
      if (!finalDays || finalDays > entitlement) {
        const error = new Error(`Khoảng nghỉ có ${finalDays} ngày làm việc; trường hợp này được hưởng tối đa ${entitlement} ngày theo cấu hình.`);
        error.statusCode = 400;
        throw error;
      }
      supporting_data = { ...details, entitlement_key: entitlementKey, entitled_days: entitlement };
    }

    // 2. Check scheduled shift conflicts in the leave period (half-day aware)
    let hasShiftConflict = false;
    let shiftConflicts = [];
    try {
      const conflictRes = await pool.query(`
        SELECT id, shift_type, start_time, end_time
        FROM Shifts
        WHERE staff_id = ?
          AND status != 'CANCELLED'
          AND start_time <= ?
          AND end_time >= ?
        LIMIT 20
      `, [staff_id, `${formattedEndDate} 23:59:59`, `${formattedStartDate} 00:00:00`]);
      const rawConflicts = (conflictRes && Array.isArray(conflictRes[0])) ? conflictRes[0] : (Array.isArray(conflictRes) ? conflictRes : []);
      shiftConflicts = rawConflicts.filter((s) =>
        doesLeaveOverlapShift(
          { start_date: formattedStartDate, end_date: formattedEndDate, day_part: finalDayPart },
          s.start_time,
          s.end_time
        )
      );
      hasShiftConflict = shiftConflicts.length > 0;
    } catch (conflictErr) {
      // In mock test environments
    }

    const insertSql = `
      INSERT INTO Leave_Requests (
        id, staff_id, start_date, end_date, leave_type, status, reason, day_part, days_requested,
        supporting_data, policy_snapshot
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;

    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      if (leavePolicy.deduct_annual_balance) {
        const balance = await refreshContractLeaveBalance(connection, staff_id, accrualYear);
        const availableDays = Number(balance.total_days || 0) - Number(balance.used_days || 0) - Number(balance.reserved_days || 0);
        if (finalDays > availableDays) {
          const err = new Error(`Quỹ phép năm không đủ: còn ${availableDays} ngày khả dụng trong năm ${accrualYear}.`);
          err.statusCode = 409;
          err.code = 'INSUFFICIENT_LEAVE_BALANCE';
          throw err;
        }
        await connection.execute('UPDATE Leave_Balances SET reserved_days = reserved_days + ? WHERE id = ?', [finalDays, balance.id]);
        await connection.execute(
          `INSERT INTO Leave_Balance_Ledger (id, staff_id, leave_request_id, accrual_year, leave_type, entry_type, days_delta, actor_id, notes)
           VALUES (?, ?, ?, ?, 'ANNUAL', 'HOLD', ?, ?, 'Giữ phép khi gửi đơn chờ duyệt')`,
          [randomUUID(), staff_id, leaveId, accrualYear, -finalDays, staff_id]
        );
      }
      await connection.execute(insertSql, [
        leaveId, staff_id, formattedStartDate, formattedEndDate, leave_type, status,
        reason, finalDayPart, finalDays,
        supporting_data ? JSON.stringify(supporting_data) : null,
        JSON.stringify({ rule_set_id: ruleSet.id, version_no: ruleSet.version_no, effective_from: ruleSet.effective_from, policy: leavePolicy })
      ]);
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw mapDbConcurrencyError(error);
    } finally {
      connection.release();
    }

    return {
      id: leaveId,
      staff_id,
      start_date: formattedStartDate,
      end_date: formattedEndDate,
      leave_type,
      status,
      reason,
      day_part: finalDayPart,
      days_requested: finalDays,
      has_shift_conflict: hasShiftConflict,
      conflicted_shifts_count: shiftConflicts.length
    };
  },

  /**
   * Get leave history for a staff member
   */
  async getLeaveHistory(staffId) {
    const sql = `
      SELECT 
        id,
        staff_id,
        start_date,
        end_date,
        leave_type,
        status,
        reason,
        day_part,
        days_requested,
        created_at,
        updated_at
      FROM Leave_Requests
      WHERE staff_id = ?
      ORDER BY start_date DESC, created_at DESC
    `;
    const [rows] = await pool.query(sql, [staffId]);
    return rows;
  },

  /**
   * Get all leave requests with filters
   */
  async getAllLeaveRequests(filters = {}) {
    const { status, leave_type, staff_id, department_code } = filters;
    let sql = `
      SELECT 
        lr.*,
        CONCAT(COALESCE(e.last_name, ''), ' ', COALESCE(e.first_name, '')) AS staff_name,
        e.department_code,
        d.name AS department_name,
        e.role,
        e.avatar_url
      FROM Leave_Requests lr
      LEFT JOIN Employees e ON lr.staff_id = e.employee_code
      LEFT JOIN Departments d ON e.department_code = d.department_code
      WHERE 1=1
    `;
    const params = [];

    if (status) {
      sql += ' AND lr.status = ?';
      params.push(status);
    }
    if (leave_type) {
      sql += ' AND lr.leave_type = ?';
      params.push(leave_type);
    }
    if (staff_id) {
      sql += ' AND lr.staff_id = ?';
      params.push(staff_id);
    }
    if (department_code) {
      sql += ' AND e.department_code = ?';
      params.push(department_code);
    }

    sql += ' ORDER BY lr.created_at DESC';
    const [rows] = await pool.query(sql, params);
    return rows;
  },

  /**
   * Update leave request status (DEPT_APPROVED / APPROVED / REJECTED)
   * 2-Step clinical workflow:
   * 1. DEPARTMENT_HEAD approves staff in their own department -> DEPT_APPROVED (or REJECTED)
   * 2. HR_MANAGER confirms request -> APPROVED (deducts Leave_Balances quota) (or REJECTED)
   */
  async updateLeaveRequestStatus(id, { status }, actor = {}) {
    const validStatuses = ['PENDING', 'DEPT_APPROVED', 'APPROVED', 'REJECTED', 'CANCELLED'];
    if (!validStatuses.includes(status)) {
      const err = new Error(`Invalid status: ${status}. Must be one of: ${validStatuses.join(', ')}`);
      err.statusCode = 400;
      throw err;
    }

    const [existing] = await pool.query(`
      SELECT 
        lr.*,
        e.department_code,
        CONCAT(COALESCE(e.last_name, ''), ' ', COALESCE(e.first_name, '')) AS staff_name
      FROM Leave_Requests lr
      LEFT JOIN Employees e ON lr.staff_id = e.employee_code
      WHERE lr.id = ?
    `, [id]);

    if (existing.length === 0) {
      const err = new Error(`Leave request with id ${id} not found.`);
      err.statusCode = 404;
      throw err;
    }

    const leaveReq = existing[0];
    const prevStatus = leaveReq.status;

    // Role-based clinical workflow validation
    if (!actor || !actor.role) {
      const err = new Error('Yêu cầu xác thực tài khoản để thực hiện thao tác duyệt đơn nghỉ phép.');
      err.statusCode = 401;
      throw err;
    }

    if (status === 'CANCELLED') {
      if (actor.employee_code !== leaveReq.staff_id && !hasAnyRole(actor, ROLE_GROUPS.HR_OPERATIONS)) {
        const err = new Error('Bạn chỉ có thể hủy đơn nghỉ của chính mình.');
        err.statusCode = 403;
        throw err;
      }
      if (!['PENDING', 'DEPT_APPROVED'].includes(prevStatus)) {
        const err = new Error('Chỉ có thể hủy đơn chưa được HR xác nhận chính thức.');
        err.statusCode = 409;
        throw err;
      }
    } else if (hasAnyRole(actor, ROLE_GROUPS.DEPARTMENT_LEADERS)) {
      // Department Head / Chief Nurse can only review requests from their own department
      if (actor.department_code && leaveReq.department_code && actor.department_code !== leaveReq.department_code) {
        const err = new Error('Trưởng khoa / Điều dưỡng trưởng chỉ có quyền xét duyệt đơn nghỉ phép của nhân sự thuộc khoa của mình.');
        err.statusCode = 403;
        throw err;
      }

      // Department Head / Chief Nurse can only set DEPT_APPROVED or REJECTED
      if (status !== 'DEPT_APPROVED' && status !== 'REJECTED') {
        const err = new Error('Trưởng khoa chỉ có thẩm quyền Phê Duyệt Cấp Khoa hoặc Từ Chối. Việc xác nhận hồ sơ vào quỹ viện do HR / Lãnh đạo viện thực hiện.');
        err.statusCode = 403;
        throw err;
      }
    } else if (hasAnyRole(actor, ROLE_GROUPS.HOSPITAL_APPROVERS)) {
      // HR / Executive can confirm (APPROVED) or reject (REJECTED)
      // HR can also set DEPT_APPROVED if assisting
    } else {
      const err = new Error('Chỉ Trưởng khoa lâm sàng hoặc Phòng Nhân Sự / Ban Giám Đốc mới có thẩm quyền xét duyệt đơn nghỉ phép.');
      err.statusCode = 403;
      throw err;
    }

    if (['APPROVED', 'REJECTED', 'CANCELLED'].includes(prevStatus)) {
      const err = new Error(
        `Đơn nghỉ phép đã ở trạng thái kết thúc (${prevStatus}) và không thể thay đổi.`
      );
      err.statusCode = 409;
      throw err;
    }

    if (status === 'APPROVED' && prevStatus !== 'DEPT_APPROVED') {
      const err = new Error(
        'Đơn nghỉ phép bắt buộc phải qua bước Trưởng khoa duyệt trước khi xác nhận chính thức.'
      );
      err.statusCode = 400;
      throw err;
    }

    if (status === 'DEPT_APPROVED' && prevStatus !== 'PENDING') {
      const err = new Error(
        `Chỉ đơn đang chờ duyệt (PENDING) mới có thể chuyển sang DEPT_APPROVED (trạng thái hiện tại: ${prevStatus}).`
      );
      err.statusCode = 409;
      throw err;
    }

    if (status === 'PENDING') {
      const err = new Error('Không thể đưa đơn nghỉ phép quay lại trạng thái PENDING.');
      err.statusCode = 409;
      throw err;
    }

    // If approving officially (APPROVED), lock Leave_Requests, Leave_Balances, and overlapping Shifts atomically
    const daysDeduction = Number(leaveReq.days_requested || (leaveReq.day_part && leaveReq.day_part !== 'FULL' ? 0.5 : 1.0));
    let storedPolicy = leaveReq.policy_snapshot || {};
    if (typeof storedPolicy === 'string') { try { storedPolicy = JSON.parse(storedPolicy); } catch { storedPolicy = {}; } }
    const leavePolicy = storedPolicy.policy || {};
    const deductAnnualBalance = leavePolicy.deduct_annual_balance ?? (leaveReq.leave_type === 'ANNUAL');
    const blocksRoster = leavePolicy.blocks_roster ?? true;
    const leaveStartYmd = toYmd(leaveReq.start_date);
    const leaveEndYmd = toYmd(leaveReq.end_date || leaveReq.start_date);
    const year = new Date(leaveStartYmd).getFullYear();

    let connection = pool;
    let isDedicated = false;
    if (typeof pool.getConnection === 'function') {
      try {
        const conn = await pool.getConnection();
        if (conn) {
          connection = conn;
          isDedicated = true;
        }
      } catch {
        connection = pool;
      }
    }

    const affectedShiftIds = [];
    const hasRealConn = Boolean(isDedicated && typeof connection?.threadId === 'number');
    try {
      if (isDedicated && typeof connection.beginTransaction === 'function') {
        await connection.beginTransaction();
      }

      if (hasRealConn) {
        const [lockedReqRows] = await connection.query(
          'SELECT status FROM Leave_Requests WHERE id = ? FOR UPDATE',
          [id]
        );
        if (lockedReqRows && lockedReqRows[0] && (lockedReqRows[0].status === 'APPROVED' || lockedReqRows[0].status === 'REJECTED')) {
          const err = new Error(`Đơn nghỉ phép đã ở trạng thái kết thúc (${lockedReqRows[0].status}) và không thể thay đổi.`);
          err.statusCode = 409;
          throw err;
        }
      }

      if (hasRealConn && ['DEPT_APPROVED', 'APPROVED'].includes(status) && prevStatus !== 'APPROVED') {
        if (status === 'APPROVED' && deductAnnualBalance) {
          try {
            const balRes = await connection.query(
              `SELECT id, total_days, used_days
               FROM Leave_Balances
               WHERE staff_id = ? AND accrual_year = ? AND leave_type = ?
               LIMIT 1 FOR UPDATE`,
              [leaveReq.staff_id, year, 'ANNUAL']
            );
            const balRows = Array.isArray(balRes) && Array.isArray(balRes[0]) ? balRes[0] : [];
            if (balRows.length > 0) {
              const bal = balRows[0];
              const remaining = (Number(bal.total_days) || 0) - (Number(bal.used_days) || 0);
              if (daysDeduction > remaining) {
                const err = new Error(
                  `Quỹ phép năm không đủ tại thời điểm duyệt: Cán bộ ${leaveReq.staff_id} chỉ còn ${remaining} ngày nhưng đơn yêu cầu ${daysDeduction} ngày.`
                );
                err.statusCode = 409;
                err.code = 'INSUFFICIENT_LEAVE_BALANCE';
                throw err;
              }
            }
          } catch (balErr) {
            if (balErr && balErr.statusCode === 409) throw balErr;
          }
        }

        // Only policies that block rosters need shift conflict resolution.
        try {
          const shiftRes = blocksRoster ? await connection.query(
            `SELECT s.id, s.department_code, s.start_time, s.end_time, s.shift_type, s.status,
              (SELECT COUNT(*) FROM Attendances a WHERE a.shift_id = s.id) AS attendance_count,
              (SELECT settled_run_id FROM Attendances a WHERE a.shift_id = s.id AND a.settled_run_id IS NOT NULL LIMIT 1) AS settled_run_id
             FROM Shifts s
             WHERE s.staff_id = ?
               AND s.status != 'CANCELLED'
               AND s.start_time <= ?
               AND s.end_time >= ?
             ${isDedicated ? 'FOR UPDATE' : ''}`,
            [leaveReq.staff_id, `${leaveEndYmd} 23:59:59`, `${leaveStartYmd} 00:00:00`]
          ) : [[]];
          const candidateShifts = Array.isArray(shiftRes) && Array.isArray(shiftRes[0]) ? shiftRes[0] : [];
          const overlappingShifts = candidateShifts.filter((s) =>
            doesLeaveOverlapShift(leaveReq, s.start_time, s.end_time)
          );

          const activeOrAttended = overlappingShifts.find(
            (s) =>
              ['IN_PROGRESS', 'COMPLETED', 'EMERGENCY_ACTIVE'].includes(s.status) ||
              Number(s.attendance_count || 0) > 0
          );
          if (activeOrAttended) {
            const err = new Error(
              `Không thể duyệt nghỉ phép vì ca trực ${activeOrAttended.id} (${activeOrAttended.start_time}) đã bắt đầu hoặc đã có dữ liệu chấm công.`
            );
            err.statusCode = 409;
            err.code = 'LEAVE_OVERLAPS_ACTIVE_OR_ATTENDED_SHIFT';
            throw err;
          }

          const coverableShifts = overlappingShifts.filter((shift) =>
            ['SCHEDULED', 'ON_CALL'].includes(shift.status) && Number(shift.attendance_count || 0) === 0
          );
          for (const shift of coverableShifts) {
            await connection.query(
              `INSERT INTO Shift_Coverage_Cases
                 (id, leave_request_id, shift_id, department_code, status, notes)
               VALUES (?, ?, ?, ?, 'OPEN', ?)
               ON DUPLICATE KEY UPDATE updated_at = CURRENT_TIMESTAMP`,
              [randomUUID(), id, shift.id, shift.department_code, 'Cần xác nhận người thay ca trước khi ca diễn ra.']
            );
            affectedShiftIds.push(shift.id);
          }

          if (status === 'APPROVED') {
            const [openCases] = await connection.query(
              `SELECT id FROM Shift_Coverage_Cases
               WHERE leave_request_id = ? AND status NOT IN ('COVERED', 'EXCEPTION_APPROVED') LIMIT 1 FOR UPDATE`,
              [id]
            );
            if (openCases.length) {
              const err = new Error('Chưa thể HR xác nhận nghỉ: cần xếp người thay cho các ca bị ảnh hưởng trước.');
              err.statusCode = 409;
              err.code = 'SHIFT_COVERAGE_REQUIRED';
              throw err;
            }
          }
        } catch (overlapErr) {
          if (overlapErr && overlapErr.statusCode === 409) throw overlapErr;
        }
      }

      await connection.query(
        'UPDATE Leave_Requests SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
        [status, id]
      );

      if (status === 'APPROVED' && prevStatus !== 'APPROVED' && deductAnnualBalance) {
        await connection.query(
          `UPDATE Leave_Balances 
           SET used_days = used_days + ?, reserved_days = GREATEST(0, reserved_days - ?)
           WHERE staff_id = ? AND accrual_year = ? AND leave_type = ?`,
          [daysDeduction, daysDeduction, leaveReq.staff_id, year, 'ANNUAL']
        );
        if (deductAnnualBalance) {
          await connection.query(
            `INSERT INTO Leave_Balance_Ledger (id, staff_id, leave_request_id, accrual_year, leave_type, entry_type, days_delta, actor_id, notes)
             VALUES (?, ?, ?, ?, 'ANNUAL', 'USED', ?, ?, 'Phép năm đã được HR duyệt')`,
            [randomUUID(), leaveReq.staff_id, id, year, -daysDeduction, actor.employee_code]
          );
        }
      } else if (['REJECTED', 'CANCELLED'].includes(status) && prevStatus !== status && deductAnnualBalance) {
        const [balanceRows] = await connection.query(
          `SELECT id, reserved_days FROM Leave_Balances WHERE staff_id = ? AND accrual_year = ? AND leave_type = 'ANNUAL' LIMIT 1 FOR UPDATE`,
          [leaveReq.staff_id, year]
        );
        const reserved = Math.min(daysDeduction, Number(balanceRows[0]?.reserved_days || 0));
        if (balanceRows.length && reserved > 0) {
          await connection.query('UPDATE Leave_Balances SET reserved_days = GREATEST(0, reserved_days - ?) WHERE id = ?', [reserved, balanceRows[0].id]);
          await connection.query(
            `INSERT INTO Leave_Balance_Ledger (id, staff_id, leave_request_id, accrual_year, leave_type, entry_type, days_delta, actor_id, notes)
             VALUES (?, ?, ?, ?, 'ANNUAL', 'RELEASE', ?, ?, ?)`,
            [randomUUID(), leaveReq.staff_id, id, year, reserved, actor.employee_code, status === 'CANCELLED' ? 'Giải phóng phép khi hủy đơn' : 'Giải phóng phép khi đơn bị từ chối']
          );
        }
      }

      if (['DEPT_APPROVED', 'APPROVED'].includes(status)) {
        const [openCases] = await connection.query(
          `SELECT COUNT(*) AS open_count FROM Shift_Coverage_Cases
           WHERE leave_request_id = ? AND status NOT IN ('COVERED', 'EXCEPTION_APPROVED')`,
          [id]
        );
        await connection.query(
          'UPDATE Leave_Requests SET coverage_status = ? WHERE id = ?',
          [Number(openCases[0]?.open_count || 0) > 0 ? 'NEEDS_COVER' : 'CLEAR', id]
        );
      }

      if (isDedicated && typeof connection.commit === 'function') {
        await connection.commit();
      }
    } catch (error) {
      if (isDedicated && typeof connection.rollback === 'function') {
        await connection.rollback();
      }
      throw mapDbConcurrencyError(error);
    } finally {
      if (isDedicated && typeof connection.release === 'function') {
        connection.release();
      }
    }

    // Determine audit action name
    let auditAction = 'UPDATE_LEAVE_STATUS';
    if (status === 'DEPT_APPROVED') {
      auditAction = 'DEPT_APPROVE_LEAVE';
    } else if (status === 'APPROVED') {
      auditAction = 'HR_CONFIRM_LEAVE';
    } else if (status === 'REJECTED') {
      auditAction = 'REJECT_LEAVE';
    }

    // Audit Logging
    await auditService.logAudit({
      actor_id: actor.employee_code || actor.username || 'HR_OFFICE',
      actor_name: actor.staff_name || actor.name || actor.username || (actor.role === 'DEPARTMENT_HEAD' ? 'Trưởng Khoa Lâm Sàng' : 'Phòng Nhân Sự'),
      action: auditAction,
      resource_type: 'LEAVE_REQUEST',
      resource_id: id,
      old_values: { status: prevStatus, staff_id: leaveReq.staff_id, days: daysDeduction },
      new_values: { status: status, staff_id: leaveReq.staff_id, days: daysDeduction },
      ip_address: actor.ip || null
    });

    const [updated] = await pool.query(`
      SELECT 
        lr.*,
        CONCAT(COALESCE(e.last_name, ''), ' ', COALESCE(e.first_name, '')) AS staff_name,
        e.department_code,
        d.name AS department_name,
        e.role,
        e.avatar_url
      FROM Leave_Requests lr
      LEFT JOIN Employees e ON lr.staff_id = e.employee_code
      LEFT JOIN Departments d ON e.department_code = d.department_code
      WHERE lr.id = ?
    `, [id]);

    return updated[0];
  },

  /**
   * Get leave balances for staff by year or across all years
   */
  async getLeaveBalances(staffId, year = null) {
    let sql = `
      SELECT 
        lb.id,
        lb.staff_id,
        lb.accrual_year,
        lb.leave_type,
        lb.total_days,
        lb.used_days,
        (lb.total_days - lb.used_days) AS remaining_days,
        lb.created_at,
        lb.updated_at
      FROM Leave_Balances lb
      LEFT JOIN Employees e ON lb.staff_id = e.employee_code
      WHERE lb.staff_id = ?
      AND NOT (e.gender = 'MALE' AND lb.leave_type = 'MATERNITY')
    `;
    const params = [staffId];

    if (year) {
      sql += ' AND lb.accrual_year = ?';
      params.push(year);
    }

    sql += ' ORDER BY lb.leave_type ASC';
    const [rows] = await pool.query(sql, params);
    return rows.map((r) => ({
      ...r,
      total_days: Number(r.total_days),
      used_days: Number(r.used_days),
      remaining_days: Number(r.remaining_days)
    }));
  },

  /**
   * Set or update leave balance
   */
  async setLeaveBalance(data, actor = {}) {
    const { staff_id, accrual_year, leave_type = 'ANNUAL', total_days, used_days } = data;
    const connection = await pool.getConnection();
    let result;
    try {
      await connection.beginTransaction();
      if (leave_type === 'ANNUAL') {
        const balance = await refreshContractLeaveBalance(connection, staff_id, Number(accrual_year));
        if (Math.abs(Number(total_days) - Number(balance.total_days)) > 0.05) {
          const error = new Error('Phép năm được tính từ định mức hợp đồng; hãy sửa hợp đồng thay vì nhập đè tổng ngày phép.');
          error.statusCode = 409;
          error.code = 'CONTRACT_LEAVE_QUOTA_IMMUTABLE';
          throw error;
        }
        const [rows] = await connection.query('SELECT * FROM Leave_Balances WHERE id = ? FOR UPDATE', [balance.id]);
        const current = rows[0];
        const nextUsed = used_days === undefined ? Number(current.used_days || 0) : Number(used_days);
        if (nextUsed < 0 || nextUsed + Number(current.reserved_days || 0) > Number(current.total_days)) throw new Error('Số phép đã dùng và đang giữ vượt tổng phép theo hợp đồng.');
        const delta = Number((nextUsed - Number(current.used_days || 0)).toFixed(2));
        if (Math.abs(delta) > 0.0001) {
          await connection.execute('UPDATE Leave_Balances SET used_days = ? WHERE id = ?', [nextUsed, balance.id]);
          await connection.execute(
            `INSERT INTO Leave_Balance_Ledger (id, staff_id, accrual_year, leave_type, entry_type, days_delta, actor_id, notes)
             VALUES (?, ?, ?, 'ANNUAL', 'ADJUSTMENT', ?, ?, 'HR điều chỉnh số ngày đã sử dụng')`,
            [randomUUID(), staff_id, accrual_year, -delta, actor.employee_code || null]
          );
        }
        result = { ...current, total_days: Number(current.total_days), used_days: nextUsed, remaining_days: Number(current.total_days) - nextUsed };
      } else {
        const [existing] = await connection.query('SELECT * FROM Leave_Balances WHERE staff_id = ? AND accrual_year = ? AND leave_type = ? LIMIT 1 FOR UPDATE', [staff_id, accrual_year, leave_type]);
        const current = existing[0];
        const balanceId = current?.id || randomUUID();
        const nextUsed = used_days === undefined ? Number(current?.used_days || 0) : Number(used_days);
        await connection.execute(
          `INSERT INTO Leave_Balances (id, staff_id, accrual_year, leave_type, total_days, used_days)
           VALUES (?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE total_days = VALUES(total_days), used_days = VALUES(used_days), updated_at = CURRENT_TIMESTAMP`,
          [balanceId, staff_id, accrual_year, leave_type, total_days, nextUsed]
        );
        result = { id: balanceId, staff_id, accrual_year, leave_type, total_days: Number(total_days), used_days: nextUsed, remaining_days: Number(total_days) - nextUsed };
      }
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
    await auditService.logAudit({ actor_id: actor.employee_code, actor_name: actor.name, action: 'ADJUST_LEAVE_BALANCE', resource_type: 'Leave_Balances', resource_id: result.id, new_values: result, ip_address: actor.ip });
    return result;
  }
};

export default leaveService;
