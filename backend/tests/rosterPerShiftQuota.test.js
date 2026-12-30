import {
  optimizeClinicalRoster,
  validateCustomDraftRoster,
  resolveSlotMinCrew,
  normalizeMinCrewByShift
} from '../src/services/rosterOptimizerService.js';

function makeStaff({ doctors = 6, nurses = 8, technicians = 2 } = {}) {
  const list = [];
  for (let i = 1; i <= doctors; i += 1) {
    list.push({
      employee_code: `DOC-${String(i).padStart(2, '0')}`,
      first_name: `BS${i}`,
      last_name: 'Nguyen',
      role: 'DOCTOR',
      verified_license_count: 1,
      license_expiration_date: '2030-12-31'
    });
  }
  for (let i = 1; i <= nurses; i += 1) {
    list.push({
      employee_code: `NUR-${String(i).padStart(2, '0')}`,
      first_name: `DD${i}`,
      last_name: 'Tran',
      role: 'NURSE',
      verified_license_count: 1,
      license_expiration_date: '2030-12-31'
    });
  }
  for (let i = 1; i <= technicians; i += 1) {
    list.push({
      employee_code: `TEC-${String(i).padStart(2, '0')}`,
      first_name: `KTV${i}`,
      last_name: 'Le',
      role: 'TECHNICIAN',
      verified_license_count: 1,
      license_expiration_date: '2030-12-31'
    });
  }
  return list;
}

