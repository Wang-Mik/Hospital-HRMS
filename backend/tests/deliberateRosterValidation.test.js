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

const JWT_SECRET = process.env.JWT_SECRET || 'clinical_dev_secret_key_hrm_2026';

describe('Deliberate Draft Validation, CSV Re-Import Audit & Scoped Auto-Rotate RBAC', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('POST /api/shifts/validate-draft detects Gate C1/C3/C2 violations and stale snapshot without mutating DB', async () => {
    const token = jwt.sign(
      { id: 2, employee_code: 'EMP-HEAD-001', role: 'DEPARTMENT_HEAD', department_code: 'DEP-EMERG' },
      JWT_SECRET,
      { expiresIn: '1h' }
    );

    pool.query
      .mockResolvedValueOnce([[
        {
          id: 1,
          employee_code: 'EMP-DOC-01',
          first_name: 'An',
          last_name: 'BS',
          role: 'DOCTOR',
          verified_license_count: 1,
          license_expiration_date: '2028-12-31',
          active_surge_count: 0
        },
        {
          id: 2,
          employee_code: 'EMP-DOC-BAD',
          first_name: 'Lỗi',
          last_name: 'BS',
          role: 'DOCTOR',
          verified_license_count: 0,
          license_expiration_date: '2020-01-01',
          active_surge_count: 0
        }
      ]])
      .mockResolvedValueOnce([[]]) // leaves
      .mockResolvedValueOnce([[
        {
          id: 'existing-night-1',
          staff_id: 'EMP-DOC-01',
          start_time: '2026-12-07 21:00:00',
          end_time: '2026-12-08 07:00:00',
          shift_type: 'NIGHT',
          status: 'SCHEDULED'
        }
      ]]);

    const res = await request(app)
      .post('/api/shifts/validate-draft')
      .set('Authorization', `Bearer ${token}`)
      .send({
        department_code: 'DEP-EMERG',
        start_date: '2026-12-08',
        end_date: '2026-12-09',
        rotation_model: '3CA_4KIP',
        expected_shift_count_snapshot: 'v1:sh=0:lv=0:st=2:last=',
        custom_shifts: [
          {
            id: 'csv-row-1',
            staff_id: 'EMP-DOC-01',
            start_time: '2026-12-08 14:00:00',
            end_time: '2026-12-08 21:00:00',
            shift_type: 'AFTERNOON',
            team_code: 'TEAM_A'
          },
          {
            id: 'csv-row-2',
            staff_id: 'EMP-DOC-BAD',
            start_time: '2026-12-09 07:00:00',
            end_time: '2026-12-09 14:00:00',
            shift_type: 'MORNING',
            team_code: 'TEAM_B'
          }
        ]
      });

    expect(res.status).toBe(200);
    expect(res.body.data.is_valid).toBe(false);
    expect(res.body.data.is_stale_against_db).toBe(true);
    expect(res.body.data.audit.rest_24h_violations).toBe(1);
    expect(res.body.data.audit.cchn_violations).toBe(1);
    expect(pool.execute).not.toHaveBeenCalled();
  });

  it('POST /api/shifts/auto-rotate rejects cross-dept request by DEPARTMENT_HEAD (403) and rejects STALE_PREVIEW (409)', async () => {
    const deptHeadToken = jwt.sign(
      { id: 2, employee_code: 'EMP-HEAD-001', role: 'DEPARTMENT_HEAD', department_code: 'DEP-KHB' },
      JWT_SECRET,
      { expiresIn: '1h' }
    );

    const forbiddenRes = await request(app)
      .post('/api/shifts/auto-rotate')
      .set('Authorization', `Bearer ${deptHeadToken}`)
      .send({
        department_code: 'DEP-HSTC',
        start_date: '2026-12-08',
        end_date: '2026-12-10',
        preview_only: true
      });

    expect(forbiddenRes.status).toBe(403);

    // Same-dept head preview allowed, stale snapshot commit returns 409 STALE_PREVIEW
    pool.query
      .mockResolvedValueOnce([[
        { employee_code: 'EMP-DOC-01', role: 'DOCTOR', verified_license_count: 1, active_surge_count: 0 }
      ]])
      .mockResolvedValueOnce([[]])
      .mockResolvedValueOnce([[
        {
          id: 'new-shift-99',
          staff_id: 'EMP-DOC-01',
          start_time: '2026-12-08 07:00:00',
          end_time: '2026-12-08 14:00:00',
          shift_type: 'MORNING',
          status: 'SCHEDULED'
        }
      ]]);

    const staleRes = await request(app)
      .post('/api/shifts/auto-rotate')
      .set('Authorization', `Bearer ${deptHeadToken}`)
      .send({
        department_code: 'DEP-KHB',
        start_date: '2026-12-08',
        end_date: '2026-12-10',
        expected_shift_count_snapshot: 'outdated-snapshot-token',
        custom_shifts: [
          {
            staff_id: 'EMP-DOC-01',
            start_time: '2026-12-09 07:00:00',
            end_time: '2026-12-09 14:00:00',
            shift_type: 'MORNING'
          }
        ]
      });

    expect(staleRes.status).toBe(409);
    expect(staleRes.body.code).toBe('STALE_PREVIEW');
  });
});
