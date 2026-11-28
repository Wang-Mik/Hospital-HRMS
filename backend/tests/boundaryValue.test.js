import { jest, describe, it, expect, beforeEach } from '@jest/globals';
import request from 'supertest';
import jwt from 'jsonwebtoken';

jest.mock('../src/db.js', () => ({
  __esModule: true,
  default: {
    query: jest.fn(),
    execute: jest.fn(),
    getConnection: jest.fn()
  },
  testConnection: jest.fn().mockResolvedValue(true)
}));

import pool from '../src/db.js';
import app from '../src/app.js';

const TEST_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-key-at-least-32-chars-long';

function makeToken(role, employee_code = 'EMP-ADM-001', department_code = 'DEP-EMERG') {
  return jwt.sign(
    { account_id: `acc-bva-${role}`, role, employee_code, department_code },
    TEST_SECRET,
    { expiresIn: '1h' }
  );
}

describe('UT-06: Boundary Value Analysis (BVA) & Equivalence Partitioning (EP) Suite (M1-M4)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    pool.query.mockReset();
    pool.execute.mockReset();
    pool.getConnection.mockReset();
  });

  describe('M1 Auto-Rotate 24/7 Boundaries', () => {
    it('BVA: accepts exact 90-day range (upper valid boundary) and rejects 91-day range (400)', async () => {
      // 91 days -> 2026-09-01 to 2026-12-01 (diffDays = 92 > 90)
      const token = makeToken('HR_MANAGER', 'EMP-HR-001');
      const resOver = await request(app)
        .post('/api/shifts/auto-rotate')
        .set('Authorization', `Bearer ${token}`)
        .send({
          department_code: 'DEP-EMERG',
          start_date: '2026-09-01',
          end_date: '2026-12-01',
          rotation_model: '2CA_3KIP',
          preview_only: true
        });
      expect(resOver.status).toBe(400);
      expect(resOver.body.message).toContain('90');

      // Exact 90-day boundary -> 2026-09-01 to 2026-11-29 (diffDays = 90)
      pool.query
        .mockResolvedValueOnce([[
          { id: 1, employee_code: 'EMP-DOC-01', first_name: 'A', last_name: 'BS', role: 'DOCTOR', verified_license_count: 1 },
          { id: 2, employee_code: 'EMP-DOC-02', first_name: 'B', last_name: 'BS', role: 'DOCTOR', verified_license_count: 1 },
          { id: 3, employee_code: 'EMP-DOC-03', first_name: 'C', last_name: 'BS', role: 'DOCTOR', verified_license_count: 1 }
        ]])
        .mockResolvedValueOnce([[]])
        .mockResolvedValueOnce([[]]);

      const resExact = await request(app)
        .post('/api/shifts/auto-rotate')
        .set('Authorization', `Bearer ${token}`)
        .send({
          department_code: 'DEP-EMERG',
          start_date: '2026-09-01',
          end_date: '2026-11-29',
          rotation_model: '2CA_3KIP',
          preview_only: true
        });
      expect(resExact.status).toBe(200);
      expect(resExact.body.data.days_scheduled).toBe(90);
    });

    it('BVA: rejects reversed dates (start_date > end_date) with 400 and rejects 0 licensed clinical staff with 400', async () => {
      const token = makeToken('HR_MANAGER', 'EMP-HR-001');
      const reversedRes = await request(app)
        .post('/api/shifts/auto-rotate')
        .set('Authorization', `Bearer ${token}`)
        .send({
          department_code: 'DEP-EMERG',
          start_date: '2026-09-10',
          end_date: '2026-09-05',
          preview_only: true
        });
      expect(reversedRes.status).toBe(400);

      // 0 licensed clinical staff (all verified_license_count = 0)
      pool.query.mockResolvedValueOnce([[
        { id: 1, employee_code: 'EMP-DOC-X1', first_name: 'X', last_name: 'BS', role: 'DOCTOR', verified_license_count: 0 },
        { id: 2, employee_code: 'EMP-DOC-X2', first_name: 'Y', last_name: 'BS', role: 'DOCTOR', verified_license_count: 0 }
      ]]);

      const zeroCchnRes = await request(app)
        .post('/api/shifts/auto-rotate')
        .set('Authorization', `Bearer ${token}`)
        .send({
          department_code: 'DEP-EMERG',
          start_date: '2026-09-01',
          end_date: '2026-09-03',
          preview_only: true
        });
      expect(zeroCchnRes.status).toBe(400);
      expect(zeroCchnRes.body.message).toContain('Chứng chỉ hành nghề');
    });
  });

  describe('M3 Elastic Overrun Clock-Out Boundaries (30m / 31m / 360m / 361m)', () => {
    function buildClockOutMock(shiftEndTime) {
      return {
        beginTransaction: jest.fn().mockResolvedValue(),
        query: jest.fn().mockResolvedValueOnce([[{
          id: 'att-bva-1',
          shift_id: 'sh-bva-1',
          staff_id: 'EMP-DOC-001',
          clock_in_time: '2026-09-01 07:00:00',
          clock_out_time: null,
          attendance_status: 'PRESENT',
          overtime_minutes: 0,
          shift_end_time: shiftEndTime,
          scheduled_end_time: shiftEndTime,
          shift_overrun_minutes: 0,
          shift_overrun_approval: 'NOT_APPLICABLE'
        }]]),
        execute: jest.fn().mockResolvedValue([{ affectedRows: 1 }]),
        commit: jest.fn().mockResolvedValue(),
        rollback: jest.fn().mockResolvedValue(),
        release: jest.fn()
      };
    }

    it('BVA: exactly 30m overrun -> AUTO_APPROVED; 31m overrun -> PENDING_APPROVAL', async () => {
      const token = makeToken('DOCTOR', 'EMP-DOC-001');

      // 30 minutes past 17:00:00 => 17:30:00
      pool.getConnection.mockResolvedValueOnce(buildClockOutMock('2026-09-01 17:00:00'));
      const res30 = await request(app)
        .post('/api/attendance/att-bva-1/clock-out')
        .set('Authorization', `Bearer ${token}`)
        .send({ clock_out_time: '2026-09-01 17:30:00' });
      expect(res30.status).toBe(200);
      expect(res30.body.data.overtime_minutes).toBe(30);
      expect(res30.body.data.overrun_approval_status).toBe('AUTO_APPROVED');

      // 31 minutes past 17:00:00 => 17:31:00
      pool.getConnection.mockResolvedValueOnce(buildClockOutMock('2026-09-01 17:00:00'));
      const res31 = await request(app)
        .post('/api/attendance/att-bva-1/clock-out')
        .set('Authorization', `Bearer ${token}`)
        .send({ clock_out_time: '2026-09-01 17:31:00' });
      expect(res31.status).toBe(200);
      expect(res31.body.data.overtime_minutes).toBe(31);
      expect(res31.body.data.overrun_approval_status).toBe('PENDING_APPROVAL');
    });

    it('BVA: 360m (6h) no irregular warning vs 361m (>6h) appends irregular warning', async () => {
      const token = makeToken('DOCTOR', 'EMP-DOC-001');

      // 360 minutes past 17:00:00 => 23:00:00
      pool.getConnection.mockResolvedValueOnce(buildClockOutMock('2026-09-01 17:00:00'));
      const res360 = await request(app)
        .post('/api/attendance/att-bva-1/clock-out')
        .set('Authorization', `Bearer ${token}`)
        .send({ clock_out_time: '2026-09-01 23:00:00' });
      expect(res360.status).toBe(200);
      expect(res360.body.data.overtime_minutes).toBe(360);
      expect(res360.body.data.handover_notes || '').not.toContain('CẢNH BÁO BẤT THƯỜNG');

      // 361 minutes past 17:00:00 => 23:01:00
      pool.getConnection.mockResolvedValueOnce(buildClockOutMock('2026-09-01 17:00:00'));
      const res361 = await request(app)
        .post('/api/attendance/att-bva-1/clock-out')
        .set('Authorization', `Bearer ${token}`)
        .send({ clock_out_time: '2026-09-01 23:01:00' });
      expect(res361.status).toBe(200);
      expect(res361.body.data.overtime_minutes).toBe(361);
      expect(res361.body.data.handover_notes).toContain('CẢNH BÁO BẤT THƯỜNG');
    });
  });

  describe('M4 Payroll Run Slip-Count Boundary (0 vs 1 payslip)', () => {
    it('BVA: slip_count = 0 rejected (400) vs slip_count = 1 approved (200)', async () => {
      const token = makeToken('HOSPITAL_DIRECTOR', 'EMP-DIR-001');

      // Boundary 0 slips -> 400
      pool.query
        .mockResolvedValueOnce([[{ id: 'run-bva-0', status: 'DRAFT' }]])
        .mockResolvedValueOnce([[{ slip_count: 0 }]]);
      const res0 = await request(app)
        .patch('/api/payroll/runs/run-bva-0/status')
        .set('Authorization', `Bearer ${token}`)
        .send({ status: 'APPROVED' });
      expect(res0.status).toBe(400);

      // Boundary 1 slip -> 200
      pool.query
        .mockResolvedValueOnce([[{ id: 'run-bva-1', status: 'DRAFT' }]])
        .mockResolvedValueOnce([[{ slip_count: 1 }]])
        .mockResolvedValueOnce([{ affectedRows: 1 }])
        .mockResolvedValueOnce([[{ id: 'run-bva-1', status: 'APPROVED' }]]);
      pool.execute.mockResolvedValueOnce([{ affectedRows: 1 }]);
      const res1 = await request(app)
        .patch('/api/payroll/runs/run-bva-1/status')
        .set('Authorization', `Bearer ${token}`)
        .send({ status: 'APPROVED' });
      expect(res1.status).toBe(200);
      expect(res1.body.data.status).toBe('APPROVED');
    });
  });
});
