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

describe('Post-Night Rest Batch Sync & HYBRID_OFFICE_NIGHT Optimizer Suite', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('Batch office scheduling keeps day D before evening night duty, skips D+1 post-night rest, and skips manual exclude_dates', async () => {
    // 2026-10-05 (Mon) .. 2026-10-09 (Fri)
    // Night shift starts 2026-10-06 21:00 -> ends 2026-10-07 07:00
    // exclude_dates: ['2026-10-08']
    // Expected created: Mon 10-05, Tue 10-06 (before evening night!), Fri 10-09 => 3 shifts
    // Expected skipped: Wed 10-07 (POST_NIGHT_REST_OFF), Thu 10-08 (MANUAL_EXCLUDED_DATE)
    pool.query
      .mockResolvedValueOnce([[{ employee_code: 'EMP-DOC-01', department_code: 'DEP-CDHA' }]])
      .mockResolvedValueOnce([[
        {
          id: 'night-1',
          start_time: '2026-10-06 21:00:00',
          end_time: '2026-10-07 07:00:00',
          shift_type: 'NIGHT',
          is_24h_on_call: 0
        }
      ]])
      .mockResolvedValueOnce([[]])
      .mockResolvedValueOnce([{ affectedRows: 3 }]);

    const res = await request(app).post('/api/shifts/batch').send({
      staff_id: 'EMP-DOC-01',
      department_code: 'DEP-CDHA',
      work_type: 'CUSTOM',
      start_date: '2026-10-05',
      end_date: '2026-10-09',
      days_of_week: [1, 2, 3, 4, 5],
      custom_start_time: '07:30',
      custom_end_time: '16:30',
      exclude_dates: ['2026-10-08'],
      enforce_post_night_rest: true
    });

    expect(res.status).toBe(201);
    expect(res.body.data.created_count).toBe(3);
    expect(res.body.data.conflicts_count).toBe(2);
    expect(res.body.data.breakdown).toEqual({
      rest_off_count: 1,
      excluded_date_count: 1,
      leave_count: 0,
      overlap_count: 0
    });
    expect(res.body.data.conflicts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ date: '2026-10-07', reason: 'POST_NIGHT_REST_OFF' }),
        expect.objectContaining({ date: '2026-10-08', reason: 'MANUAL_EXCLUDED_DATE' })
      ])
    );

    const insertArgs = pool.query.mock.calls[3][1][0];
    const createdDates = insertArgs.map((row) => String(row[3]).slice(0, 10));
    expect(createdDates).toEqual(['2026-10-05', '2026-10-06', '2026-10-09']);
  });

  it('HYBRID_OFFICE_NIGHT for Radiology (DEP-CDHA) puts technicians on night/24h duty without doctors while giving both weekday DAY_OFFICE minus exclude_dates and D+1 rest', () => {
    const rawStaff = [
      { employee_code: 'EMP-DOC-01', first_name: 'An', last_name: 'BS', role: 'DOCTOR', verified_license_count: 1 },
      { employee_code: 'EMP-DOC-02', first_name: 'Bình', last_name: 'BS', role: 'DOCTOR', verified_license_count: 1 },
      { employee_code: 'EMP-TEC-01', first_name: 'Cường', last_name: 'KTV', role: 'TECHNICIAN', verified_license_count: 1 },
      { employee_code: 'EMP-TEC-02', first_name: 'Dũng', last_name: 'KTV', role: 'TECHNICIAN', verified_license_count: 1 },
      { employee_code: 'EMP-TEC-03', first_name: 'Em', last_name: 'KTV', role: 'TECHNICIAN', verified_license_count: 1 }
    ];

    // 2026-10-05 (Mon) .. 2026-10-11 (Sun), exclude 2026-10-07 (Wed)
    const dates = [
      '2026-10-05',
      '2026-10-06',
      '2026-10-07',
      '2026-10-08',
      '2026-10-09',
      '2026-10-10',
      '2026-10-11'
    ];

    const res = optimizeClinicalRoster({
      rawStaff,
      dates,
      department_code: 'DEP-CDHA',
      rotation_model: 'HYBRID_OFFICE_NIGHT',
      exclude_dates: ['2026-10-07'],
      hybrid_config: {
        night_slot_mode: 'NIGHT_1630_0730',
        weekend_24h: true,
        min_day_office: 1
      },
      policy_constraints: {
        strict_11h_turnaround: true,
        fairness_mode: 'BALANCED_30D'
      },
      include_benchmark: true
    });

    expect(res.audit.total_violations).toBe(0);
    expect(res.audit.rest_24h_violations).toBe(0);
    expect(res.uncovered_gaps).toHaveLength(0);

    // Night & 24h duty slots should only have TECHNICIAN (MIN_CREW_PRESETS['DEP-CDHA']: DOCTOR 0, NURSE 0, TECH 1)
    const dutyShifts = res.shifts.filter((s) => s.shift_type === 'NIGHT' || s.shift_type === 'ON_CALL');
    expect(dutyShifts).toHaveLength(7);
    expect(dutyShifts.every((s) => s.staff_role === 'TECHNICIAN')).toBe(true);

    // Excluded date 2026-10-07 should get 24h ON_CALL instead of DAY_OFFICE
    const wedOffice = res.shifts.filter((s) => String(s.start_time).startsWith('2026-10-07') && s.shift_type === 'SWING');
    expect(wedOffice).toHaveLength(0);
    const wedDuty = dutyShifts.find((s) => String(s.start_time).startsWith('2026-10-07'));
    expect(wedDuty?.shift_type).toBe('ON_CALL');

    // Every doctor should work DAY_OFFICE on the 4 remaining weekdays (Mon, Tue, Thu, Fri)
    const doc1Office = res.shifts.filter((s) => s.staff_id === 'EMP-DOC-01' && s.shift_type === 'SWING');
    expect(doc1Office).toHaveLength(4);

    // For every weekday night duty assigned to a Technician on day D, verify NO DAY_OFFICE was assigned to them on D+1
    for (const ds of dutyShifts) {
      const startDay = String(ds.start_time).slice(0, 10);
      const endDay = String(ds.end_time).slice(0, 10);
      if (endDay > startDay) {
        const nextDayOffice = res.shifts.filter(
          (s) => s.staff_id === ds.staff_id && s.shift_type === 'SWING' && String(s.start_time).startsWith(endDay)
        );
        expect(nextDayOffice).toHaveLength(0);
      }
    }
  });

  it('HYBRID_OFFICE_NIGHT for Clinical Inpatient (DEP-NOI) spreads night duty evenly across 4 physicians with spacing & D+1 off', () => {
    const rawStaff = [
      { employee_code: 'BS-01', first_name: '1', last_name: 'BS', role: 'DOCTOR', verified_license_count: 1 },
      { employee_code: 'BS-02', first_name: '2', last_name: 'BS', role: 'DOCTOR', verified_license_count: 1 },
      { employee_code: 'BS-03', first_name: '3', last_name: 'BS', role: 'DOCTOR', verified_license_count: 1 },
      { employee_code: 'BS-04', first_name: '4', last_name: 'BS', role: 'DOCTOR', verified_license_count: 1 }
    ];

    // 12 consecutive days starting Monday 2026-10-05
    const dates = Array.from({ length: 12 }, (_, i) => {
      const d = 5 + i;
      return `2026-10-${String(d).padStart(2, '0')}`;
    });

    const res = optimizeClinicalRoster({
      rawStaff,
      dates,
      department_code: 'DEP-NOI',
      rotation_model: 'HYBRID_OFFICE_NIGHT',
      min_crew: { DOCTOR: 1, NURSE: 0, TECHNICIAN: 0 },
      hybrid_config: {
        night_slot_mode: 'NIGHT_1630_0730',
        weekend_24h: true,
        min_day_office: 1
      },
      include_benchmark: false
    });

    expect(res.audit.total_violations).toBe(0);
    expect(res.optimization_metrics.night_spread_max_min).toBeLessThanOrEqual(1);
    const techWorkloads = res.staff_workload;
    expect(techWorkloads.every((w) => w.night_shifts === 3)).toBe(true);
    expect(techWorkloads.every((w) => w.office_shifts >= 4)).toBe(true);
  });

  it('POST /api/shifts schedules a single DAY_OFFICE shift before a succeeding DAY_OFFICE shift when no preceding shift exists (regression for isNewOfficeDaytime scoping)', async () => {
    pool.query
      .mockResolvedValueOnce([[{
        id: 1,
        employee_code: 'EMP-DOC-01',
        first_name: 'An',
        last_name: 'BS',
        department_code: 'DEP-CDHA',
        role: 'DOCTOR',
        verified_license_count: 1,
        active_leave_count: 0,
        active_surge_count: 0
      }]])
      .mockResolvedValueOnce([[
        {
          id: 'future-office-1',
          start_time: '2026-10-06 07:30:00',
          end_time: '2026-10-06 16:30:00',
          shift_type: 'SWING'
        }
      ]]);
    pool.execute.mockResolvedValueOnce([{ affectedRows: 1 }]);

    const res = await request(app).post('/api/shifts').send({
      staff_id: 'EMP-DOC-01',
      department_code: 'DEP-CDHA',
      start_time: '2026-10-05 07:30:00',
      end_time: '2026-10-05 16:30:00',
      shift_type: 'SWING'
    });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
  });
});
