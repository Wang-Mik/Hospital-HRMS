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
});
