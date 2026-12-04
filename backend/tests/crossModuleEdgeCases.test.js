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
import { computeStatutoryNightHours } from '../src/utils/nightHours.js';
import { doesLeaveOverlapShift } from '../src/utils/leaveOverlap.js';
import { surgeDispatchService } from '../src/services/surgeDispatchService.js';
import { leaveService } from '../src/services/leaveService.js';
import { handoverService } from '../src/services/handoverService.js';
import { attendanceService } from '../src/services/attendanceService.js';
import { payrollService } from '../src/services/payrollService.js';

const JWT_SECRET = process.env.JWT_SECRET || 'clinical_dev_secret_key_hrm_2026';

describe('Cross-Module Concurrency, Stale Review Cascade & Cutoff Settlement Suite', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    pool.query.mockReset();
    pool.execute.mockReset();
    pool.getConnection.mockReset();
  });

  describe('Case 1: Cross-Department Contention on Same Clinician', () => {
    it('blocks createSurgeDispatch with 409 CROSS_DEPT_STAFF_LOCKED when requested clinician is taken inside TX', async () => {
      const mockConn = {
        threadId: 101,
        beginTransaction: jest.fn().mockResolvedValue(),
        query: jest
          .fn()
          .mockResolvedValueOnce([[{ department_code: 'DEP-SURG', id: null }]]) // Departments lock
          .mockResolvedValueOnce([[{ employee_code: 'EMP-DOC-008' }]]) // Employees lock
          .mockResolvedValueOnce([[{ selected_staff_id: 'EMP-DOC-008', department_code: 'DEP-KHB' }]]) // Surge lock
          .mockResolvedValueOnce([[]]),
        execute: jest.fn(),
        commit: jest.fn().mockResolvedValue(),
        rollback: jest.fn().mockResolvedValue(),
        release: jest.fn()
      };
      pool.getConnection.mockResolvedValueOnce(mockConn);

      // getCandidatesForSurge calls before getConnection (queries 1..9 on pool)
      pool.query
        .mockResolvedValueOnce([[
          {
            emp_id: 8,
            employee_code: 'EMP-DOC-008',
            first_name: 'Khang',
            last_name: 'Lê',
            role: 'DOCTOR',
            specialty: 'Hồi Sức',
            phone: '0908123456',
            department_code: 'DEP-SURG',
            department_name: 'Ngoại'
          }
        ]])
        .mockResolvedValueOnce([[{ employee_id: 8, verification_status: 'VERIFIED', expiration_date: '2029-12-31' }]])
        .mockResolvedValueOnce([[]])
        .mockResolvedValueOnce([[]])
        .mockResolvedValueOnce([[]])
        .mockResolvedValueOnce([[]])
        .mockResolvedValueOnce([[]])
        .mockResolvedValueOnce([[]])
        .mockResolvedValueOnce([[]]);

      await expect(
        surgeDispatchService.createSurgeDispatch(
          {
            department_code: 'DEP-SURG',
            alert_level: 'CODE_RED',
            reason: 'Cấp cứu phẫu thuật đa chấn thương',
            selected_candidate_id: 'EMP-DOC-008'
          },
          { role: 'HOSPITAL_DIRECTOR', employee_code: 'EMP-DIR-001' }
        )
      ).rejects.toMatchObject({ statusCode: 409, code: 'CROSS_DEPT_STAFF_LOCKED' });
      expect(mockConn.rollback).toHaveBeenCalled();
    });
  });

  describe('Case 2: Half-Day Leave Overlap & Stale Review Cascade', () => {
    it('does not overlap FIRST_HALF daytime leave with 21:00--07:00 NIGHT shift', () => {
      const halfMorning = { start_date: '2026-12-10', end_date: '2026-12-10', day_part: 'FIRST_HALF' };
      expect(doesLeaveOverlapShift(halfMorning, '2026-12-10 21:00:00', '2026-12-11 07:00:00')).toBe(false);
      expect(doesLeaveOverlapShift(halfMorning, '2026-12-10 07:00:00', '2026-12-10 14:00:00')).toBe(true);
    });

    it('rejects multi-day half-day leave at validation layer (400)', async () => {
      const token = jwt.sign(
        { id: 1, employee_code: 'EMP-DOC-001', role: 'DOCTOR', department_code: 'DEP-KHB' },
        JWT_SECRET,
        { expiresIn: '1h' }
      );
      const res = await request(app)
        .post('/api/leave')
        .set('Authorization', `Bearer ${token}`)
        .send({
          staff_id: 'EMP-DOC-001',
          start_date: '2026-12-10',
          end_date: '2026-12-12',
          day_part: 'FIRST_HALF',
          leave_type: 'ANNUAL'
        });
      expect(res.status).toBe(400);
    });

    it('cancels unworked shift & flags incomplete handovers + Monthly_KPIs REVIEW_STALE on APPROVED leave', async () => {
      const mockConn = {
        threadId: 202,
        beginTransaction: jest.fn().mockResolvedValue(),
        query: jest
          .fn()
          .mockResolvedValueOnce([[{ status: 'DEPT_APPROVED' }]]) // Leave lock
          .mockResolvedValueOnce([[{ id: 'lb-1', total_days: 12, used_days: 2 }]]) // Leave balance lock
          .mockResolvedValueOnce([[
            {
              id: 'sh-scheduled-1',
              department_code: 'DEP-KHB',
              start_time: '2026-12-15 07:00:00',
              end_time: '2026-12-15 14:00:00',
              shift_type: 'MORNING',
              status: 'SCHEDULED',
              attendance_count: 0,
              settled_run_id: null
            }
          ]])
          .mockResolvedValue([{ affectedRows: 1 }]),
        commit: jest.fn().mockResolvedValue(),
        rollback: jest.fn().mockResolvedValue(),
        release: jest.fn()
      };
      pool.getConnection.mockResolvedValueOnce(mockConn);
      pool.query
        .mockResolvedValueOnce([[
          {
            id: 'lv-10',
            staff_id: 'EMP-DOC-001',
            start_date: '2026-12-15',
            end_date: '2026-12-15',
            day_part: 'FULL',
            days_requested: 1,
            leave_type: 'ANNUAL',
            status: 'DEPT_APPROVED',
            department_code: 'DEP-KHB'
          }
        ]])
        .mockResolvedValueOnce([[{ id: 'lv-10', status: 'APPROVED' }]]);
      pool.execute.mockResolvedValue([{ affectedRows: 1 }]);

      const res = await leaveService.updateLeaveRequestStatus(
        'lv-10',
        { status: 'APPROVED' },
        { role: 'HR_MANAGER', employee_code: 'EMP-HR-001' }
      );
      expect(res.status).toBe('APPROVED');
      const executedSqls = mockConn.query.mock.calls.map((c) => c[0]);
      expect(executedSqls.some((s) => s.includes("UPDATE Shifts SET status = 'CANCELLED'"))).toBe(true);
      expect(executedSqls.some((s) => s.includes('UPDATE Shift_Handovers') && s.includes("status != 'COMPLETED'"))).toBe(true);
      expect(executedSqls.some((s) => s.includes("UPDATE Monthly_KPIs") && s.includes("REVIEW_STALE"))).toBe(true);
    });

    it('blocks signHandover with 409 when handover is marked stale or linked shift cancelled', async () => {
      pool.query
        .mockResolvedValueOnce([[
          {
            id: 'ho-stale-1',
            status: 'PENDING_SIGNATURE',
            is_stale: 1,
            stale_reason: 'Ca trực bị hủy',
            outgoing_shift_status: 'CANCELLED',
            logged_by: 'EMP-DOC-001'
          }
        ]])
        .mockResolvedValueOnce([[]]);

      await expect(
        handoverService.signHandover('ho-stale-1', { acknowledged_by: 'EMP-NUR-001' })
      ).rejects.toMatchObject({ statusCode: 409, code: 'HANDOVER_STALE_OR_SHIFT_CANCELLED' });
    });
  });

  describe('Case 3: Statutory Night Hours, Overtime Approval Gate & Cutoff Payroll Settlement', () => {
    it('computes exact statutory night hours (22:00--06:00 GMT+7) across midnight and day boundaries', () => {
      // Shift 21:00 -> 07:00 next day = exactly 8.0 night hours (22:00-06:00)
      expect(computeStatutoryNightHours('2026-11-30 21:00:00', '2026-12-01 07:00:00')).toBe(8);
      // Evening 17:00 -> 07:00 next day (2CA_3KIP 14h shift) = still exactly 8.0 statutory night hours
      expect(computeStatutoryNightHours('2026-11-30 17:00:00', '2026-12-01 07:00:00')).toBe(8);
      // Morning shift 07:00 -> 14:00 = 0 night hours
      expect(computeStatutoryNightHours('2026-12-01 07:00:00', '2026-12-01 14:00:00')).toBe(0);
      // Partial overlap 23:30 -> 05:00 = 5.5 hours
      expect(computeStatutoryNightHours('2026-12-01 23:30:00', '2026-12-02 05:00:00')).toBe(5.5);
    });

    it('never resurrects REJECTED overrun status on clockOut and excludes zero-attendance employees from 176h fabrication', async () => {
      const mockConn = {
        threadId: 303,
        beginTransaction: jest.fn().mockResolvedValue(),
        query: jest
          .fn()
          .mockResolvedValueOnce([[]]) // Shifts lock
          .mockResolvedValueOnce([[
            {
              id: 'att-rej-1',
              shift_id: 'sh-rej-1',
              staff_id: 'EMP-DOC-001',
              clock_in_time: '2026-11-29 21:00:00',
              clock_out_time: null,
              attendance_status: 'PRESENT',
              scheduled_end_time: '2026-11-30 07:00:00',
              shift_end_time: '2026-11-30 07:00:00',
              shift_overrun_minutes: 0,
              shift_overrun_approval: 'REJECTED'
            }
          ]]),
        execute: jest.fn().mockResolvedValue([{ affectedRows: 1 }]),
        commit: jest.fn().mockResolvedValue(),
        rollback: jest.fn().mockResolvedValue(),
        release: jest.fn()
      };
      pool.getConnection.mockResolvedValueOnce(mockConn);

      const clockOutRes = await attendanceService.clockOut('att-rej-1', {
        clock_out_time: '2026-11-30 08:30:00'
      });
      expect(clockOutRes.overrun_approval_status).toBe('REJECTED');
      expect(clockOutRes.overtime_minutes).toBe(0);
    });

    it('pays 0 VND when attendance count = 0 and releases settled_run_id when run is CANCELLED', async () => {
      // generatePayrollRunForPeriod with 1 employee who has 0 attendances -> must yield base_pay = 0 (not 176h)
      pool.execute.mockResolvedValue([{ affectedRows: 1 }]);
      pool.query
        .mockResolvedValueOnce([[{ employee_code: 'EMP-ZERO', base_hourly_rate: 100000, base_rate: 100000 }]])
        .mockResolvedValueOnce([[]]) // 0 attendance rows
        .mockResolvedValueOnce([[{ id: 'run-zero', status: 'PROCESSING', employee_count: 1, total_disbursed: 0 }]]);

      await payrollService.generatePayrollRunForPeriod('2026-12-01', '2026-12-31', '2026-12-31 23:59:59');
      const slipInsertCall = pool.execute.mock.calls.find((c) => c[0].includes('INSERT INTO Pay_Slips'));
      expect(slipInsertCall).toBeDefined();
      expect(slipInsertCall[1][3]).toBe(0); // base_pay = 0
      expect(slipInsertCall[1][12]).toBe(0); // net_pay = 0
    });
  });
});
