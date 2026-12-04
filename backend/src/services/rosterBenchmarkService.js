import { performance } from 'perf_hooks';
import { optimizeClinicalRoster } from './rosterOptimizerService.js';

function makeDateRange(startDate, daysCount) {
  const [y, m, d] = startDate.split('-').map(Number);
  const res = [];
  for (let i = 0; i < daysCount; i += 1) {
    const dt = new Date(y, m - 1, d + i);
    const ry = dt.getFullYear();
    const rm = String(dt.getMonth() + 1).padStart(2, '0');
    const rd = String(dt.getDate()).padStart(2, '0');
    res.push(`${ry}-${rm}-${rd}`);
  }
  return res;
}

/**
 * Three standardized clinical rostering scenarios requested by the Advisor:
 * 1) Scenario A (SCENARIO_SUFFICIENT): Sufficient staffing across all roles (14 days, 6 DOC, 10 NUR)
 * 2) Scenario B (SCENARIO_SHORTAGE): Acute single-specialty shortage (4 DOC, 6 NUR, 2 DOC expiring/on leave, min_doctors=2 on night or tight 3-shift demand)
 * 3) Scenario C (SCENARIO_CONTENTION): Multi-shift competing contention (3 overlapping leave/existing boundary shifts + strict 11h turnaround + max 3 nights cap)
 */
