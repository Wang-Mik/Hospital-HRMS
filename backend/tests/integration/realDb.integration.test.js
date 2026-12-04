import 'dotenv/config';
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import mysql from 'mysql2/promise';

const BASE_URL = process.env.INTEGRATION_BASE_URL || 'http://localhost:4000';
const JWT_SECRET = process.env.JWT_SECRET || 'clinical_dev_secret_key_hrm_2026';

function signRealToken(role, employee_code, department_code) {
  return jwt.sign(
    {
      account_id: `int-${employee_code}`,
      role,
      employee_code,
      department_code
    },
    JWT_SECRET,
    { expiresIn: '1h' }
  );
}

describe('Layer 2A: Real-DB Integration & Concurrency Tests (localhost:4000 + localhost:3306/hrm_db)', () => {
  let pool;
  const createdShiftIds = [];
  const createdAttendanceIds = [];
  const createdHandoverIds = [];
  const createdLeaveIds = [];
  const createdSurgeIds = [];
  const createdPayrollRunIds = [];
  const createdKpiIds = [];
  let savedLeaveBalance = null;

  const adminToken = signRealToken('SUPER_ADMIN', 'EMP-ADM-001', 'DEP-KHTH');
  const headHstcToken = signRealToken('DEPARTMENT_HEAD', 'EMP-DOC-001', 'DEP-HSTC');
  const docNoiToken = signRealToken('DOCTOR', 'EMP-DOC-002', 'DEP-NOI');
  const docNgoaiToken = signRealToken('DOCTOR', 'EMP-DOC-003', 'DEP-NGOAI');
  const hrToken = signRealToken('HR_MANAGER', 'EMP-HR-001', 'DEP-KHTH');

  beforeAll(async () => {
    pool = mysql.createPool({
      host: process.env.DB_HOST || 'localhost',
      port: Number(process.env.DB_PORT || 3306),
      user: process.env.DB_USER || 'root',
      password: process.env.DB_PASSWORD || '',
      database: process.env.DB_NAME || 'hrm_db',
      waitForConnections: true,
      connectionLimit: 5
    });
  });

  afterAll(async () => {
    try {
      for (const id of createdPayrollRunIds) {
        await pool.execute(
          'UPDATE Attendances SET settled_run_id = NULL WHERE settled_run_id = ?',
          [id]
        );
        await pool.execute(
          'UPDATE Attendances SET overtime_settled_run_id = NULL WHERE overtime_settled_run_id = ?',
          [id]
        );
        await pool.execute('DELETE FROM Pay_Slips WHERE run_id = ?', [id]);
        await pool.execute('DELETE FROM Payroll_Runs WHERE id = ?', [id]);
      }
      for (const id of createdKpiIds) {
        await pool.execute('DELETE FROM Monthly_KPIs WHERE id = ?', [id]);
      }
      for (const id of createdHandoverIds) {
        await pool.execute('DELETE FROM Handover_Checklists WHERE handover_id = ?', [id]);
        await pool.execute('DELETE FROM Shift_Handovers WHERE id = ?', [id]);
      }
      for (const id of createdAttendanceIds) {
        await pool.execute('DELETE FROM Attendances WHERE id = ?', [id]);
      }
      for (const id of createdShiftIds) {
        await pool.execute('DELETE FROM Shifts WHERE id = ?', [id]);
      }
      for (const id of createdLeaveIds) {
        await pool.execute('DELETE FROM Leave_Requests WHERE id = ?', [id]);
      }
      for (const id of createdSurgeIds) {
        await pool.execute('DELETE FROM Surge_Dispatches WHERE id = ?', [id]);
      }
      if (savedLeaveBalance) {
        await pool.execute(
          'UPDATE Leave_Balances SET used_days = ? WHERE id = ?',
          [savedLeaveBalance.used_days, savedLeaveBalance.id]
        );
      }
      await pool.execute(
        "DELETE FROM Notifications WHERE message LIKE '%[IT-TEST-CLEANUP]%' OR (title LIKE '%LỆNH ĐIỀU ĐỘNG%' AND created_at >= DATE_SUB(NOW(), INTERVAL 2 MINUTE))"
      );
      await pool.execute(
        "DELETE FROM Audit_Logs WHERE resource_id IN (?, ?, ?) AND created_at >= DATE_SUB(NOW(), INTERVAL 2 MINUTE)",
        [createdLeaveIds[0] || '__none__', createdSurgeIds[0] || '__none__', createdHandoverIds[0] || '__none__']
      );
    } finally {
      if (pool) await pool.end();
    }
  });

  it('IT-01 (M1): Auto-Rotate 24/7 Preview runs against real hrm_db staff, licenses, leaves & returns Benchmark', async () => {
    const res = await request(BASE_URL)
      .post('/api/shifts/auto-rotate')
      .set('Authorization', `Bearer ${hrToken}`)
      .send({
        department_code: 'DEP-HSTC',
        start_date: '2027-03-01',
        end_date: '2027-03-07',
        rotation_model: '2CA_3KIP',
        min_doctors: 1,
        min_nurses: 1,
        enable_auto_backfill: true,
        include_benchmark: true,
        preview_only: true
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.preview).toBe(true);
    expect(Array.isArray(res.body.data.coverage_matrix)).toBe(true);
    expect(res.body.data.coverage_matrix).toHaveLength(7);
    expect(Array.isArray(res.body.data.staff_workload)).toBe(true);
    expect(res.body.data.optimization_metrics).toBeDefined();
    expect(res.body.data.benchmark).toBeDefined();
    expect(res.body.data.benchmark.optimized.cchn_violations).toBe(0);
  });

  it('IT-02 (M2): Surge Dispatch real lifecycle -> 5 Gates scan -> Create -> IDOR 403 self-respond -> Resolve', async () => {
    const deptCode = 'DEP-SANNHI';
    await pool.execute(
      "UPDATE Surge_Dispatches SET status = 'RESOLVED' WHERE department_code = ? AND status = 'IN_PROGRESS'",
      [deptCode]
    );

    const candRes = await request(BASE_URL)
      .get(`/api/surge-dispatches/candidates/${deptCode}?alert_level=LEVEL_2_DISASTER`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(candRes.status).toBe(200);
    expect(candRes.body.data.playbooks).toHaveLength(4);
    expect(candRes.body.data.rapid_response_team).toBeDefined();
    expect(candRes.body.data.benchmark).toBeDefined();

    const createRes = await request(BASE_URL)
      .post('/api/surge-dispatches')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        department_code: deptCode,
        alert_level: 'LEVEL_1_SURGE',
        reason: '[IT-TEST-CLEANUP] Kiểm thử tích hợp Surge Dispatch thật',
        selected_staff_id: 'EMP-DOC-004'
      });

    expect(createRes.status).toBe(201);
    const dispatchId = createRes.body.data.dispatch_id;
    createdSurgeIds.push(dispatchId);

    const idorRes = await request(BASE_URL)
      .post(`/api/surge-dispatches/${dispatchId}/self-respond`)
      .set('Authorization', `Bearer ${docNoiToken}`)
      .send({ response: 'ACCEPTED_15M' });
    expect(idorRes.status).toBe(403);

    const resolveRes = await request(BASE_URL)
      .post(`/api/surge-dispatches/${dispatchId}/resolve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ resolution_notes: '[IT-TEST-CLEANUP] Đóng phiên kiểm thử' });
    expect(resolveRes.status).toBe(200);
    expect(resolveRes.body.data.status).toBe('RESOLVED');
  });

  it('IT-03 (M3): End-to-End Work Process on real hrm_db (Shift -> Clock-in -> Clock-out -> Handover Anti-Self-Sign & Immutability)', async () => {
    const shiftRes = await request(BASE_URL)
      .post('/api/shifts')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        staff_id: 'EMP-DOC-002',
        department_code: 'DEP-NOI',
        start_time: '2027-06-15 07:00:00',
        end_time: '2027-06-15 17:00:00',
        shift_type: 'MORNING',
        allow_unverified_license: true
      });
    expect(shiftRes.status).toBe(201);
    const shiftId = shiftRes.body.data.id;
    createdShiftIds.push(shiftId);

    const [existingOpen] = await pool.query(
      'SELECT id FROM Attendances WHERE staff_id = ? AND clock_out_time IS NULL',
      ['EMP-DOC-002']
    );
    if (existingOpen.length === 0) {
      const inRes = await request(BASE_URL)
        .post('/api/attendance/clock-in')
        .set('Authorization', `Bearer ${docNoiToken}`)
        .send({
          staff_id: 'EMP-DOC-002',
          shift_id: shiftId,
          clock_in_method: 'KIOSK_TERMINAL',
          clock_in_time: '2027-06-15 07:05:00'
        });
      expect(inRes.status).toBe(201);
      const attId = inRes.body.data.id;
      createdAttendanceIds.push(attId);

      const wrongOut = await request(BASE_URL)
        .post(`/api/attendance/${attId}/clock-out`)
        .set('Authorization', `Bearer ${docNgoaiToken}`)
        .send({ clock_out_time: '2027-06-15 17:30:00' });
      expect(wrongOut.status).toBe(403);

      const outRes = await request(BASE_URL)
        .post(`/api/attendance/${attId}/clock-out`)
        .set('Authorization', `Bearer ${docNoiToken}`)
        .send({ clock_out_time: '2027-06-15 17:30:00' });
      expect(outRes.status).toBe(200);
      expect(outRes.body.data.overtime_minutes).toBe(30);
      expect(outRes.body.data.overrun_approval_status).toBe('AUTO_APPROVED');
    }

    const hoRes = await request(BASE_URL)
      .post('/api/handovers')
      .set('Authorization', `Bearer ${docNoiToken}`)
      .send({
        outgoing_shift_id: shiftId,
        department_code: 'DEP-NOI',
        doc_type: 'PHYSICAL_BOOK',
        physical_book_name: 'Sổ trực Nội 2027',
        physical_book_page: '12',
        critical_notes: '[IT-TEST-CLEANUP] Bệnh nhân ổn định',
        status: 'PENDING_SIGNATURE',
        logged_by: 'EMP-DOC-002'
      });
    expect(hoRes.status).toBe(201);
    const handoverId = hoRes.body.data.id;
    createdHandoverIds.push(handoverId);

    const selfSignRes = await request(BASE_URL)
      .post(`/api/handovers/${handoverId}/sign`)
      .set('Authorization', `Bearer ${docNoiToken}`)
      .send({ acknowledged_by: 'EMP-DOC-002' });
    expect(selfSignRes.status).toBe(400);

    const validSignRes = await request(BASE_URL)
      .post(`/api/handovers/${handoverId}/sign`)
      .set('Authorization', `Bearer ${docNgoaiToken}`)
      .send({ acknowledged_by: 'EMP-DOC-003' });
    expect(validSignRes.status).toBe(200);
    expect(validSignRes.body.data.status).toBe('COMPLETED');

    const tamperRes = await request(BASE_URL)
      .patch(`/api/handovers/${handoverId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ critical_notes: 'Cố sửa sau khi ký' });
    expect(tamperRes.status).toBe(409);
  });

  it('IT-04 (M4): Strict 2-Tier Leave Workflow + ACID Leave_Balances Transaction on real hrm_db', async () => {
    const targetStaff = 'EMP-NUR-001';
    const nurToken = signRealToken('NURSE', targetStaff, 'DEP-HSTC');

    const [balRows] = await pool.query(
      "SELECT id, used_days FROM Leave_Balances WHERE staff_id = ? AND accrual_year = 2026 AND leave_type = 'ANNUAL' LIMIT 1",
      [targetStaff]
    );
    if (balRows.length > 0) {
      savedLeaveBalance = { id: balRows[0].id, used_days: Number(balRows[0].used_days) };
    }

    const subRes = await request(BASE_URL)
      .post('/api/leave')
      .set('Authorization', `Bearer ${nurToken}`)
      .send({
        staff_id: targetStaff,
        start_date: '2026-12-20',
        end_date: '2026-12-20',
        leave_type: 'ANNUAL',
        days_requested: 1,
        reason: '[IT-TEST-CLEANUP] Nghỉ phép kiểm thử 2 cấp'
      });
    expect(subRes.status).toBe(201);
    const leaveId = subRes.body.data.id;
    createdLeaveIds.push(leaveId);

    const jumpRes = await request(BASE_URL)
      .patch(`/api/leave/${leaveId}/status`)
      .set('Authorization', `Bearer ${hrToken}`)
      .send({ status: 'APPROVED' });
    expect(jumpRes.status).toBe(400);

    const tier1Res = await request(BASE_URL)
      .patch(`/api/leave/${leaveId}/status`)
      .set('Authorization', `Bearer ${headHstcToken}`)
      .send({ status: 'DEPT_APPROVED' });
    expect(tier1Res.status).toBe(200);
    expect(tier1Res.body.data.status).toBe('DEPT_APPROVED');

    const tier2Res = await request(BASE_URL)
      .patch(`/api/leave/${leaveId}/status`)
      .set('Authorization', `Bearer ${hrToken}`)
      .send({ status: 'APPROVED' });
    expect(tier2Res.status).toBe(200);
    expect(tier2Res.body.data.status).toBe('APPROVED');

    if (savedLeaveBalance) {
      const [afterBal] = await pool.query('SELECT used_days FROM Leave_Balances WHERE id = ?', [savedLeaveBalance.id]);
      expect(Number(afterBal[0].used_days)).toBe(savedLeaveBalance.used_days + 1);
    }

    const lockedRes = await request(BASE_URL)
      .patch(`/api/leave/${leaveId}/status`)
      .set('Authorization', `Bearer ${hrToken}`)
      .send({ status: 'REJECTED' });
    expect(lockedRes.status).toBe(409);
  });

  it('IT-05 (Concurrency / Race Condition): Parallel Surge Dispatch & Parallel Clock-In enforce exactly 1x 201 + 1x 409', async () => {
    const raceDept = 'DEP-CDHA';
    await pool.execute(
      "UPDATE Surge_Dispatches SET status = 'RESOLVED' WHERE department_code = ? AND status = 'IN_PROGRESS'",
      [raceDept]
    );

    const [s1, s2] = await Promise.all([
      request(BASE_URL)
        .post('/api/surge-dispatches')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          department_code: raceDept,
          alert_level: 'LEVEL_1_SURGE',
          reason: '[IT-TEST-CLEANUP] Race Test 1'
        }),
      request(BASE_URL)
        .post('/api/surge-dispatches')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          department_code: raceDept,
          alert_level: 'LEVEL_1_SURGE',
          reason: '[IT-TEST-CLEANUP] Race Test 2'
        })
    ]);

    const surgeStatuses = [s1.status, s2.status].sort();
    expect(surgeStatuses).toEqual([201, 409]);
    const winnerSurge = s1.status === 201 ? s1.body.data.dispatch_id : s2.body.data.dispatch_id;
    if (winnerSurge) createdSurgeIds.push(winnerSurge);

    const raceStaff = 'EMP-TECH-001';
    const techToken = signRealToken('TECHNICIAN', raceStaff, 'DEP-CDHA');
    await pool.execute('DELETE FROM Attendances WHERE staff_id = ? AND clock_out_time IS NULL', [raceStaff]);

    const [c1, c2] = await Promise.all([
      request(BASE_URL)
        .post('/api/attendance/clock-in')
        .set('Authorization', `Bearer ${techToken}`)
        .send({ staff_id: raceStaff, clock_in_method: 'KIOSK_TERMINAL', clock_in_time: '2027-07-01 07:00:00' }),
      request(BASE_URL)
        .post('/api/attendance/clock-in')
        .set('Authorization', `Bearer ${techToken}`)
        .send({ staff_id: raceStaff, clock_in_method: 'KIOSK_TERMINAL', clock_in_time: '2027-07-01 07:00:00' })
    ]);

    const clockStatuses = [c1.status, c2.status].sort();
    expect(clockStatuses).toEqual([201, 409]);
    const winnerAtt = c1.status === 201 ? c1.body.data.id : c2.body.data.id;
    if (winnerAtt) createdAttendanceIds.push(winnerAtt);
  });

  it('IT-06 (Concurrency): Parallel cross-department Surge Dispatch contention locks same clinician via SQL UNIQUE + FOR UPDATE (only 1 succeeds)', async () => {
    await pool.execute(
      "UPDATE Surge_Dispatches SET status = 'RESOLVED' WHERE department_code IN ('DEP-HSTC', 'DEP-NGOAI') AND status = 'IN_PROGRESS'"
    );

    const candRes = await request(BASE_URL)
      .get('/api/surge-dispatches/candidates/DEP-HSTC?alert_level=LEVEL_1_SURGE')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(candRes.status).toBe(200);
    const chosenStaffId = candRes.body.data.top_candidates?.[0]?.staff_id;
    expect(chosenStaffId).toBeTruthy();

    await pool.execute(
      "UPDATE Surge_Dispatches SET status = 'RESOLVED' WHERE selected_staff_id = ? AND status = 'IN_PROGRESS'",
      [chosenStaffId]
    );

    const [d1, d2] = await Promise.all([
      request(BASE_URL)
        .post('/api/surge-dispatches')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          department_code: 'DEP-HSTC',
          alert_level: 'LEVEL_1_SURGE',
          reason: '[IT-TEST-CLEANUP] IT-06 contention dept A',
          selected_staff_id: chosenStaffId
        }),
      request(BASE_URL)
        .post('/api/surge-dispatches')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          department_code: 'DEP-NGOAI',
          alert_level: 'LEVEL_1_SURGE',
          reason: '[IT-TEST-CLEANUP] IT-06 contention dept B',
          selected_staff_id: chosenStaffId
        })
    ]);

    const sorted = [d1.status, d2.status].sort((a, b) => a - b);
    expect(sorted).toEqual([201, 409]);

    const winner = d1.status === 201 ? d1.body.data.dispatch_id : d2.body.data.dispatch_id;
    if (winner) {
      createdSurgeIds.push(winner);
      await request(BASE_URL)
        .post(`/api/surge-dispatches/${winner}/resolve`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ resolution_notes: '[IT-TEST-CLEANUP] IT-06 cleanup' });
    }
  });

  it('IT-07 (Cross-Module): Half-day FIRST_HALF leave leaves night shift intact; FULL leave cancels morning shift, flags STALE handover & REVIEW_STALE KPI', async () => {
    // 1. Schedule night shift on 2027-08-10 and apply FIRST_HALF morning leave on same day -> night shift MUST stay SCHEDULED
    const nightRes = await request(BASE_URL)
      .post('/api/shifts')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        staff_id: 'EMP-DOC-002',
        department_code: 'DEP-NOI',
        start_time: '2027-08-10 21:00:00',
        end_time: '2027-08-11 07:00:00',
        shift_type: 'NIGHT',
        allow_unverified_license: true
      });
    expect(nightRes.status).toBe(201);
    const nightShiftId = nightRes.body.data.id;
    createdShiftIds.push(nightShiftId);

    const halfLeaveRes = await request(BASE_URL)
      .post('/api/leave')
      .set('Authorization', `Bearer ${docNoiToken}`)
      .send({
        staff_id: 'EMP-DOC-002',
        start_date: '2027-08-10',
        end_date: '2027-08-10',
        day_part: 'FIRST_HALF',
        leave_type: 'SICK',
        days_requested: 0.5,
        reason: '[IT-TEST-CLEANUP] Nghỉ sáng 10/08'
      });
    expect(halfLeaveRes.status).toBe(201);
    createdLeaveIds.push(halfLeaveRes.body.data.id);

    await request(BASE_URL)
      .patch(`/api/leave/${halfLeaveRes.body.data.id}/status`)
      .set('Authorization', `Bearer ${hrToken}`)
      .send({ status: 'DEPT_APPROVED' })
      .expect(200);
    await request(BASE_URL)
      .patch(`/api/leave/${halfLeaveRes.body.data.id}/status`)
      .set('Authorization', `Bearer ${hrToken}`)
      .send({ status: 'APPROVED' })
      .expect(200);

    const [nightRows] = await pool.query('SELECT status FROM Shifts WHERE id = ?', [nightShiftId]);
    expect(nightRows[0].status).toBe('SCHEDULED');

    // 2. Schedule morning shift on 2027-08-15 + incomplete Handover + APPROVED Monthly_KPIs row -> FULL leave cancels shift & flags stale
    const dayRes = await request(BASE_URL)
      .post('/api/shifts')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        staff_id: 'EMP-DOC-002',
        department_code: 'DEP-NOI',
        start_time: '2027-08-15 07:00:00',
        end_time: '2027-08-15 14:00:00',
        shift_type: 'MORNING',
        allow_unverified_license: true
      });
    expect(dayRes.status).toBe(201);
    const dayShiftId = dayRes.body.data.id;
    createdShiftIds.push(dayShiftId);

    const hoRes = await request(BASE_URL)
      .post('/api/handovers')
      .set('Authorization', `Bearer ${docNoiToken}`)
      .send({
        department_code: 'DEP-NOI',
        outgoing_shift_id: dayShiftId,
        logged_by: 'EMP-DOC-002',
        status: 'PENDING_SIGNATURE',
        patient_count: 8,
        critical_notes: '[IT-TEST-CLEANUP] Bàn giao chờ hủy ca'
      });
    expect(hoRes.status).toBe(201);
    const handoverId = hoRes.body.data.id;
    createdHandoverIds.push(handoverId);

    const kpiId = `it-kpi-${Date.now()}`;
    createdKpiIds.push(kpiId);
    await pool.execute(
      `INSERT INTO Monthly_KPIs (id, staff_id, kpi_month, target_shifts, actual_shifts, status)
       VALUES (?, 'EMP-DOC-002', '2027-08', 22, 18, 'APPROVED')`,
      [kpiId]
    );

    const fullLeaveRes = await request(BASE_URL)
      .post('/api/leave')
      .set('Authorization', `Bearer ${docNoiToken}`)
      .send({
        staff_id: 'EMP-DOC-002',
        start_date: '2027-08-15',
        end_date: '2027-08-15',
        day_part: 'FULL',
        leave_type: 'SICK',
        days_requested: 1,
        reason: '[IT-TEST-CLEANUP] Nghỉ nguyên ngày 15/08'
      });
    expect(fullLeaveRes.status).toBe(201);
    createdLeaveIds.push(fullLeaveRes.body.data.id);

    await request(BASE_URL)
      .patch(`/api/leave/${fullLeaveRes.body.data.id}/status`)
      .set('Authorization', `Bearer ${hrToken}`)
      .send({ status: 'DEPT_APPROVED' })
      .expect(200);
    await request(BASE_URL)
      .patch(`/api/leave/${fullLeaveRes.body.data.id}/status`)
      .set('Authorization', `Bearer ${hrToken}`)
      .send({ status: 'APPROVED' })
      .expect(200);

    const [dayRowsAfter] = await pool.query('SELECT status FROM Shifts WHERE id = ?', [dayShiftId]);
    expect(dayRowsAfter[0].status).toBe('CANCELLED');

    const [hoRowsAfter] = await pool.query('SELECT is_stale, stale_reason FROM Shift_Handovers WHERE id = ?', [handoverId]);
    expect(Boolean(hoRowsAfter[0].is_stale)).toBe(true);

    const [kpiRowsAfter] = await pool.query('SELECT status, is_stale FROM Monthly_KPIs WHERE id = ?', [kpiId]);
    expect(kpiRowsAfter[0].status).toBe('REVIEW_STALE');
    expect(Boolean(kpiRowsAfter[0].is_stale)).toBe(true);

    const staleSignRes = await request(BASE_URL)
      .post(`/api/handovers/${handoverId}/sign`)
      .set('Authorization', `Bearer ${docNgoaiToken}`)
      .send({ acknowledged_by: 'EMP-DOC-003' });
    expect(staleSignRes.status).toBe(409);
    expect(staleSignRes.body.message).toMatch(/hủy|lỗi thời|STALE/i);
  });

  it('IT-08 (Payroll Cutoff & Cancel Release): Defers post-cutoff clockout to next run, settles retroactive OT delta without double-paying base hours, and releases locks on CANCELLED', async () => {
    // Seed 2 isolated shifts in 2027-09 for EMP-DOC-002 (38h gap >= 24h post-night rest)
    const sBeforeRes = await request(BASE_URL)
      .post('/api/shifts')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        staff_id: 'EMP-DOC-002',
        department_code: 'DEP-NOI',
        start_time: '2027-09-28 21:00:00',
        end_time: '2027-09-29 07:00:00',
        shift_type: 'NIGHT',
        allow_unverified_license: true
      });
    expect(sBeforeRes.status).toBe(201);
    const shBeforeId = sBeforeRes.body.data.id;
    createdShiftIds.push(shBeforeId);

    const sAfterRes = await request(BASE_URL)
      .post('/api/shifts')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        staff_id: 'EMP-DOC-002',
        department_code: 'DEP-NOI',
        start_time: '2027-09-30 21:00:00',
        end_time: '2027-10-01 07:00:00',
        shift_type: 'NIGHT',
        allow_unverified_license: true
      });
    expect(sAfterRes.status).toBe(201);
    const shAfterId = sAfterRes.body.data.id;
    createdShiftIds.push(shAfterId);

    const attBeforeId = `it-att-b-${Date.now()}`;
    const attAfterId = `it-att-a-${Date.now()}`;
    createdAttendanceIds.push(attBeforeId, attAfterId);

    await pool.execute(
      `INSERT INTO Attendances (id, staff_id, shift_id, clock_in_time, clock_out_time, attendance_status, overtime_minutes, overrun_approval_status)
       VALUES (?, 'EMP-DOC-002', ?, '2027-09-28 21:00:00', '2027-09-29 07:00:00', 'PRESENT', 0, 'NOT_APPLICABLE')`,
      [attBeforeId, shBeforeId]
    );
    await pool.execute(
      `INSERT INTO Attendances (id, staff_id, shift_id, clock_in_time, clock_out_time, attendance_status, overtime_minutes, overrun_approval_status)
       VALUES (?, 'EMP-DOC-002', ?, '2027-09-30 21:00:00', '2027-10-01 07:00:00', 'PRESENT', 0, 'NOT_APPLICABLE')`,
      [attAfterId, shAfterId]
    );

    // Run 1 with cutoff at 2027-09-30 22:00:00 -> captures attBefore, defers attAfter
    const run1Res = await request(BASE_URL)
      .post('/api/payroll/runs/generate')
      .set('Authorization', `Bearer ${hrToken}`)
      .send({
        start_date: '2027-09-01',
        end_date: '2027-09-30',
        attendance_cutoff_at: '2027-09-30 22:00:00',
        notes: '[IT-TEST-CLEANUP] IT-08 Run 1'
      });
    expect(run1Res.status).toBe(201);
    const run1Id = run1Res.body.data.run?.id || run1Res.body.data.id;
    createdPayrollRunIds.push(run1Id);

    const [attCheck1] = await pool.query(
      'SELECT id, settled_run_id, overtime_settled_run_id FROM Attendances WHERE id IN (?, ?)',
      [attBeforeId, attAfterId]
    );
    const rowB1 = attCheck1.find((r) => r.id === attBeforeId);
    const rowA1 = attCheck1.find((r) => r.id === attAfterId);
    expect(rowB1.settled_run_id).toBe(run1Id);
    expect(rowB1.overtime_settled_run_id).toBeNull();
    expect(rowA1.settled_run_id).toBeNull();

    // Retroactive overrun approved later on attBefore (+120m OT)
    await pool.execute(
      `UPDATE Attendances SET attendance_status = 'OVERTIME', overtime_minutes = 120, overrun_approval_status = 'APPROVED' WHERE id = ?`,
      [attBeforeId]
    );

    // Run 2 in 2027-10 -> captures attAfter (base + night) AND attBefore (OT delta only!)
    const run2Res = await request(BASE_URL)
      .post('/api/payroll/runs/generate')
      .set('Authorization', `Bearer ${hrToken}`)
      .send({
        start_date: '2027-10-01',
        end_date: '2027-10-31',
        attendance_cutoff_at: '2027-10-31 23:59:59',
        notes: '[IT-TEST-CLEANUP] IT-08 Run 2'
      });
    expect(run2Res.status).toBe(201);
    const run2Id = run2Res.body.data.run?.id || run2Res.body.data.id;
    createdPayrollRunIds.push(run2Id);

    const [attCheck2] = await pool.query(
      'SELECT id, settled_run_id, overtime_settled_run_id FROM Attendances WHERE id IN (?, ?)',
      [attBeforeId, attAfterId]
    );
    const rowB2 = attCheck2.find((r) => r.id === attBeforeId);
    const rowA2 = attCheck2.find((r) => r.id === attAfterId);
    expect(rowB2.settled_run_id).toBe(run1Id);
    expect(rowB2.overtime_settled_run_id).toBe(run2Id);
    expect(rowA2.settled_run_id).toBe(run2Id);

    // Cancel Run 2 and Run 1 -> must release both settled_run_id & overtime_settled_run_id
    await request(BASE_URL)
      .patch(`/api/payroll/runs/${run2Id}/status`)
      .set('Authorization', `Bearer ${hrToken}`)
      .send({ status: 'CANCELLED', reason: '[IT-TEST-CLEANUP] Release lock 2' })
      .expect(200);
    await request(BASE_URL)
      .patch(`/api/payroll/runs/${run1Id}/status`)
      .set('Authorization', `Bearer ${hrToken}`)
      .send({ status: 'CANCELLED', reason: '[IT-TEST-CLEANUP] Release lock 1' })
      .expect(200);

    const [attCheck3] = await pool.query(
      'SELECT id, settled_run_id, overtime_settled_run_id FROM Attendances WHERE id IN (?, ?)',
      [attBeforeId, attAfterId]
    );
    expect(attCheck3.every((r) => r.settled_run_id === null && r.overtime_settled_run_id === null)).toBe(true);
  });
});
