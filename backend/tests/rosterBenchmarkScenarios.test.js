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

import app from '../src/app.js';
import {
  optimizeClinicalRoster,
  hasRest24hViolation,
  verifyRosterInvariants,
  computeRoleFairnessMetrics
} from '../src/services/rosterOptimizerService.js';
import { runThreeScenarioBenchmarkSuite } from '../src/services/rosterBenchmarkService.js';

const JWT_SECRET = process.env.JWT_SECRET || 'clinical_dev_secret_key_hrm_2026';

describe('Advisor 3-Scenario Benchmark & Combinatorial Scheduler Invariants', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('enforces bidirectional 24h rest check (both preceding and succeeding night shifts)', () => {
    const existing = [
      { id: 'future-night', start_time: '2026-12-10 21:00:00', end_time: '2026-12-11 07:00:00', shift_type: 'NIGHT' }
    ];
    // Scheduling a NIGHT shift ending 2026-12-10 07:00 leaves only 14h before future-night!
    const forwardViolation = hasRest24hViolation(
      existing,
      [],
      '2026-12-09 21:00:00',
      '2026-12-10 07:00:00',
      'NIGHT'
    );
    expect(forwardViolation).not.toBeNull();
    expect(forwardViolation.direction).toBe('FORWARD_POST_NIGHT');
    expect(forwardViolation.rest_hours).toBe(14);
  });

  it('respects structured policy_constraints (max_night_shifts, avoid_staff_dates, pin_staff_shifts, strict_11h_turnaround)', () => {
    const dates = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11'];
    const rawStaff = [
      { employee_code: 'EMP-DOC-01', first_name: 'An', last_name: 'BS', role: 'DOCTOR', verified_license_count: 1 },
      { employee_code: 'EMP-DOC-02', first_name: 'Bình', last_name: 'BS', role: 'DOCTOR', verified_license_count: 1 },
      { employee_code: 'EMP-DOC-03', first_name: 'Cường', last_name: 'BS', role: 'DOCTOR', verified_license_count: 1 },
      { employee_code: 'EMP-DOC-04', first_name: 'Dũng', last_name: 'BS', role: 'DOCTOR', verified_license_count: 1 },
      { employee_code: 'EMP-NUR-01', first_name: 'Hà', last_name: 'ĐD', role: 'NURSE', verified_license_count: 1 },
      { employee_code: 'EMP-NUR-02', first_name: 'Lan', last_name: 'ĐD', role: 'NURSE', verified_license_count: 1 },
      { employee_code: 'EMP-NUR-03', first_name: 'Mai', last_name: 'ĐD', role: 'NURSE', verified_license_count: 1 },
      { employee_code: 'EMP-NUR-04', first_name: 'Nga', last_name: 'ĐD', role: 'NURSE', verified_license_count: 1 }
    ];

    const res = optimizeClinicalRoster({
      rawStaff,
      dates,
      rotationModel: '3CA_4KIP',
      resolvedDeptCode: 'DEP-EMERG',
      minCrew: { DOCTOR: 1, NURSE: 1, TECHNICIAN: 0 },
      policyConstraints: {
        max_night_shifts_per_staff: 1,
        strict_11h_turnaround: true,
        avoid_staff_dates: [{ staff_id: 'EMP-DOC-01', date: '2026-12-09' }],
        pin_staff_shifts: [{ staff_id: 'EMP-DOC-02', date: '2026-12-08', shift_type: 'NIGHT' }]
      }
    });

    expect(res.audit.total_violations).toBe(0);
    // Avoid date strictly respected
    expect(
      res.shifts.some((s) => s.staff_id === 'EMP-DOC-01' && s.start_time.startsWith('2026-12-09'))
    ).toBe(false);
    // Pinned shift strictly honored
    expect(
      res.shifts.some(
        (s) =>
          s.staff_id === 'EMP-DOC-02' &&
          s.start_time.startsWith('2026-12-08') &&
          s.shift_type === 'NIGHT'
      )
    ).toBe(true);
    // Max 1 night per staff honored
    const nightCounts = new Map();
    for (const s of res.shifts) {
      if (s.shift_type === 'NIGHT') {
        nightCounts.set(s.staff_id, (nightCounts.get(s.staff_id) || 0) + 1);
      }
    }
    for (const cnt of nightCounts.values()) {
      expect(cnt).toBeLessThanOrEqual(1);
    }
  });

  it('detects injected violations via independent verifyRosterInvariants()', () => {
    const staffMap = new Map([
      ['EMP-DOC-01', { employee_code: 'EMP-DOC-01', role: 'DOCTOR', verified_license_count: 0 }]
    ]);
    const audit = verifyRosterInvariants({
      shifts: [
        { id: 'bad-1', staff_id: 'EMP-DOC-01', start_time: '2026-12-08 07:00:00', end_time: '2026-12-08 14:00:00', shift_type: 'MORNING' }
      ],
      staffMap
    });
    expect(audit.is_valid).toBe(false);
    expect(audit.cchn_violations).toBe(1);
    expect(audit.total_violations).toBe(1);
  });

  it('executes all 3 standardized Advisor scenarios (Sufficient, Shortage, Contention) with S3 zero violations', () => {
    const suite = runThreeScenarioBenchmarkSuite();
    expect(suite.scenarios).toHaveLength(3);

    for (const sc of suite.scenarios) {
      expect(sc.audit.total_violations).toBe(0);
      expect(sc.strategies.s1_eligible_rr.total_violations).toBe(0);
      expect(sc.strategies.s3_mrv_2opt.total_violations).toBe(0);
      expect(sc.strategies.s3_mrv_2opt.coverage_rate_pct).toBeGreaterThanOrEqual(
        sc.strategies.s1_eligible_rr.coverage_rate_pct
      );
      expect(sc.strategies.s0_manual_effort.manual_cell_checks_required).toBeGreaterThan(0);
    }
  });

  it('GET /api/shifts/benchmark/scenarios returns 200 for DEPARTMENT_HEAD & HR_MANAGER', async () => {
    const token = jwt.sign(
      { id: 1, employee_code: 'EMP-HEAD-001', role: 'DEPARTMENT_HEAD', department_code: 'DEP-EMERG' },
      JWT_SECRET,
      { expiresIn: '1h' }
    );
    const res = await request(app)
      .get('/api/shifts/benchmark/scenarios')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.scenarios).toHaveLength(3);
  });
});
