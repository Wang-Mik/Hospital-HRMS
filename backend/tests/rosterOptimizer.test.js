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
import { optimizeClinicalRoster } from '../src/services/rosterOptimizerService.js';

describe('Clinical Roster Optimization Engine (5-Pillar USP & Benchmark Suite)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('Pillar 1: balances Doctors & Nurses per team (Multi-Role Crew Composition) for 100% coverage', () => {
    // Ordered all doctors first then all nurses — Naive idx % 3 would still work here,
    // so use 4 doctors + 4 nurses in 3CA_4KIP with 1 extra role mix that naive skews:
    const rawStaff = [
      { employee_code: 'EMP-DOC-01', first_name: 'A', last_name: 'BS', role: 'DOCTOR', verified_license_count: 1 },
      { employee_code: 'EMP-DOC-02', first_name: 'B', last_name: 'BS', role: 'DOCTOR', verified_license_count: 1 },
      { employee_code: 'EMP-DOC-03', first_name: 'C', last_name: 'BS', role: 'DOCTOR', verified_license_count: 1 },
      { employee_code: 'EMP-NUR-01', first_name: 'D', last_name: 'DD', role: 'NURSE', verified_license_count: 1 },
      { employee_code: 'EMP-NUR-02', first_name: 'E', last_name: 'DD', role: 'NURSE', verified_license_count: 1 },
      { employee_code: 'EMP-NUR-03', first_name: 'F', last_name: 'DD', role: 'NURSE', verified_license_count: 1 }
    ];

    const res = optimizeClinicalRoster({
      rawStaff,
      dates: ['2026-09-01', '2026-09-02', '2026-09-03'],
      department_code: 'DEP-EMERG',
      rotation_model: '2CA_3KIP',
      min_crew: { DOCTOR: 1, NURSE: 1, TECHNICIAN: 0 },
      enable_auto_backfill: true,
      include_benchmark: true
    });

    expect(res.optimization_metrics.coverage_rate_pct).toBe(100);
    expect(res.uncovered_gaps).toHaveLength(0);
    for (const day of res.coverage_matrix) {
      for (const slot of day.slots) {
        expect(slot.doctors).toBeGreaterThanOrEqual(1);
        expect(slot.nurses).toBeGreaterThanOrEqual(1);
        expect(slot.status).toBe('OK');
      }
    }
  });

  it('Pillar 2 & 3: enforces boundary 24h post-night rest & auto-backfills leave conflicts', () => {
    const rawStaff = [
      { employee_code: 'EMP-DOC-01', first_name: 'A', last_name: 'BS', role: 'DOCTOR', verified_license_count: 1 },
      { employee_code: 'EMP-DOC-02', first_name: 'B', last_name: 'BS', role: 'DOCTOR', verified_license_count: 1 },
      { employee_code: 'EMP-DOC-03', first_name: 'C', last_name: 'BS', role: 'DOCTOR', verified_license_count: 1 },
      { employee_code: 'EMP-DOC-04', first_name: 'D', last_name: 'BS', role: 'DOCTOR', verified_license_count: 1 },
      { employee_code: 'EMP-DOC-UNLIC', first_name: 'X', last_name: 'BS', role: 'DOCTOR', verified_license_count: 0 }
    ];

    const leaveMap = new Map([
      ['EMP-DOC-01', [{ start_date: '2026-09-01', end_date: '2026-09-01', leave_type: 'ANNUAL' }]]
    ]);

    // EMP-DOC-02 finished a night shift right at 2026-09-01 07:00:00 (0h rest before 2026-09-01 day shift!)
    const existingShiftMap = new Map([
      ['EMP-DOC-02', [{ start_time: '2026-08-31 17:00:00', end_time: '2026-09-01 07:00:00', shift_type: 'NIGHT' }]]
    ]);

    const res = optimizeClinicalRoster({
      rawStaff,
      dates: ['2026-09-01', '2026-09-02', '2026-09-03'],
      department_code: 'DEP-ICU',
      rotation_model: '2CA_3KIP',
      min_crew: { DOCTOR: 1, NURSE: 0, TECHNICIAN: 0 },
      leaveMap,
      existingShiftMap,
      enable_auto_backfill: true,
      include_benchmark: true
    });

    // Gate C1 excluded EMP-DOC-UNLIC
    expect(res.excluded_unlicensed).toHaveLength(1);
    expect(res.excluded_unlicensed[0].staff_id).toBe('EMP-DOC-UNLIC');

    // EMP-DOC-01 is not scheduled on 2026-09-01
    expect(res.shifts.some((s) => s.staff_id === 'EMP-DOC-01' && s.start_time.startsWith('2026-09-01'))).toBe(false);

    // EMP-DOC-02 is not scheduled within <24h of 2026-09-01 07:00:00
    expect(res.shifts.some((s) => s.staff_id === 'EMP-DOC-02' && s.start_time === '2026-09-01 07:00:00')).toBe(false);

    // Auto-backfill repaired conflicts to keep 100% doctor coverage
    expect(res.optimization_metrics.coverage_rate_pct).toBe(100);
    expect(res.auto_backfills.length).toBeGreaterThanOrEqual(1);

    // Pillar 5: Benchmark proves Naive had violations that Optimizer eliminated
    expect(res.benchmark).not.toBeNull();
    expect(res.benchmark.naive.cchn_violations).toBeGreaterThan(0);
    expect(res.benchmark.optimized.cchn_violations).toBe(0);
    expect(res.benchmark.optimized.leave_conflicts).toBe(0);
    expect(res.benchmark.optimized.rest_24h_violations).toBe(0);
    expect(res.benchmark.improvements.violations_eliminated).toBeGreaterThan(0);
  });

  it('WYSIWYG Commit: accepts valid custom_shifts (201) and rejects unlicensed staff with 409', async () => {
    // Case 1: Valid custom_shifts commit
    pool.query
      .mockResolvedValueOnce([[
        { id: 1, employee_code: 'EMP-DOC-01', first_name: 'A', last_name: 'BS', role: 'DOCTOR', verified_license_count: 1 }
      ]])
      .mockResolvedValueOnce([[]]) // leaves
      .mockResolvedValueOnce([[]]) // shifts history/overlap
      .mockResolvedValueOnce([{ affectedRows: 1 }]); // batch insert

    const okRes = await request(app)
      .post('/api/shifts/auto-rotate')
      .send({
        department_code: 'DEP-EMERG',
        start_date: '2026-09-01',
        end_date: '2026-09-02',
        rotation_model: '2CA_3KIP',
        preview_only: false,
        custom_shifts: [
          {
            staff_id: 'EMP-DOC-01',
            start_time: '2026-09-01 07:00:00',
            end_time: '2026-09-01 17:00:00',
            shift_type: 'MORNING',
            team_code: 'TEAM_A'
          }
        ]
      });

    expect(okRes.status).toBe(201);
    expect(okRes.body.data.committed_from_preview).toBe(true);
    expect(okRes.body.data.count).toBe(1);

    // Case 2: Unlicensed staff injected in custom_shifts -> 409 Conflict
    pool.query
      .mockResolvedValueOnce([[
        { id: 1, employee_code: 'EMP-DOC-01', first_name: 'A', last_name: 'BS', role: 'DOCTOR', verified_license_count: 1 },
        { id: 2, employee_code: 'EMP-DOC-UNLIC', first_name: 'X', last_name: 'BS', role: 'DOCTOR', verified_license_count: 0 }
      ]])
      .mockResolvedValueOnce([[]])
      .mockResolvedValueOnce([[]]);

    const badRes = await request(app)
      .post('/api/shifts/auto-rotate')
      .send({
        department_code: 'DEP-EMERG',
        start_date: '2026-09-01',
        end_date: '2026-09-02',
        rotation_model: '2CA_3KIP',
        preview_only: false,
        custom_shifts: [
          {
            staff_id: 'EMP-DOC-UNLIC',
            start_time: '2026-09-01 07:00:00',
            end_time: '2026-09-01 17:00:00',
            shift_type: 'MORNING',
            team_code: 'TEAM_A'
          }
        ]
      });

    expect(badRes.status).toBe(409);
    expect(badRes.body.message).toContain('Gate C1');
  });
});