describe('Per-Shift Staffing Quota (min_crew_by_shift)', () => {
  test('normalizeMinCrewByShift sanitizes negative/invalid counts and resolveSlotMinCrew falls back cleanly', () => {
    const base = { DOCTOR: 1, NURSE: 2, TECHNICIAN: 0 };
    const normalized = normalizeMinCrewByShift(
      {
        MORNING: { DOCTOR: 2, NURSE: 3, TECHNICIAN: -1 },
        NIGHT: { DOCTOR: 1, NURSE: 1 }
      },
      base
    );

    expect(normalized).toEqual({
      MORNING: { DOCTOR: 2, NURSE: 3, TECHNICIAN: 0 },
      NIGHT: { DOCTOR: 1, NURSE: 1, TECHNICIAN: 0 }
    });
    expect(resolveSlotMinCrew('MORNING', base, normalized)).toEqual({
      DOCTOR: 2,
      NURSE: 3,
      TECHNICIAN: 0
    });
    expect(resolveSlotMinCrew('AFTERNOON', base, normalized)).toEqual(base);
    expect(resolveSlotMinCrew('ON_CALL', base, normalized)).toEqual({
      DOCTOR: 1,
      NURSE: 1,
      TECHNICIAN: 0
    });
    expect(resolveSlotMinCrew('MORNING', base, null)).toEqual(base);
  });

  test('3CA_4KIP fills Morning 5 (2 MD + 3 RN), Afternoon 3 (1 MD + 2 RN), Night 2 (1 MD + 1 RN)', () => {
    const rawStaff = makeStaff({ doctors: 6, nurses: 10, technicians: 0 });
    const dates = ['2026-12-01', '2026-12-02', '2026-12-03'];
    const result = optimizeClinicalRoster({
      rawStaff,
      dates,
      resolvedDeptCode: 'DEP-EMERG',
      rotationModel: '3CA_4KIP',
      minCrew: { DOCTOR: 1, NURSE: 1, TECHNICIAN: 0 },
      minCrewByShift: {
        MORNING: { DOCTOR: 2, NURSE: 3, TECHNICIAN: 0 },
        AFTERNOON: { DOCTOR: 1, NURSE: 2, TECHNICIAN: 0 },
        NIGHT: { DOCTOR: 1, NURSE: 1, TECHNICIAN: 0 }
      },
      includeBenchmark: true
    });

    expect(result.optimization_metrics.total_demand_slots).toBe(30); // (5 + 3 + 2) * 3 days
    expect(result.shifts).toHaveLength(30);
    expect(result.uncovered_gaps).toHaveLength(0);
    expect(result.audit.total_violations).toBe(0);
    expect(result.benchmark.strategies.s1_eligible_rr.total_demand_slots).toBe(30);

    for (const day of result.coverage_matrix) {
      const m = day.slots.find((s) => s.shift_type === 'MORNING');
      const a = day.slots.find((s) => s.shift_type === 'AFTERNOON');
      const n = day.slots.find((s) => s.shift_type === 'NIGHT');
      expect(m).toMatchObject({ doctors: 2, nurses: 3, total: 5, total_required: 5, status: 'OK' });
      expect(a).toMatchObject({ doctors: 1, nurses: 2, total: 3, total_required: 3, status: 'OK' });
      expect(n).toMatchObject({ doctors: 1, nurses: 1, total: 2, total_required: 2, status: 'OK' });
    }
  });

  test('2CA_3KIP applies distinct Day 10h and Night 14h quotas', () => {
    const rawStaff = makeStaff({ doctors: 5, nurses: 6, technicians: 0 });
    const dates = ['2026-12-01', '2026-12-02'];
    const result = optimizeClinicalRoster({
      rawStaff,
      dates,
      resolvedDeptCode: 'DEP-ICU',
      rotationModel: '2CA_3KIP',
      minCrew: { DOCTOR: 1, NURSE: 1, TECHNICIAN: 0 },
      minCrewByShift: {
        MORNING: { DOCTOR: 2, NURSE: 2, TECHNICIAN: 0 },
        NIGHT: { DOCTOR: 1, NURSE: 1, TECHNICIAN: 0 }
      }
    });

    expect(result.optimization_metrics.total_demand_slots).toBe(12); // (4 + 2) * 2 days
    expect(result.shifts).toHaveLength(12);
    for (const day of result.coverage_matrix) {
      expect(day.slots.find((s) => s.shift_type === 'MORNING')).toMatchObject({ total: 4, total_required: 4, status: 'OK' });
      expect(day.slots.find((s) => s.shift_type === 'NIGHT')).toMatchObject({ total: 2, total_required: 2, status: 'OK' });
    }
  });

  test('reports UNDERSTAFFED only for short shift and skips zero-quota shift cleanly', () => {
    const rawStaff = makeStaff({ doctors: 2, nurses: 2, technicians: 0 });
    const dates = ['2026-12-01'];
    const result = optimizeClinicalRoster({
      rawStaff,
      dates,
      resolvedDeptCode: 'DEP-EMERG',
      rotationModel: '3CA_4KIP',
      minCrew: { DOCTOR: 1, NURSE: 1, TECHNICIAN: 0 },
      minCrewByShift: {
        MORNING: { DOCTOR: 3, NURSE: 1, TECHNICIAN: 0 }, // exceeds 2 available doctors
        AFTERNOON: { DOCTOR: 0, NURSE: 0, TECHNICIAN: 0 }, // zero quota -> skip
        NIGHT: { DOCTOR: 1, NURSE: 1, TECHNICIAN: 0 }
      },
      includeBenchmark: false
    });

    const day = result.coverage_matrix[0];
    const m = day.slots.find((s) => s.shift_type === 'MORNING');
    const a = day.slots.find((s) => s.shift_type === 'AFTERNOON');
    const n = day.slots.find((s) => s.shift_type === 'NIGHT');

    expect(m.status).toBe('UNDERSTAFFED');
    expect(m.required_doctors).toBe(3);
    expect(a).toMatchObject({ total: 0, total_required: 0, status: 'OK' });
    expect(n).toMatchObject({ total_required: 2 });
    expect(result.uncovered_gaps.length).toBeGreaterThanOrEqual(1);
  });

  test('preserves legacy flat minCrew behavior when minCrewByShift is omitted', () => {
    const rawStaff = makeStaff({ doctors: 4, nurses: 4, technicians: 0 });
    const dates = ['2026-12-01', '2026-12-02'];
    const result = optimizeClinicalRoster({
      rawStaff,
      dates,
      resolvedDeptCode: 'DEP-EMERG',
      rotationModel: '3CA_4KIP',
      minCrew: { DOCTOR: 1, NURSE: 1, TECHNICIAN: 0 },
      includeBenchmark: false
    });

    expect(result.optimization_metrics.total_demand_slots).toBe(12); // (2 + 2 + 2) * 2 days
    expect(result.min_crew_by_shift).toBeNull();
  });

  test('validateCustomDraftRoster checks coverage against per-shift quotas', () => {
    const rawStaff = makeStaff({ doctors: 3, nurses: 4, technicians: 0 });
    const validated = validateCustomDraftRoster({
      custom_shifts: [
        {
          staff_id: 'DOC-01',
          staff_role: 'DOCTOR',
          start_time: '2026-12-01 07:00:00',
          end_time: '2026-12-01 14:00:00',
          shift_type: 'MORNING'
        },
        {
          staff_id: 'DOC-02',
          staff_role: 'DOCTOR',
          start_time: '2026-12-01 21:00:00',
          end_time: '2026-12-02 07:00:00',
          shift_type: 'NIGHT'
        }
      ],
      rawStaff,
      dates: ['2026-12-01'],
      templates: [
        { key: 'CA1', shift_type: 'MORNING', start: '07:00:00', end: '14:00:00', overnight: false, hours: 7 },
        { key: 'CA3', shift_type: 'NIGHT', start: '21:00:00', end: '07:00:00', overnight: true, hours: 10 }
      ],
      resolvedDeptCode: 'DEP-EMERG',
      rotationModel: '2CA_3KIP',
      minCrewConfig: { DOCTOR: 1, NURSE: 0, TECHNICIAN: 0 },
      minCrewByShift: {
        MORNING: { DOCTOR: 2, NURSE: 0, TECHNICIAN: 0 },
        NIGHT: { DOCTOR: 1, NURSE: 0, TECHNICIAN: 0 }
      }
    });

    const m = validated.coverage_matrix[0].slots.find((s) => s.shift_type === 'MORNING');
    const n = validated.coverage_matrix[0].slots.find((s) => s.shift_type === 'NIGHT');
    expect(m).toMatchObject({ doctors: 1, required_doctors: 2, status: 'UNDERSTAFFED' });
    expect(n).toMatchObject({ doctors: 1, required_doctors: 1, status: 'OK' });
  });
});