export function buildAdvisorScenarioFixtures() {
  const dates = makeDateRange('2026-12-07', 14);

  const mkEmp = (code, firstName, role, specialty, idx, extra = {}) => ({
    id: idx + 1,
    employee_code: code,
    first_name: firstName,
    last_name: role === 'DOCTOR' ? 'BS' : 'ĐD',
    role,
    specialty,
    verified_license_count: 1,
    license_expiration_date: '2028-12-31',
    ...extra
  });

  // Scenario 1: Sufficient Roster
  const staffSufficient = [
    ...Array.from({ length: 6 }, (_, i) => mkEmp(`EMP-DOC-S${i + 1}`, `Bác sĩ ${i + 1}`, 'DOCTOR', 'Cấp Cứu', i)),
    ...Array.from({ length: 10 }, (_, i) => mkEmp(`EMP-NUR-S${i + 1}`, `Điều dưỡng ${i + 1}`, 'NURSE', 'Hồi Sức', 10 + i))
  ];
  const historySufficient = new Map([
    ['EMP-DOC-S1', { night_shifts_30d: 6, weekend_shifts_30d: 2, total_hours_30d: 168 }],
    ['EMP-DOC-S2', { night_shifts_30d: 1, weekend_shifts_30d: 0, total_hours_30d: 128 }],
    ['EMP-NUR-S1', { night_shifts_30d: 7, weekend_shifts_30d: 2, total_hours_30d: 176 }],
    ['EMP-NUR-S2', { night_shifts_30d: 2, weekend_shifts_30d: 1, total_hours_30d: 136 }]
  ]);

  // Scenario 2: Single-Specialty Shortage (DOC shortage: 1 unlicensed CCHN, 1 5-day leave -> leaves tight DOC pool)
  const staffShortage = [
    mkEmp('EMP-DOC-SH1', 'An', 'DOCTOR', 'Ngoại Chấn Thương', 1),
    mkEmp('EMP-DOC-SH2', 'Bình', 'DOCTOR', 'Ngoại Chấn Thương', 2),
    mkEmp('EMP-DOC-SH3', 'Cường', 'DOCTOR', 'Ngoại Chấn Thương', 3),
    mkEmp('EMP-DOC-SH4', 'Dũng (Hết CCHN)', 'DOCTOR', 'Ngoại Chấn Thương', 4, { verified_license_count: 0 }),
    ...Array.from({ length: 8 }, (_, i) => mkEmp(`EMP-NUR-SH${i + 1}`, `ĐD ${i + 1}`, 'NURSE', 'Ngoại', 10 + i))
  ];
  const leaveShortage = new Map([
    ['EMP-DOC-SH1', [{ start_date: '2026-12-09', end_date: '2026-12-12', day_part: 'FULL', leave_type: 'ANNUAL' }]],
    ['EMP-NUR-SH1', [{ start_date: '2026-12-10', end_date: '2026-12-10', day_part: 'FIRST_HALF', leave_type: 'ANNUAL' }]]
  ]);

  // Scenario 3: High Multi-Shift Contention (shared clinical group with pre-existing boundary shifts, active Surge lock, strict 11h turnaround, and policy max_night_shifts=3)
  const staffContention = [
    ...Array.from({ length: 4 }, (_, i) => mkEmp(`EMP-DOC-C${i + 1}`, `BS C${i + 1}`, 'DOCTOR', 'ICU', i)),
    ...Array.from({ length: 6 }, (_, i) => mkEmp(`EMP-NUR-C${i + 1}`, `ĐD C${i + 1}`, 'NURSE', 'ICU', 10 + i))
  ];
  const existingContention = new Map([
    ['EMP-DOC-C1', [{ id: 'pre-night-c1', start_time: '2026-12-06 21:00:00', end_time: '2026-12-07 07:00:00', shift_type: 'NIGHT' }]],
    ['EMP-DOC-C2', [{ id: 'mid-day-c2', start_time: '2026-12-10 14:00:00', end_time: '2026-12-10 21:00:00', shift_type: 'AFTERNOON' }]],
    ['EMP-NUR-C1', [{ id: 'pre-night-n1', start_time: '2026-12-06 21:00:00', end_time: '2026-12-07 07:00:00', shift_type: 'NIGHT' }]]
  ]);
  const leaveContention = new Map([
    ['EMP-DOC-C3', [{ start_date: '2026-12-11', end_date: '2026-12-12', day_part: 'FULL', leave_type: 'SICK' }]],
    ['EMP-NUR-C2', [{ start_date: '2026-12-08', end_date: '2026-12-08', day_part: 'SECOND_HALF', leave_type: 'ANNUAL' }]]
  ]);
  const surgeLockContention = new Set(['EMP-NUR-C3']);

  return [
    {
      scenario_id: 'SCENARIO_SUFFICIENT',
      title: 'Kịch bản 1: Đủ Nhân Sự Cân Đối (6 Bác sĩ, 10 Điều dưỡng / 14 ngày)',
      description: 'Kiểm chứng phân bổ đồng đều ca đêm kết hợp lịch sử 30 ngày giữa S0..S3 khi đủ biên chế.',
      params: {
        rawStaff: staffSufficient,
        dates,
        rotationModel: '3CA_4KIP',
        resolvedDeptCode: 'DEP-EMERG',
        historyStatsMap: historySufficient,
        minCrew: { DOCTOR: 1, NURSE: 2, TECHNICIAN: 0 },
        policyConstraints: { fairness_mode: 'BALANCED_30D', strict_11h_turnaround: true }
      }
    },
    {
      scenario_id: 'SCENARIO_SHORTAGE',
      title: 'Kịch bản 2: Thiếu Hụt 1 Chuyên Môn (3/4 Bác sĩ khả dụng + Nghỉ phép 4 ngày)',
      description: 'Đo độ phủ tối đa khả dĩ, cơ chế hoán chuyển 1-hop Ejection Repair và cảnh báo thiếu biên không vượt trần.',
      params: {
        rawStaff: staffShortage,
        dates,
        rotationModel: '3CA_4KIP',
        resolvedDeptCode: 'DEP-SURG',
        leaveMap: leaveShortage,
        minCrew: { DOCTOR: 1, NURSE: 2, TECHNICIAN: 0 },
        policyConstraints: { fairness_mode: 'BALANCED_30D', strict_11h_turnaround: true }
      }
    },
    {
      scenario_id: 'SCENARIO_CONTENTION',
      title: 'Kịch bản 3: Nhiều Ca Cạnh Tranh & Ràng Buộc Chồng Chéo (Quay vòng 11h + Khóa Surge + Trần 3 Đêm)',
      description: 'So sánh khi tồn tại ca đêm biên giới trước kỳ, nghỉ nửa buổi, 1 điều dưỡng bị khóa Surge liên khoa và giới hạn tối đa 3 ca đêm/người.',
      params: {
        rawStaff: staffContention,
        dates,
        rotationModel: '3CA_4KIP',
        resolvedDeptCode: 'DEP-ICU',
        leaveMap: leaveContention,
        existingShiftMap: existingContention,
        busySurgeSet: surgeLockContention,
        minCrew: { DOCTOR: 1, NURSE: 1, TECHNICIAN: 0 },
        policyConstraints: {
          fairness_mode: 'MINIMIZE_NIGHT_SPREAD',
          strict_11h_turnaround: true,
          max_night_shifts_per_staff: 3
        }
      }
    }
  ];
}

export function runThreeScenarioBenchmarkSuite() {
  const fixtures = buildAdvisorScenarioFixtures();
  const scenarios = fixtures.map((fx) => {
    const t0 = performance.now();
    const res = optimizeClinicalRoster({
      ...fx.params,
      enableAutoBackfill: true,
      includeBenchmark: true
    });
    const runtimeMs = Number((performance.now() - t0).toFixed(2));

    return {
      scenario_id: fx.scenario_id,
      title: fx.title,
      description: fx.description,
      runtime_ms: runtimeMs,
      staff_summary: {
        total_staff: fx.params.rawStaff.length,
        eligible_staff: res.eligible_staff.length,
        excluded_unlicensed: res.excluded_unlicensed.length
      },
      optimization_metrics: res.optimization_metrics,
      audit: res.audit,
      strategies: res.benchmark?.strategies || null
    };
  });

  return {
    generated_at: new Date().toISOString(),
    solver_name: 'Dynamic MRV + LCV + Ejection Repair + Bounded 2-Opt Swap',
    scenarios
  };
}
