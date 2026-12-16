import { jest, describe, it, expect, beforeEach } from '@jest/globals';
import request from 'supertest';
import jwt from 'jsonwebtoken';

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
import { surgeDispatchService } from '../src/services/surgeDispatchService.js';

const JWT_SECRET = process.env.JWT_SECRET || 'clinical_dev_secret_key_hrm_2026';

function generateAuthToken(payload = {}) {
  return jwt.sign(
    {
      id: 1,
      employee_code: 'EMP-HEAD-001',
      role: 'DEPARTMENT_HEAD',
      department_code: 'DEP-KHB',
      ...payload
    },
    JWT_SECRET,
    { expiresIn: '1h' }
  );
}

describe('Hệ Thống Điều Động Tăng Cường & Bù Đắp Nhân Lực Tests', () => {
  let mockConnection;

  beforeEach(() => {
    jest.clearAllMocks();
    pool.query.mockReset();
    pool.execute.mockReset();

    mockConnection = {
      query: jest.fn(),
      execute: jest.fn(),
      beginTransaction: jest.fn().mockResolvedValue(),
      commit: jest.fn().mockResolvedValue(),
      rollback: jest.fn().mockResolvedValue(),
      release: jest.fn()
    };
    pool.getConnection.mockResolvedValue(mockConnection);
  });

  describe('GET /api/surge-dispatches/candidates/:departmentCode', () => {
    it('should return ranked candidates with unified Frontend & Backend contract fields', async () => {
      const mockStaff = [
        {
          emp_id: 1,
          employee_code: 'EMP-DOC-008',
          first_name: 'Văn Khang',
          last_name: 'Lê',
          role: 'DEPARTMENT_HEAD',
          specialty: 'Cấp Cứu Ban Đầu',
          phone: '0908123456',
          department_code: 'DEP-KHB',
          department_name: 'Khoa Khám Bệnh & Cấp Cứu Ban Đầu',
          on_call_shift_id: 'shift-oncall-1',
          shift_type: 'ON_CALL',
          shift_status: 'ON_CALL'
        },
        {
          emp_id: 2,
          employee_code: 'EMP-DOC-009',
          first_name: 'Minh Trí',
          last_name: 'Nguyễn',
          role: 'DOCTOR',
          specialty: 'Hồi Sức Cấp Cứu',
          phone: '0908234567',
          department_code: 'DEP-KHB',
          department_name: 'Khoa Khám Bệnh & Cấp Cứu Ban Đầu',
          on_call_shift_id: null,
          shift_type: null,
          shift_status: null
        }
      ];

      const mockLicenses = [
        { employee_id: 1, license_number: 'CCHN-001', verification_status: 'VERIFIED', expiration_date: '2028-12-31' },
        { employee_id: 2, license_number: 'CCHN-002', verification_status: 'VERIFIED', expiration_date: '2028-12-31' }
      ];

      pool.query.mockResolvedValueOnce([mockStaff]);
      pool.query.mockResolvedValueOnce([mockLicenses]);
      pool.query.mockResolvedValueOnce([[]]);
      pool.query.mockResolvedValueOnce([[]]);
      pool.query.mockResolvedValueOnce([[]]);

      const token = generateAuthToken();
      const res = await request(app)
        .get('/api/surge-dispatches/candidates/DEP-KHB?staff_type=DOCTOR')
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.candidates).toHaveLength(2);
      expect(res.body.data.top_candidates).toHaveLength(2);
      expect(res.body.data.candidates[0].staff_id).toBe('EMP-DOC-008');
      expect(res.body.data.candidates[0].full_name).toBe('Lê Văn Khang');
      expect(res.body.data.candidates[0].license_number).toBe('CCHN-001');
      expect(res.body.data.candidates[0].eta_minutes).toBe(15);
      expect(res.body.data.candidates[0].has_on_call_today).toBe(true);
      expect(res.body.data.candidates[0].priority_tier).toBe(1);
      expect(res.body.data.candidates[0].tier_code).toBe('T1_ON_CALL_INTERNAL');
      expect(res.body.data.candidates[0].ranking_criteria).toBeDefined();
      expect(res.body.data.candidates[0].ranking_criteria.justification).toContain('Lê Văn Khang');
      expect(res.body.data.candidates[1].priority_tier).toBe(2);
      expect(res.body.data.candidates[1].tier_code).toBe('T2_INTERNAL_STANDBY');
      expect(res.body.data.candidates[0].phone_contact).toBe('0908123456');
    });

    it('should rank candidates lexicographically by Tier -> 30d Fairness -> Monthly Hours and demote >200h to T4', async () => {
      const mockStaff = [
        {
          emp_id: 10,
          employee_code: 'EMP-DOC-OVER200',
          first_name: 'Minh',
          last_name: 'Đặng',
          role: 'DOCTOR',
          specialty: 'Khám Bệnh',
          hire_date: '2018-01-01',
          phone: '0908111222',
          department_code: 'DEP-KHB',
          department_name: 'Khoa Khám Bệnh',
          on_call_shift_id: 'oc-1'
        },
        {
          emp_id: 11,
          employee_code: 'EMP-DOC-FREQUENT',
          first_name: 'Hùng',
          last_name: 'Trần',
          role: 'DOCTOR',
          specialty: 'Khám Bệnh',
          hire_date: '2019-01-01',
          phone: '0908111333',
          department_code: 'DEP-KHB',
          department_name: 'Khoa Khám Bệnh',
          on_call_shift_id: null
        },
        {
          emp_id: 12,
          employee_code: 'EMP-DOC-FRESH',
          first_name: 'Lan',
          last_name: 'Nguyễn',
          role: 'DOCTOR',
          specialty: 'Khám Bệnh',
          hire_date: '2022-01-01',
          phone: '0908111444',
          department_code: 'DEP-KHB',
          department_name: 'Khoa Khám Bệnh',
          on_call_shift_id: null
        }
      ];

      const mockLicenses = [
        { employee_id: 10, license_number: 'CCHN-100', verification_status: 'VERIFIED', issue_date: '2017-01-01', expiration_date: '2028-12-31' },
        { employee_id: 11, license_number: 'CCHN-101', verification_status: 'VERIFIED', issue_date: '2018-01-01', expiration_date: '2028-12-31' },
        { employee_id: 12, license_number: 'CCHN-102', verification_status: 'VERIFIED', issue_date: '2021-01-01', expiration_date: '2028-12-31' }
      ];

      // EMP-DOC-OVER200 has 210h (>200h ceiling -> demoted to T4 despite ON_CALL)
      // EMP-DOC-FREQUENT has 100h, EMP-DOC-FRESH has 140h
      const mockMonthlyAttendances = [
        { staff_id: 'EMP-DOC-OVER200', total_minutes: 12600 },
        { staff_id: 'EMP-DOC-FREQUENT', total_minutes: 6000 },
        { staff_id: 'EMP-DOC-FRESH', total_minutes: 8400 }
      ];

      // EMP-DOC-FREQUENT already accepted 2 dispatches in past 30d; EMP-DOC-FRESH accepted 0
      const mockRecentSurges = [
        { staff_id: 'EMP-DOC-FREQUENT', recent_accepted_30d: 2 }
      ];

      pool.query
        .mockResolvedValueOnce([mockStaff])
        .mockResolvedValueOnce([mockLicenses])
        .mockResolvedValueOnce([[]])
        .mockResolvedValueOnce([[]])
        .mockResolvedValueOnce([mockMonthlyAttendances])
        .mockResolvedValueOnce([[]]) // leave
        .mockResolvedValueOnce([[]]) // active/upcoming shifts
        .mockResolvedValueOnce([mockRecentSurges]); // recent 30d surges

      const token = generateAuthToken();
      const res = await request(app)
        .get('/api/surge-dispatches/candidates/DEP-KHB?staff_type=DOCTOR')
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.data.candidates).toHaveLength(3);
      // #1: EMP-DOC-FRESH (T2, 0 surges in 30d -> beats EMP-DOC-FREQUENT with 2 surges per Q1)
      expect(res.body.data.candidates[0].staff_id).toBe('EMP-DOC-FRESH');
      expect(res.body.data.candidates[0].priority_tier).toBe(2);
      // #2: EMP-DOC-FREQUENT (T2, 2 surges in 30d)
      expect(res.body.data.candidates[1].staff_id).toBe('EMP-DOC-FREQUENT');
      expect(res.body.data.candidates[1].priority_tier).toBe(2);
      // #3: EMP-DOC-OVER200 (demoted to T4 due to 210h > 200h OT ceiling per Q2)
      expect(res.body.data.candidates[2].staff_id).toBe('EMP-DOC-OVER200');
      expect(res.body.data.candidates[2].priority_tier).toBe(4);
      expect(res.body.data.candidates[2].is_overtime_cap).toBe(true);
      expect(res.body.data.candidates[2].month_hours).toBe(210);
    });

    it('should strictly exclude staff in 24h rest interval after a 14h night shift (RESTING_POST_NIGHT)', async () => {
      const mockStaff = [
        {
          emp_id: 3,
          employee_code: 'EMP-DOC-010',
          first_name: 'Phương Thảo',
          last_name: 'Trần',
          role: 'DOCTOR',
          specialty: 'Khám Bệnh',
          phone: '0908345678',
          department_code: 'DEP-KHB',
          department_name: 'Khoa Khám Bệnh',
          on_call_shift_id: 'shift-oncall-2',
          shift_type: 'ON_CALL',
          shift_status: 'ON_CALL'
        }
      ];

      const mockLicenses = [
        { employee_id: 3, license_number: 'CCHN-003', verification_status: 'VERIFIED', expiration_date: '2028-12-31' }
      ];

      const mockNightShifts = [
        { staff_id: 'EMP-DOC-010', end_time: '2026-11-05 08:00:00' }
      ];

      pool.query.mockResolvedValueOnce([mockStaff]);
      pool.query.mockResolvedValueOnce([mockLicenses]);
      pool.query.mockResolvedValueOnce([mockNightShifts]);
      pool.query.mockResolvedValueOnce([[]]);
      pool.query.mockResolvedValueOnce([[]]);

      const token = generateAuthToken();
      const res = await request(app)
        .get('/api/surge-dispatches/candidates/DEP-KHB')
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.data.candidates).toHaveLength(0);
      expect(res.body.data.excluded_candidates).toHaveLength(1);
      expect(res.body.data.excluded_candidates[0].staff_id).toBe('EMP-DOC-010');
      expect(res.body.data.excluded_candidates[0].exclusion_reason).toContain('RESTING_POST_NIGHT');
    });

    it('should strictly exclude staff with expired or unverified medical license', async () => {
      const mockStaff = [
        {
          emp_id: 4,
          employee_code: 'EMP-DOC-011',
          first_name: 'Văn B',
          last_name: 'Đỗ',
          role: 'DOCTOR',
          specialty: 'Cấp Cứu',
          phone: '0908999999',
          department_code: 'DEP-KHB',
          department_name: 'Khoa Khám Bệnh',
          on_call_shift_id: 'shift-oncall-3',
          shift_type: 'ON_CALL',
          shift_status: 'ON_CALL'
        }
      ];

      const mockLicenses = [
        { employee_id: 4, license_number: 'CCHN-OLD', verification_status: 'VERIFIED', expiration_date: '2020-01-01' }
      ];

      pool.query.mockResolvedValueOnce([mockStaff]);
      pool.query.mockResolvedValueOnce([mockLicenses]);
      pool.query.mockResolvedValueOnce([[]]);
      pool.query.mockResolvedValueOnce([[]]);
      pool.query.mockResolvedValueOnce([[]]);

      const token = generateAuthToken();
      const res = await request(app)
        .get('/api/surge-dispatches/candidates/DEP-KHB')
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.data.candidates).toHaveLength(0);
      expect(res.body.data.excluded_candidates).toHaveLength(1);
      expect(res.body.data.excluded_candidates[0].exclusion_reason).toContain('hết hiệu lực');
    });
  });

  describe('POST /api/surge-dispatches (Dispatch Execution & Concurrency)', () => {
    it('should create an active surge dispatch session and return dispatch_id and responder_name', async () => {
      mockConnection.query.mockResolvedValueOnce([[]]);

      pool.query.mockResolvedValueOnce([[
        {
          emp_id: 1,
          employee_code: 'EMP-DOC-008',
          first_name: 'Văn Khang',
          last_name: 'Lê',
          role: 'DEPARTMENT_HEAD',
          specialty: 'Cấp Cứu',
          phone: '0908123456',
          department_code: 'DEP-KHB',
          department_name: 'Khoa Khám Bệnh & Cấp Cứu Ban Đầu',
          on_call_shift_id: 'shift-oncall-1'
        }
      ]]);
      pool.query.mockResolvedValueOnce([[{ employee_id: 1, license_number: 'CCHN-001', verification_status: 'VERIFIED', expiration_date: '2028-12-31' }]]);
      pool.query.mockResolvedValueOnce([[]]);
      pool.query.mockResolvedValueOnce([[]]);
      pool.query.mockResolvedValueOnce([[]]);
      pool.query.mockResolvedValueOnce([[]]); // Leave C3
      pool.query.mockResolvedValueOnce([[]]); // Active / 24h Shifts
      pool.query.mockResolvedValueOnce([[]]); // Recent 30d surges
      pool.query.mockResolvedValueOnce([[{ staff_id: 'EMP-DOC-008', degree_level: 'SPECIALIST_2' }]]); // Academic_Degrees

      mockConnection.execute.mockResolvedValueOnce([{ affectedRows: 1 }]);
      mockConnection.execute.mockResolvedValueOnce([{ affectedRows: 1 }]);

      pool.query.mockResolvedValueOnce([[
        {
          id: 'surge-uuid-1',
          department_code: 'DEP-KHB',
          alert_level: 'CODE_RED',
          reason: 'Tai nạn giao thông liên hoàn 15 nạn nhân',
          selected_staff_id: 'EMP-DOC-008',
          phone_contact: '0908123456',
          status: 'IN_PROGRESS',
          response_status: 'PENDING'
        }
      ]]);

      const token = generateAuthToken();
      const res = await request(app)
        .post('/api/surge-dispatches')
        .set('Authorization', `Bearer ${token}`)
        .send({
          department_code: 'DEP-KHB',
          alert_level: 'CODE_RED',
          reason: 'Tai nạn giao thông liên hoàn 15 nạn nhân',
          selected_candidate_id: 'EMP-DOC-008'
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.dispatch_id).toBe('surge-uuid-1');
      expect(res.body.data.alert_level).toBe('CODE_RED');
      expect(res.body.data.selected_staff_id).toBe('EMP-DOC-008');
      expect(res.body.data.responder_name).toBe('Lê Văn Khang');
    });

    it('should reject with 409 Conflict if department already has an active surge dispatch in progress', async () => {
      mockConnection.query.mockResolvedValueOnce([[
        { id: 'active-surge-123', alert_level: 'LEVEL_1_SURGE', reason: 'Quá tải ca cấp cứu' }
      ]]);

      const token = generateAuthToken();
      const res = await request(app)
        .post('/api/surge-dispatches')
        .set('Authorization', `Bearer ${token}`)
        .send({
          department_code: 'DEP-KHB',
          alert_level: 'CODE_RED',
          reason: 'Báo động đỏ mới'
        });

      expect(res.status).toBe(409);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('đang có một phiên điều động khẩn cấp');
    });

    it('should reject with 403 Forbidden if a DEPARTMENT_HEAD tries to dispatch for a different department', async () => {
      const token = generateAuthToken({ role: 'DEPARTMENT_HEAD', department_code: 'DEP-KHB' });
      const res = await request(app)
        .post('/api/surge-dispatches')
        .set('Authorization', `Bearer ${token}`)
        .send({
          department_code: 'DEP-HSTC',
          alert_level: 'LEVEL_1_SURGE',
          reason: 'Điều động trái thẩm quyền sang khoa khác'
        });

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('không có thẩm quyền tự ý điều động nhân lực cho khoa khác');
    });
  });

  describe('POST /api/surge-dispatches/:id/log-call (Dispatcher Call Logging & Multi-Step Auto-Fallback)', () => {
    it('should log coordinator call as ACCEPTED_15M (via call_outcome) and return updated session data', async () => {
      pool.query.mockResolvedValueOnce([[
        {
          id: 'surge-1',
          department_code: 'DEP-KHB',
          reason: 'Tăng cường bác sĩ trực',
          status: 'IN_PROGRESS',
          selected_staff_id: 'EMP-DOC-008',
          candidates_snapshot: JSON.stringify([
            { staff_id: 'EMP-DOC-008', full_name: 'Lê Văn Khang', role: 'DOCTOR' }
          ])
        }
      ]]);
      pool.execute.mockResolvedValueOnce([{ affectedRows: 1 }]);
      // Shift sync check & update
      pool.query.mockResolvedValueOnce([[{ id: 'shift-oncall-1', status: 'ON_CALL', shift_type: 'ON_CALL' }]]);
      pool.execute.mockResolvedValueOnce([{ affectedRows: 1 }]);

      const token = generateAuthToken();
      const res = await request(app)
        .post('/api/surge-dispatches/surge-1/log-call')
        .set('Authorization', `Bearer ${token}`)
        .send({
          call_outcome: 'ACCEPTED_15M',
          note: 'Bác sĩ nghe máy ngay và báo đang chuẩn bị xe vào viện.'
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.status).toBe('ACCEPTED');
      expect(res.body.estimated_arrival_minutes).toBe(15);
      expect(res.body.data.dispatch_id).toBe('surge-1');
      expect(res.body.data.response_status).toBe('ACCEPTED');
    });

    it('should progress sequentially #1 -> #2 -> #3 without looping back to #1 when multiple candidates are UNREACHABLE', async () => {
      const mockSnapshotStep1 = [
        { staff_id: 'EMP-DOC-001', staff_name: 'Ứng Viên 1', phone_contact: '0908000001', suitability_score: 95, attempted: true },
        { staff_id: 'EMP-DOC-002', staff_name: 'Ứng Viên 2', phone_contact: '0908000002', suitability_score: 90, attempted: false },
        { staff_id: 'EMP-DOC-003', staff_name: 'Ứng Viên 3', phone_contact: '0908000003', suitability_score: 85, attempted: false }
      ];

      // Step 1: Candidate #1 is UNREACHABLE -> promotes Candidate #2
      pool.query.mockResolvedValueOnce([[
        {
          id: 'surge-seq',
          status: 'IN_PROGRESS',
          selected_staff_id: 'EMP-DOC-001',
          candidates_snapshot: JSON.stringify(mockSnapshotStep1)
        }
      ]]);
      pool.execute.mockResolvedValueOnce([{ affectedRows: 1 }]);

      const token = generateAuthToken();
      const res1 = await request(app)
        .post('/api/surge-dispatches/surge-seq/log-call')
        .set('Authorization', `Bearer ${token}`)
        .send({ call_outcome: 'UNREACHABLE' });

      expect(res1.status).toBe(200);
      expect(res1.body.status).toBe('PROMOTED_NEXT');
      expect(res1.body.promoted_candidate.staff_id).toBe('EMP-DOC-002');
      expect(res1.body.data.selected_staff_id).toBe('EMP-DOC-002');

      // Step 2: Candidate #2 is ALSO UNREACHABLE -> must promote Candidate #3 (NOT loop back to #1!)
      pool.query.mockResolvedValueOnce([[
        {
          id: 'surge-seq',
          status: 'IN_PROGRESS',
          selected_staff_id: 'EMP-DOC-002',
          candidates_snapshot: JSON.stringify(res1.body.data.candidates_snapshot)
        }
      ]]);
      pool.execute.mockResolvedValueOnce([{ affectedRows: 1 }]);

      const res2 = await request(app)
        .post('/api/surge-dispatches/surge-seq/log-call')
        .set('Authorization', `Bearer ${token}`)
        .send({ call_outcome: 'UNREACHABLE' });

      expect(res2.status).toBe(200);
      expect(res2.body.status).toBe('PROMOTED_NEXT');
      expect(res2.body.promoted_candidate.staff_id).toBe('EMP-DOC-003');
      expect(res2.body.data.selected_staff_id).toBe('EMP-DOC-003');
    });
  });

  describe('POST /api/surge-dispatches/:id/resolve', () => {
    it('should close surge dispatch session and set status to RESOLVED', async () => {
      pool.query.mockResolvedValueOnce([[{ id: 'surge-1', status: 'IN_PROGRESS' }]]);
      pool.execute.mockResolvedValueOnce([{ affectedRows: 1 }]);

      const token = generateAuthToken();
      const res = await request(app)
        .post('/api/surge-dispatches/surge-1/resolve')
        .set('Authorization', `Bearer ${token}`)
        .send({
          resolution_notes: 'Tình hình nhân lực khoa đã ổn định.'
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('RESOLVED');
      expect(res.body.message).toContain('kết thúc phiên điều động');
    });
  });

  describe('Attendance Clock-In Surge Transition (handleClockInSurgeTransition)', () => {
    it('should transition shift from ON_CALL to EMERGENCY_ACTIVE on Clock-In', async () => {
      const mockConn = {
        query: jest.fn().mockResolvedValueOnce([[
          {
            id: 'surge-active-99',
            department_code: 'DEP-KHB',
            alert_level: 'CODE_RED',
            selected_staff_id: 'EMP-DOC-008'
          }
        ]]),
        execute: jest.fn().mockResolvedValue([{ affectedRows: 1 }])
      };

      const result = await surgeDispatchService.handleClockInSurgeTransition(
        'EMP-DOC-008',
        '2026-11-05 02:30:00',
        mockConn
      );

      expect(result.is_surge_active).toBe(true);
      expect(result.dispatch_id).toBe('surge-active-99');
      expect(result.allowance_note).toContain('QĐ 73/2011/QĐ-TTg');
      expect(mockConn.execute).toHaveBeenCalledTimes(2);
    });

    it('should insert a 4-hour EMERGENCY_COVER shift when off-duty and cap end_time before next shift within 4h', async () => {
      const mockConn = {
        query: jest
          .fn()
          .mockResolvedValueOnce([[]]) // no imminent/active shift around NOW()
          .mockResolvedValueOnce([[{ start_time: '2026-12-16 14:00:00' }]]), // next shift starts within 4h
        execute: jest.fn().mockResolvedValue([{ affectedRows: 1 }])
      };

      await surgeDispatchService._syncEmergencyShiftForResponder(
        {
          selected_staff_id: 'EMP-DOC-016',
          department_code: 'DEP-HSTC'
        },
        mockConn
      );

      expect(mockConn.execute).toHaveBeenCalledTimes(1);
      const [sql, params] = mockConn.execute.mock.calls[0];
      expect(sql).toContain('INTERVAL 4 HOUR');
      expect(sql).not.toContain('INTERVAL 8 HOUR');
      expect(sql).toContain('LEAST(DATE_ADD(NOW(), INTERVAL 4 HOUR)');
      expect(params[3]).toBe('2026-12-16 14:00:00');
    });
  });
});
