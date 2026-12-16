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

function makeToken(role, employee_code = 'EMP-DOC-001', department_code = 'DEP-EMERG') {
  return jwt.sign(
    {
      account_id: `acc-${role}-${employee_code}`,
      role,
      employee_code,
      department_code
    },
    TEST_SECRET,
    { expiresIn: '1h' }
  );
}

describe('Wave 1 Security (IDOR) & State Machine Regression Suite', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('IDOR Ownership Guards (403 Forbidden)', () => {
    it('blocks DOCTOR from clocking in for another staff member (403)', async () => {
      const token = makeToken('DOCTOR', 'EMP-DOC-001');
      const res = await request(app)
        .post('/api/attendance/clock-in')
        .set('Authorization', `Bearer ${token}`)
        .send({ staff_id: 'EMP-DOC-002', clock_in_method: 'KIOSK_TERMINAL' });

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
    });

    it('allows DEPARTMENT_HEAD to proxy clock-in for another staff member (201)', async () => {
      const mockConn = {
        beginTransaction: jest.fn().mockResolvedValue(),
        query: jest.fn()
          .mockResolvedValueOnce([[]]) // auto-match shift
          .mockResolvedValueOnce([[]]) // open attendance check
          .mockResolvedValueOnce([[]]), // surge dispatch check
        execute: jest.fn().mockResolvedValue([{ affectedRows: 1 }]),
        commit: jest.fn().mockResolvedValue(),
        rollback: jest.fn().mockResolvedValue(),
        release: jest.fn()
      };
      pool.getConnection.mockResolvedValueOnce(mockConn);

      const token = makeToken('DEPARTMENT_HEAD', 'EMP-HEAD-001');
      const res = await request(app)
        .post('/api/attendance/clock-in')
        .set('Authorization', `Bearer ${token}`)
        .send({ staff_id: 'EMP-DOC-002', clock_in_method: 'MANUAL_OVERRIDE' });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
    });

    it('blocks DOCTOR from clocking out another staff member attendance (403)', async () => {
      const mockConn = {
        beginTransaction: jest.fn().mockResolvedValue(),
        query: jest.fn().mockResolvedValueOnce([[{
          id: 'att-other',
          staff_id: 'EMP-DOC-002',
          clock_out_time: null,
          attendance_status: 'PRESENT'
        }]]),
        execute: jest.fn(),
        commit: jest.fn(),
        rollback: jest.fn().mockResolvedValue(),
        release: jest.fn()
      };
      pool.getConnection.mockResolvedValueOnce(mockConn);

      const token = makeToken('DOCTOR', 'EMP-DOC-001');
      const res = await request(app)
        .post('/api/attendance/att-other/clock-out')
        .set('Authorization', `Bearer ${token}`)
        .send({});

      expect(res.status).toBe(403);
      expect(mockConn.rollback).toHaveBeenCalled();
    });

    it('blocks DOCTOR from adding payment election for another staff member (403)', async () => {
      const token = makeToken('DOCTOR', 'EMP-DOC-001');
      const res = await request(app)
        .post('/api/payroll/elections')
        .set('Authorization', `Bearer ${token}`)
        .send({
          staff_id: 'EMP-DOC-002',
          bank_name: 'Vietcombank',
          account_number: '9999888877',
          routing_number: 'VCB'
        });

      expect(res.status).toBe(403);
    });

    it('blocks DOCTOR from uploading document to another staff profile (403)', async () => {
      const token = makeToken('DOCTOR', 'EMP-DOC-001');
      const res = await request(app)
        .post('/api/employees/EMP-DOC-002/documents')
        .set('Authorization', `Bearer ${token}`)
        .send({
          document_name: 'Fake Cert',
          document_type: 'CERTIFICATE',
          file_url: 'https://example.com/fake.pdf'
        });

      expect(res.status).toBe(403);
    });

    it('blocks DOCTOR from submitting leave request for another staff member (403)', async () => {
      const token = makeToken('DOCTOR', 'EMP-DOC-001');
      const res = await request(app)
        .post('/api/leave')
        .set('Authorization', `Bearer ${token}`)
        .send({
          staff_id: 'EMP-DOC-002',
          start_date: '2026-10-01',
          end_date: '2026-10-02',
          leave_type: 'ANNUAL'
        });

      expect(res.status).toBe(403);
    });

    it('blocks DOCTOR from creating or signing handover impersonating another clinician (403)', async () => {
      const token = makeToken('DOCTOR', 'EMP-DOC-001');

      const createRes = await request(app)
        .post('/api/handovers')
        .set('Authorization', `Bearer ${token}`)
        .send({
          outgoing_shift_id: 'shift-1',
          department_code: 'DEP-EMERG',
          doc_type: 'PHYSICAL_BOOK',
          logged_by: 'EMP-DOC-002',
          status: 'PENDING_SIGNATURE'
        });
      expect(createRes.status).toBe(403);

      const signRes = await request(app)
        .post('/api/handovers/ho-1/sign')
        .set('Authorization', `Bearer ${token}`)
        .send({ acknowledged_by: 'EMP-DOC-002' });
      expect(signRes.status).toBe(403);
    });
  });

  describe('Leave 2-Tier State Machine & Atomic Transaction', () => {
    it('rejects jumping directly from PENDING to APPROVED with 400', async () => {
      pool.query.mockResolvedValueOnce([[{
        id: 'lv-1',
        staff_id: 'EMP-DOC-001',
        status: 'PENDING',
        start_date: '2026-10-01',
        leave_type: 'ANNUAL',
        days_requested: 1
      }]]);

      const token = makeToken('HR_MANAGER', 'EMP-HR-001');
      const res = await request(app)
        .patch('/api/leave/lv-1/status')
        .set('Authorization', `Bearer ${token}`)
        .send({ status: 'APPROVED' });

      expect(res.status).toBe(400);
      expect(res.body.message).toContain('Trưởng khoa duyệt');
    });

    it('blocks modifying a terminal APPROVED leave request with 409', async () => {
      pool.query.mockResolvedValueOnce([[{
        id: 'lv-2',
        staff_id: 'EMP-DOC-001',
        status: 'APPROVED',
        start_date: '2026-10-01',
        leave_type: 'ANNUAL',
        days_requested: 1
      }]]);

      const token = makeToken('HR_MANAGER', 'EMP-HR-001');
      const res = await request(app)
        .patch('/api/leave/lv-2/status')
        .set('Authorization', `Bearer ${token}`)
        .send({ status: 'REJECTED' });

      expect(res.status).toBe(409);
    });

    it('approves DEPT_APPROVED -> APPROVED and deducts Leave_Balances inside transaction', async () => {
      const mockConn = {
        beginTransaction: jest.fn().mockResolvedValue(),
        query: jest.fn().mockResolvedValue([{ affectedRows: 1 }]),
        commit: jest.fn().mockResolvedValue(),
        rollback: jest.fn().mockResolvedValue(),
        release: jest.fn()
      };
      pool.getConnection.mockResolvedValueOnce(mockConn);
      pool.query
        .mockResolvedValueOnce([[{
          id: 'lv-3',
          staff_id: 'EMP-DOC-001',
          status: 'DEPT_APPROVED',
          start_date: '2026-10-01',
          leave_type: 'ANNUAL',
          days_requested: 2
        }]])
        .mockResolvedValueOnce([[{ id: 'lv-3', status: 'APPROVED' }]]);

      const token = makeToken('HR_MANAGER', 'EMP-HR-001');
      const res = await request(app)
        .patch('/api/leave/lv-3/status')
        .set('Authorization', `Bearer ${token}`)
        .send({ status: 'APPROVED' });

      expect(res.status).toBe(200);
      expect(mockConn.beginTransaction).toHaveBeenCalled();
      expect(mockConn.commit).toHaveBeenCalled();
      expect(mockConn.query).toHaveBeenCalledTimes(2);
    });
  });

  describe('Payroll Run State Machine & Empty-Run Guard', () => {
    it('blocks mutating terminal COMPLETED payroll run with 409', async () => {
      pool.query.mockResolvedValueOnce([[{ id: 'run-done', status: 'COMPLETED' }]]);

      const token = makeToken('HOSPITAL_DIRECTOR', 'EMP-DIR-001');
      const res = await request(app)
        .patch('/api/payroll/runs/run-done/status')
        .set('Authorization', `Bearer ${token}`)
        .send({ status: 'APPROVED' });

      expect(res.status).toBe(409);
    });

    it('blocks backward transition APPROVED -> DRAFT with 409', async () => {
      pool.query.mockResolvedValueOnce([[{ id: 'run-app', status: 'APPROVED' }]]);

      const token = makeToken('HOSPITAL_DIRECTOR', 'EMP-DIR-001');
      const res = await request(app)
        .patch('/api/payroll/runs/run-app/status')
        .set('Authorization', `Bearer ${token}`)
        .send({ status: 'DRAFT' });

      expect(res.status).toBe(409);
    });

    it('blocks approving an empty payroll run (0 payslips) with 400', async () => {
      pool.query
        .mockResolvedValueOnce([[{ id: 'run-empty', status: 'PROCESSING' }]])
        .mockResolvedValueOnce([[{ slip_count: 0 }]]);

      const token = makeToken('HOSPITAL_DIRECTOR', 'EMP-DIR-001');
      const res = await request(app)
        .patch('/api/payroll/runs/run-empty/status')
        .set('Authorization', `Bearer ${token}`)
        .send({ status: 'APPROVED' });

      expect(res.status).toBe(400);
    });
  });
});
