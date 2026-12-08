import { jest, describe, it, expect, beforeEach } from '@jest/globals';
import request from 'supertest';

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
import departmentService from '../src/services/departmentService.js';

const mockConn = {
  beginTransaction: jest.fn(),
  commit: jest.fn(),
  rollback: jest.fn(),
  query: jest.fn(),
  execute: jest.fn(),
  release: jest.fn()
};

describe('Admin IAM, Executive Overview & Department Operations Tests', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    pool.query.mockReset();
    pool.execute.mockReset();
    pool.getConnection.mockResolvedValue(mockConn);
    mockConn.beginTransaction.mockResolvedValue();
    mockConn.commit.mockResolvedValue();
    mockConn.rollback.mockResolvedValue();
    mockConn.release.mockReturnValue();
  });

  describe('GET /api/admin/overview & /accounts & /roles', () => {
    it('returns aggregated executive KPIs and recent leaves on 200 OK', async () => {
      pool.query
        .mockResolvedValueOnce([[{ total_employees: 23 }]])
        .mockResolvedValueOnce([[{ total_departments: 8 }]])
        .mockResolvedValueOnce([[{ pending_leaves: 4 }]])
        .mockResolvedValueOnce([[{ expiring_licenses_30d: 2 }]])
        .mockResolvedValueOnce([[{ expired_licenses: 1 }]])
        .mockResolvedValueOnce([[{ total_disbursed_vnd: '150000000.00' }]])
        .mockResolvedValueOnce([[{ upcoming_shifts: 45 }]])
        .mockResolvedValueOnce([[{ locked_accounts: 1, active_accounts: 22 }]])
        .mockResolvedValueOnce([[{ id: 'lv-1', staff_id: 'EMP-DOC-001', status: 'PENDING' }]]);

      const res = await request(app).get('/api/admin/overview');
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.kpis.total_employees).toBe(23);
      expect(res.body.data.kpis.total_disbursed_vnd).toBe(150000000);
      expect(res.body.data.recent_leaves).toHaveLength(1);
    });

    it('returns 500 when overview database query fails', async () => {
      pool.query.mockRejectedValueOnce(new Error('DB offline'));
      const res = await request(app).get('/api/admin/overview');
      expect(res.status).toBe(500);
      expect(res.body.success).toBe(false);
    });

    it('lists all IAM accounts and RBAC role permissions', async () => {
      pool.query.mockResolvedValueOnce([[{ account_id: 'acc-1', username: 'admin', role_code: 'SUPER_ADMIN' }]]);
      const accRes = await request(app).get('/api/admin/accounts');
      expect(accRes.status).toBe(200);
      expect(accRes.body.count).toBe(1);

      pool.query
        .mockResolvedValueOnce([[{ id: 1, role_code: 'SUPER_ADMIN', name: 'Admin' }, { id: 2, role_code: 'DOCTOR', name: 'Doctor' }]])
        .mockResolvedValueOnce([[{ role_id: 1, permission_code: 'ADMIN_ALL', module: 'IAM', description: 'Full' }]]);
      const roleRes = await request(app).get('/api/admin/roles');
      expect(roleRes.status).toBe(200);
      expect(roleRes.body.data[0].permissions).toHaveLength(1);
      expect(roleRes.body.data[1].permissions).toEqual([]);
    });
  });

  describe('PATCH /api/admin/accounts/:id/lock & POST /reset-password', () => {
    it('returns 400 when is_locked is missing and 404 when account does not exist', async () => {
      const badRes = await request(app).patch('/api/admin/accounts/acc-1/lock').send({});
      expect(badRes.status).toBe(400);

      pool.query.mockResolvedValueOnce([[]]);
      const notFound = await request(app).patch('/api/admin/accounts/acc-999/lock').send({ is_locked: true });
      expect(notFound.status).toBe(404);
    });

    it('blocks self-lockout with 403 and allows locking another account with audit log', async () => {
      pool.query.mockResolvedValueOnce([[{ id: 'acc-self', employee_code: 'EMP-ADM-001', is_locked: 0 }]]);
      const selfRes = await request(app).patch('/api/admin/accounts/acc-self/lock').send({ is_locked: true });
      expect(selfRes.status).toBe(403);

      pool.query
        .mockResolvedValueOnce([[{ id: 'acc-doc', employee_code: 'EMP-DOC-002', is_locked: 0, username: 'dr.b' }]])
        .mockResolvedValueOnce([{ affectedRows: 1 }])
        .mockResolvedValueOnce([[{ id: 'acc-doc', is_locked: 1, employee_code: 'EMP-DOC-002' }]]);
      pool.execute.mockResolvedValueOnce([{ affectedRows: 1 }]);

      const okRes = await request(app).patch('/api/admin/accounts/acc-doc/lock').send({ is_locked: true });
      expect(okRes.status).toBe(200);
      expect(okRes.body.data.is_locked).toBe(1);
    });

    it('validates reset password length and hashes valid new password', async () => {
      const missingRes = await request(app).post('/api/admin/accounts/12/reset-password').send({});
      expect(missingRes.status).toBe(400);

      const shortRes = await request(app).post('/api/admin/accounts/12/reset-password').send({ new_password: '123' });
      expect(shortRes.status).toBe(400);

      pool.query
        .mockResolvedValueOnce([[{ id: 'acc-12', username: 'nurse.a', employee_code: 'EMP-NUR-001' }]])
        .mockResolvedValueOnce([{ affectedRows: 1 }]);
      pool.execute.mockResolvedValueOnce([{ affectedRows: 1 }]);

      const okRes = await request(app)
        .post('/api/admin/accounts/12/reset-password')
        .send({ new_password: 'NewStrongPass!2026' });
      expect(okRes.status).toBe(200);
      expect(okRes.body.success).toBe(true);
    });
  });

  describe('POST /api/admin/broadcast & POST /api/admin/onboard', () => {
    it('broadcasts to department, all active staff, single user, and validates missing body', async () => {
      const bad = await request(app).post('/api/admin/broadcast').send({ title: 'Notice' });
      expect(bad.status).toBe(400);

      pool.execute.mockResolvedValue([{ affectedRows: 1 }]);
      const singleRes = await request(app).post('/api/admin/broadcast').send({
        title: 'Direct Alert',
        message: 'Check license renewal',
        target_staff_id: 'EMP-DOC-001'
      });
      expect(singleRes.status).toBe(200);
      expect(singleRes.body.sent_count).toBe(1);

      pool.query.mockResolvedValueOnce([[{ employee_code: 'EMP-DOC-001' }, { employee_code: 'EMP-NUR-001' }]]);
      const deptRes = await request(app).post('/api/admin/broadcast').send({
        title: 'ICU Briefing',
        message: 'Meeting at 07:30',
        department_code: 'DEP-HSTC'
      });
      expect(deptRes.status).toBe(200);
      expect(deptRes.body.sent_count).toBe(2);

      pool.query.mockResolvedValueOnce([[]]);
      const emptyRes = await request(app).post('/api/admin/broadcast').send({
        title: 'All Staff',
        message: 'Empty cohort test',
        department_code: 'ALL'
      });
      expect(emptyRes.status).toBe(200);
      expect(emptyRes.body.sent_count).toBe(0);
    });

    it('rolls back onboarding on duplicate employee/username (409) and commits full wizard (201)', async () => {
      mockConn.query.mockResolvedValueOnce([[{ id: 9 }]]);
      const dupEmp = await request(app).post('/api/admin/onboard').send({
        employee_code: 'EMP-DOC-001',
        first_name: 'Minh',
        last_name: 'Nguyen',
        email: 'minh@hospital.org',
        department_code: 'DEP-HSTC'
      });
      expect(dupEmp.status).toBe(409);
      expect(mockConn.rollback).toHaveBeenCalledTimes(1);

      mockConn.query
        .mockResolvedValueOnce([[]])
        .mockResolvedValueOnce([[{ id: 'acc-dup' }]]);
      const dupUser = await request(app).post('/api/admin/onboard').send({
        employee_code: 'EMP-NEW-099',
        first_name: 'Minh',
        last_name: 'Nguyen',
        email: 'new99@hospital.org',
        username: 'admin',
        department_code: 'DEP-HSTC'
      });
      expect(dupUser.status).toBe(409);

      mockConn.query
        .mockResolvedValueOnce([[]])
        .mockResolvedValueOnce([[]]);
      mockConn.execute
        .mockResolvedValueOnce([{ insertId: 77 }])
        .mockResolvedValueOnce([{ affectedRows: 1 }])
        .mockResolvedValueOnce([{ affectedRows: 1 }])
        .mockResolvedValueOnce([{ affectedRows: 1 }])
        .mockResolvedValueOnce([{ affectedRows: 1 }]);

      const ok = await request(app).post('/api/admin/onboard').send({
        employee_code: 'EMP-NEW-100',
        first_name: 'Lan',
        last_name: 'Tran',
        email: 'lan.tran@hospital.org',
        department_code: 'DEP-HSTC',
        role: 'DOCTOR',
        hire_date: '2026-09-01',
        medical_license: { license_number: 'CCHN-99881/BYT' }
      });
      expect(ok.status).toBe(201);
      expect(ok.body.employee_id).toBe(77);
      expect(mockConn.commit).toHaveBeenCalledTimes(1);
    });
  });

  describe('Department CRUD Routes & Service', () => {
    it('handles create (400, 409, 201), active-only query, and PATCH update', async () => {
      const bad = await request(app).post('/api/departments').send({ name: 'Missing Code' });
      expect(bad.status).toBe(400);

      pool.query.mockResolvedValueOnce([[{ id: 1 }]]);
      const conflict = await request(app).post('/api/departments').send({ department_code: 'DEP-HSTC', name: 'ICU' });
      expect(conflict.status).toBe(409);

      pool.query
        .mockResolvedValueOnce([[]])
        .mockResolvedValueOnce([[{ id: 12, department_code: 'DEP-TMH', name: 'Tai Mũi Họng', status: 'ACTIVE' }]]);
      pool.execute.mockResolvedValueOnce([{ insertId: 12 }]);
      const created = await request(app).post('/api/departments').send({
        department_code: 'DEP-TMH',
        name: 'Tai Mũi Họng',
        location: 'Tòa B'
      });
      expect(created.status).toBe(201);
      expect(created.body.data.department_code).toBe('DEP-TMH');

      pool.query
        .mockResolvedValueOnce([{ affectedRows: 1 }])
        .mockResolvedValueOnce([[{ id: 12, department_code: 'DEP-TMH', name: 'Khoa TMH Mở Rộng', status: 'INACTIVE' }]]);
      const updated = await request(app).patch('/api/departments/DEP-TMH').send({
        name: 'Khoa TMH Mở Rộng',
        status: 'INACTIVE'
      });
      expect(updated.status).toBe(200);
      expect(updated.body.data.status).toBe('INACTIVE');

      pool.query.mockResolvedValueOnce([[]]);
      const activeOnly = await departmentService.getAllDepartments(false);
      expect(activeOnly).toEqual([]);
      expect(pool.query.mock.calls.at(-1)[0]).toContain("d.status = 'ACTIVE'");
    });
  });
});
