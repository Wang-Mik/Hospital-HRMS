import { jest, describe, it, expect, beforeEach } from '@jest/globals';
import request from 'supertest';

// Mock database pool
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

const mockConnection = {
  beginTransaction: jest.fn(),
  commit: jest.fn(),
  rollback: jest.fn(),
  query: jest.fn(),
  execute: jest.fn(),
  release: jest.fn()
};

describe('Backend Employee Routes & Controller Tests', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    pool.getConnection.mockResolvedValue(mockConnection);
    mockConnection.beginTransaction.mockResolvedValue();
    mockConnection.commit.mockResolvedValue();
    mockConnection.rollback.mockResolvedValue();
    mockConnection.release.mockReturnValue();
  });

  describe('GET /api/employees/:id', () => {
    it('should return employee record with active medical licenses', async () => {
      const mockEmp = {
        id: 1,
        employee_code: 'EMP-DOC-001',
        first_name: 'Alexander',
        last_name: 'Wright',
        email: 'dr.wright@hospital.org',
        role: 'DEPARTMENT_HEAD',
        department_name: 'Emergency Medicine (ER)'
      };

      const mockLicenses = [
        {
          id: 1,
          employee_id: 1,
          license_type: 'State Medical Board License (MD)',
          license_number: 'MD-99281-ER',
          expiration_date: '2026-12-31',
          verification_status: 'VERIFIED'
        }
      ];

      pool.query
        .mockResolvedValueOnce([[mockEmp]])
        .mockResolvedValueOnce([mockLicenses]);

      const res = await request(app).get('/api/employees/1');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.employee_code).toBe('EMP-DOC-001');
      expect(res.body.data.active_medical_licenses).toHaveLength(1);
    });

    it('should return 404 when employee does not exist', async () => {
      pool.query.mockResolvedValueOnce([[]]);

      const res = await request(app).get('/api/employees/EMP-NONEXISTENT');

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
    });
  });

  describe('POST /api/employees', () => {
    it('should create a new employee with valid data and medical licenses', async () => {
      mockConnection.query
        .mockResolvedValueOnce([[]]) // duplicate check: none
        .mockResolvedValueOnce([[{ id: 1 }]]); // department check: exists
      mockConnection.execute
        .mockResolvedValueOnce([{ insertId: 42 }]) // insert employee
        .mockResolvedValueOnce([{ insertId: 101 }]); // insert license

      const res = await request(app)
        .post('/api/employees')
        .send({
          employee_code: 'EMP-DOC-042',
          first_name: 'Gregory',
          last_name: 'House',
          email: 'dr.house@hospital.org',
          department_id: 1,
          role: 'DOCTOR',
          medical_licenses: [
            {
              license_type: 'State Medical Board License (MD)',
              license_number: 'MD-112233',
              issue_date: '2020-01-01',
              expiration_date: '2028-01-01'
            }
          ]
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBe(42);
      expect(res.body.data.medical_licenses).toHaveLength(1);
      expect(mockConnection.commit).toHaveBeenCalled();
    });

    it('should return 400 when missing mandatory fields', async () => {
      const res = await request(app)
        .post('/api/employees')
        .send({
          first_name: 'Gregory'
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });

    it('should return 400 when email format is invalid', async () => {
      const res = await request(app)
        .post('/api/employees')
        .send({
          employee_code: 'EMP-DOC-042',
          first_name: 'Gregory',
          last_name: 'House',
          email: 'invalid-email-string'
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });

    it('should return 400 when department does not exist', async () => {
      mockConnection.query
        .mockResolvedValueOnce([[]]) // duplicate check: none
        .mockResolvedValueOnce([[]]); // department check: NOT FOUND

      const res = await request(app)
        .post('/api/employees')
        .send({
          employee_code: 'EMP-DOC-042',
          first_name: 'Gregory',
          last_name: 'House',
          email: 'dr.house@hospital.org',
          department_id: 999
        });

      expect(res.status).toBe(400);
      expect(mockConnection.rollback).toHaveBeenCalled();
    });

    it('should return 409 when employee_code or email already exists', async () => {
      mockConnection.query.mockResolvedValueOnce([[{ id: 1, employee_code: 'EMP-DOC-001', email: 'dr.wright@hospital.org' }]]);

      const res = await request(app)
        .post('/api/employees')
        .send({
          employee_code: 'EMP-DOC-001',
          first_name: 'Duplicate',
          last_name: 'Doctor',
          email: 'dup@hospital.org'
        });

      expect(res.status).toBe(409);
      expect(res.body.success).toBe(false);
      expect(mockConnection.rollback).toHaveBeenCalled();
    });
  });

  describe('Emergency Contacts Endpoints', () => {
    it('POST /api/employees/:staff_id/emergency-contacts should add emergency contact', async () => {
      pool.execute.mockResolvedValueOnce([{ affectedRows: 1 }]);

      const res = await request(app)
        .post('/api/employees/EMP-DOC-001/emergency-contacts')
        .send({
          contact_name: 'Rachel Wright',
          relationship: 'Spouse',
          phone_number: '+1-555-0811'
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.staff_id).toBe('EMP-DOC-001');
    });

    it('POST /api/employees/:staff_id/emergency-contacts should return 400 when fields missing', async () => {
      const res = await request(app)
        .post('/api/employees/EMP-DOC-001/emergency-contacts')
        .send({
          contact_name: 'Rachel'
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });

    it('GET /api/employees/:staff_id/emergency-contacts should return contacts list', async () => {
      const mockContacts = [
        {
          id: '11111111-ec11-4111-8111-111111111111',
          staff_id: 'EMP-DOC-001',
          contact_name: 'Rachel Wright',
          relationship: 'Spouse',
          phone_number: '+1-555-0811'
        }
      ];

      pool.query.mockResolvedValueOnce([mockContacts]);

      const res = await request(app).get('/api/employees/EMP-DOC-001/emergency-contacts');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveLength(1);
    });
  });

  describe('Documents Endpoints', () => {
    it('POST /api/employees/:staff_id/documents should upload document', async () => {
      pool.execute.mockResolvedValueOnce([{ affectedRows: 1 }]);

      const res = await request(app)
        .post('/api/employees/EMP-DOC-001/documents')
        .send({
          document_name: 'Medical_Diploma.pdf',
          document_type: 'CERTIFICATE',
          file_url: 'https://storage.hospital-hrm.org/docs/diploma.pdf'
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.document_type).toBe('CERTIFICATE');
    });

    it('POST /api/employees/:staff_id/documents should return 400 for invalid document_type', async () => {
      const res = await request(app)
        .post('/api/employees/EMP-DOC-001/documents')
        .send({
          document_name: 'Medical_Diploma.pdf',
          document_type: 'INVALID_TYPE',
          file_url: 'https://storage.hospital-hrm.org/docs/diploma.pdf'
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });

    it('GET /api/employees/:staff_id/documents should list documents', async () => {
      const mockDocs = [
        {
          id: '11111111-doc1-4111-8111-111111111111',
          staff_id: 'EMP-DOC-001',
          document_name: 'Medical_Diploma.pdf',
          document_type: 'CERTIFICATE',
          file_url: 'https://storage.hospital-hrm.org/docs/diploma.pdf'
        }
      ];

      pool.query.mockResolvedValueOnce([mockDocs]);

      const res = await request(app).get('/api/employees/EMP-DOC-001/documents');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveLength(1);
    });
  });

  describe('Directory Filters, Profile, Avatar, Licenses & Certifications', () => {
    it('GET /api/employees filters by department_code/role/status/search and handles 500 error', async () => {
      pool.query.mockResolvedValueOnce([[{
        id: 2,
        employee_code: 'EMP-DOC-002',
        first_name: 'Hung',
        last_name: 'Tran',
        role: 'DOCTOR',
        highest_degree_level: 'SPECIALIST_1'
      }]]);

      const ok = await request(app).get('/api/employees?department_code=DEP-HSTC&role=DOCTOR&status=ACTIVE&search=Hung');
      expect(ok.status).toBe(200);
      expect(ok.body.count).toBe(1);
      expect(ok.body.data[0].clinical_title_prefix).toBeDefined();

      pool.query.mockRejectedValueOnce(new Error('Pool failure'));
      const fail = await request(app).get('/api/employees');
      expect(fail.status).toBe(500);
    });

    it('updates self profile, avatar, admin fields, and deletes emergency contact', async () => {
      pool.query
        .mockResolvedValueOnce([{ affectedRows: 1 }])
        .mockResolvedValueOnce([[{ id: 1, employee_code: 'EMP-DOC-001', personal_phone: '0909123456', role: 'DOCTOR' }]])
        .mockResolvedValueOnce([[]]);
      const prof = await request(app)
        .patch('/api/employees/EMP-DOC-001/profile')
        .send({ personal_phone: '0909123456', home_address: '123 Le Loi' });
      expect(prof.status).toBe(200);
      expect(prof.body.data.personal_phone).toBe('0909123456');

      pool.query
        .mockResolvedValueOnce([{ affectedRows: 1 }])
        .mockResolvedValueOnce([[{ id: 1, employee_code: 'EMP-DOC-001', avatar_url: '/avatars/doc1.png', role: 'DOCTOR' }]])
        .mockResolvedValueOnce([[]]);
      const av = await request(app)
        .post('/api/employees/EMP-DOC-001/avatar')
        .send({ avatar_url: '/avatars/doc1.png' });
      expect(av.status).toBe(200);
      expect(av.body.data.avatar_url).toBe('/avatars/doc1.png');

      pool.query
        .mockResolvedValueOnce([{ affectedRows: 1 }])
        .mockResolvedValueOnce([[{ id: 1, employee_code: 'EMP-DOC-001', department_code: 'DEP-NOI', role: 'DEPARTMENT_HEAD' }]])
        .mockResolvedValueOnce([[]]);
      const adm = await request(app)
        .patch('/api/employees/EMP-DOC-001/admin-update')
        .send({ department_code: 'DEP-NOI', role: 'DEPARTMENT_HEAD' });
      expect(adm.status).toBe(200);
      expect(adm.body.data.department_code).toBe('DEP-NOI');

      pool.query.mockResolvedValueOnce([{ affectedRows: 1 }]);
      const delEc = await request(app).delete('/api/employees/EMP-DOC-001/emergency-contacts/ec-1');
      expect(delEc.status).toBe(200);
    });

    it('lists, creates, and verifies medical licenses & specialized certifications', async () => {
      pool.query.mockResolvedValueOnce([[{ id: 10, license_number: 'CCHN-777', verification_status: 'VERIFIED' }]]);
      const licList = await request(app).get('/api/employees/licenses?status=VERIFIED&search=777');
      expect(licList.status).toBe(200);
      expect(licList.body.data).toHaveLength(1);

      pool.query
        .mockResolvedValueOnce([[{ id: 5 }]]) // staff_code -> employee_id
        .mockResolvedValueOnce([{ insertId: 11 }])
        .mockResolvedValueOnce([[{ id: 11, staff_code: 'EMP-DOC-002', license_number: 'CCHN-NEW-11' }]]);
      const licCreate = await request(app)
        .post('/api/employees/licenses')
        .send({
          staff_code: 'EMP-DOC-002',
          license_type: 'Bác sĩ Đa khoa',
          license_number: 'CCHN-NEW-11',
          expiration_date: '2030-01-01'
        });
      expect(licCreate.status).toBe(201);
      expect(licCreate.body.data.license_number).toBe('CCHN-NEW-11');

      const badStatus = await request(app)
        .patch('/api/employees/licenses/11/status')
        .send({ status: 'INVALID' });
      expect(badStatus.status).toBe(400);

      pool.query
        .mockResolvedValueOnce([{ affectedRows: 1 }])
        .mockResolvedValueOnce([[{ id: 11, verification_status: 'EXPIRED' }]]);
      const okStatus = await request(app)
        .patch('/api/employees/licenses/11/status')
        .send({ status: 'EXPIRED' });
      expect(okStatus.status).toBe(200);
      expect(okStatus.body.data.verification_status).toBe('EXPIRED');

      // Specialized certification add + delete
      pool.query
        .mockResolvedValueOnce([{ affectedRows: 1 }])
        .mockResolvedValueOnce([[{ id: 'cert-1', certificate_name: 'ACLS Advanced' }]]);
      const certAdd = await request(app)
        .post('/api/employees/EMP-DOC-001/certifications')
        .send({
          certificate_name: 'ACLS Advanced',
          issuing_organization: 'Hội Hồi sức',
          issue_date: '2026-01-15',
          cme_hours: 24
        });
      expect(certAdd.status).toBe(201);

      pool.query.mockResolvedValueOnce([{ affectedRows: 1 }]);
      const certDel = await request(app).delete('/api/employees/EMP-DOC-001/certifications/cert-1');
      expect(certDel.status).toBe(200);
    });
  });
});
