/**
 * Clinical Surge Intelligence Engine (USP Module)
 * Provides:
 * - 4 Standardized Clinical Surge Playbooks (QĐ 1895/QĐ-BYT & QĐ 73/2011/QĐ-TTg)
 * - Lexicographic Tiered Dispatch Engine (5 Hard Gates -> 4 Objective Tiers T1-T4 -> Objective Tie-Breakers)
 *   Zero arbitrary 100-point weights, zero subjective "reliability" labels.
 * - Breakthrough A: Donor-Department Domino Impact Guard (prevents draining other departments)
 * - Breakthrough B: Multi-Role Rapid Response Team Builder (Skill-Mix + Donor Diversification)
 * - QĐ 73/2011/QĐ-TTg Emergency Allowance Estimator
 * - Quantitative Benchmark: Manual Phone-Tree (Naive) vs Clinical Dispatch Engine (physical metrics)
 */

export const OT_CEILING_HOURS = 200;

export const SURGE_PLAYBOOKS = [
  {
    id: 'SURGE_OVERLOAD',
    name: 'Quá tải cấp cứu đột xuất - Mức 1',
    alert_level: 'LEVEL_1_SURGE',
    scope: 'INTERNAL_DEPT',
    sla_minutes: 15,
    team_spec: { DOCTOR: 1, NURSE: 1, TECHNICIAN: 0 },
    default_reason: 'Quá tải bệnh nhân cấp cứu đột xuất tại khoa, cần tăng cường kíp trực tức thì.'
  },
  {
    id: 'FILL_GAP_ABSENCE',
    name: 'Bù đắp vắng ca đột xuất',
    alert_level: 'LEVEL_1_SURGE',
    scope: 'INTERNAL_DEPT',
    sla_minutes: 20,
    team_spec: { DOCTOR: 1, NURSE: 0, TECHNICIAN: 0 },
    default_reason: 'Bù đắp vị trí trực thiếu hụt đột xuất do cán bộ nghỉ ốm / sự cố cá nhân phút chót.'
  },
  {
    id: 'MASS_CASUALTY',
    name: 'Tai nạn hàng loạt - Đa chấn thương - Mức 2',
    alert_level: 'LEVEL_2_DISASTER',
    scope: 'CROSS_DEPARTMENT',
    sla_minutes: 15,
    team_spec: { DOCTOR: 2, NURSE: 2, TECHNICIAN: 1 },
    default_reason: 'Kích hoạt chi viện liên khoa Mức 2 ứng phó tai nạn hàng loạt / đa chấn thương.'
  },
  {
    id: 'CODE_RED_INTERNAL',
    name: 'Báo động Đỏ nội viện',
    alert_level: 'CODE_RED',
    scope: 'HOSPITAL_WIDE',
    sla_minutes: 10,
    team_spec: { DOCTOR: 2, NURSE: 2, TECHNICIAN: 0 },
    default_reason: 'BÁO ĐỘNG ĐỎ NỘI VIỆN: Huy động khẩn cấp kíp Hồi sức - Ngoại - Gây mê.'
  }
];

const CLINICAL_DEPT_AFFINITY = {
  'DEP-HSTC': {
    tier1: ['DEP-HSTC', 'DEP-CC-HSTC', 'DEP-EMERG', 'DEP-ICU', 'DEP-KHB', 'DEP-NGOAI', 'DEP-SURG'],
    tier2: ['DEP-NOI', 'DEP-TIMMACH']
  },
  'DEP-CC-HSTC': {
    tier1: ['DEP-CC-HSTC', 'DEP-HSTC', 'DEP-EMERG', 'DEP-ICU', 'DEP-KHB', 'DEP-NGOAI', 'DEP-SURG'],
    tier2: ['DEP-NOI', 'DEP-TIMMACH']
  },
  'DEP-EMERG': {
    tier1: ['DEP-EMERG', 'DEP-HSTC', 'DEP-CC-HSTC', 'DEP-ICU', 'DEP-KHB', 'DEP-NGOAI', 'DEP-SURG'],
    tier2: ['DEP-NOI', 'DEP-TIMMACH']
  },
  'DEP-KHB': {
    tier1: ['DEP-KHB', 'DEP-HSTC', 'DEP-CC-HSTC', 'DEP-NOI', 'DEP-NGOAI'],
    tier2: ['DEP-SANNHI']
  },
  'DEP-NGOAI': {
    tier1: ['DEP-NGOAI', 'DEP-SURG', 'DEP-HSTC', 'DEP-CC-HSTC', 'DEP-KHB'],
    tier2: ['DEP-NOI', 'DEP-SANNHI']
  },
  'DEP-NOI': {
    tier1: ['DEP-NOI', 'DEP-HSTC', 'DEP-CC-HSTC', 'DEP-KHB'],
    tier2: ['DEP-NGOAI', 'DEP-SANNHI']
  },
  'DEP-SANNHI': {
    tier1: ['DEP-SANNHI', 'DEP-HSTC', 'DEP-CC-HSTC', 'DEP-NGOAI'],
    tier2: ['DEP-NOI', 'DEP-KHB']
  }
};

export function normalizeSurgeRoleBucket(role) {
  if (!role) return 'OTHER';
  const r = String(role).toUpperCase();
  if (r === 'DOCTOR' || r === 'DEPARTMENT_HEAD') return 'DOCTOR';
  if (r === 'NURSE' || r === 'CHIEF_NURSE') return 'NURSE';
  if (r === 'TECHNICIAN') return 'TECHNICIAN';
  return 'OTHER';
}

const DEGREE_LEVEL_RANK = {
  PHD: 6,
  SPECIALIST_2: 5,
  SPECIALIST_1: 4,
  MASTER: 3,
  BACHELOR: 2,
  ASSOCIATE: 1
};

/**
 * Pick the highest clinical academic degree level for a staff member from Academic_Degrees rows.
 */
export function pickHighestDegreeLevel(degreeLevels = []) {
  let best = null;
  let bestRank = 0;
  for (const lvl of degreeLevels || []) {
    const key = String(lvl || '').toUpperCase();
    const r = DEGREE_LEVEL_RANK[key] || 0;
    if (r > bestRank) {
      bestRank = r;
      best = key;
    }
  }
  return best;
}

/**
 * Build standard Vietnamese hospital clinical title prefix placed before clinician's full name.
 * Examples: BS.CKII., BS.CKI., TS.BS., ThS.BS., BS., ĐD.CKI., CN.ĐD., CN.KTV.
 */
export function buildClinicalTitlePrefix(role, highestDegreeLevel = null) {
  const bucket = normalizeSurgeRoleBucket(role);
  const deg = String(highestDegreeLevel || '').toUpperCase();

  if (bucket === 'DOCTOR') {
    if (deg === 'PHD') return 'TS.BS.';
    if (deg === 'SPECIALIST_2') return 'BS.CKII.';
    if (deg === 'SPECIALIST_1') return 'BS.CKI.';
    if (deg === 'MASTER') return 'ThS.BS.';
    return 'BS.';
  }
  if (bucket === 'NURSE') {
    if (deg === 'SPECIALIST_2') return 'ĐD.CKII.';
    if (deg === 'SPECIALIST_1') return 'ĐD.CKI.';
    if (deg === 'MASTER') return 'ThS.ĐD.';
    if (deg === 'BACHELOR') return 'CN.ĐD.';
    return 'ĐD.';
  }
  if (bucket === 'TECHNICIAN') {
    if (deg === 'MASTER') return 'ThS.KTV.';
    if (deg === 'BACHELOR') return 'CN.KTV.';
    return 'KTV.';
  }
  return '';
}

/**
 * Evaluate objective clinical department affinity between home department and target department.
 */
export function getDeptAffinity(empDeptCode, targetDepartmentCode) {
  if (!targetDepartmentCode || targetDepartmentCode === 'ALL' || empDeptCode === targetDepartmentCode) {
    return { rank: 0, label: 'Đúng khoa sở tại' };
  }
  const map = CLINICAL_DEPT_AFFINITY[targetDepartmentCode];
  if (map?.tier1?.includes(empDeptCode)) {
    return { rank: 1, label: 'Khoa lâm sàng tương đồng' };
  }
  if (map?.tier2?.includes(empDeptCode)) {
    return { rank: 2, label: 'Khoa lâm sàng hỗ trợ' };
  }
  return { rank: 3, label: 'Khoa chuyên biệt khác' };
}

/**
 * Breakthrough A: Donor-Department Domino Impact Guard
 * Evaluates whether pulling a cross-department clinician will cause a staffing shortage
 * in their home (donor) department within the next 24 hours.
 */
export function evaluateDonorDeptImpact(emp, targetDepartmentCode, upcomingShifts24h = []) {
  const isCrossDept = Boolean(
    targetDepartmentCode &&
      targetDepartmentCode !== 'ALL' &&
      emp.department_code &&
      emp.department_code !== targetDepartmentCode
  );

  if (!isCrossDept) {
    return {
      is_cross_dept: false,
      risk_level: 'SAFE',
      affected_shift_time: null,
      remaining_same_role_count: null,
      summary: 'Nhân sự nội bộ khoa sở tại (không ảnh hưởng khoa khác).'
    };
  }

  const empRoleBucket = normalizeSurgeRoleBucket(emp.role);
  const empUpcomingHomeShifts = upcomingShifts24h.filter(
    (s) => s.staff_id === emp.employee_code && s.department_code === emp.department_code
  );

  if (empUpcomingHomeShifts.length === 0) {
    return {
      is_cross_dept: true,
      risk_level: 'SAFE',
      affected_shift_time: null,
      remaining_same_role_count: null,
      summary: `An toàn: Không có lịch trực trong 24h tới tại ${emp.department_name || emp.department_code}.`
    };
  }

  const nextShift = empUpcomingHomeShifts[0];
  const overlappingSameRolePeers = upcomingShifts24h.filter(
    (s) =>
      s.staff_id !== emp.employee_code &&
      s.department_code === emp.department_code &&
      normalizeSurgeRoleBucket(s.staff_role || s.role) === empRoleBucket &&
      s.start_time < nextShift.end_time &&
      s.end_time > nextShift.start_time
  );

  const peerCount = overlappingSameRolePeers.length;
  const shiftTimeLabel = String(nextShift.start_time || '').slice(0, 16);

  if (peerCount === 0) {
    return {
      is_cross_dept: true,
      risk_level: 'CRITICAL_SHORTAGE',
      affected_shift_time: shiftTimeLabel,
      remaining_same_role_count: 0,
      summary: `Cảnh báo thiếu hụt khoa gốc: Là ${empRoleBucket} duy nhất của ca ${shiftTimeLabel} tại ${emp.department_name || emp.department_code}.`
    };
  }

  if (peerCount === 1) {
    return {
      is_cross_dept: true,
      risk_level: 'CAUTION',
      affected_shift_time: shiftTimeLabel,
      remaining_same_role_count: 1,
      summary: `Lưu ý khoa gốc: Có ca ${shiftTimeLabel} tại ${emp.department_name || emp.department_code} (còn 1 đồng nghiệp cùng vai trò).`
    };
  }

  return {
    is_cross_dept: true,
    risk_level: 'SAFE',
    affected_shift_time: shiftTimeLabel,
    remaining_same_role_count: peerCount,
    summary: `An toàn khoa gốc: Còn ${peerCount} đồng nghiệp cùng vai trò gánh ca ${shiftTimeLabel}.`
  };
}

/**
 * Compute real clinical practice years from Medical_Licenses.issue_date or Employees.hire_date.
 */
export function computeExperienceYears(emp, license, referenceDate = new Date()) {
  const refMs = new Date(referenceDate).getTime();
  const candidates = [license?.issue_date, emp?.hire_date]
    .filter(Boolean)
    .map((d) => new Date(d).getTime())
    .filter((ms) => !Number.isNaN(ms) && ms <= refMs);

  if (candidates.length === 0) return 0;
  const earliestMs = Math.min(...candidates);
  return Math.max(0, Math.floor((refMs - earliestMs) / (365.25 * 24 * 3600 * 1000)));
}

/**
 * Lexicographic Priority Tier Classifier (Zero arbitrary weights)
 * - T1: Same department + ON_CALL today (and within 200h OT ceiling)
 * - T2: Same department + Off-duty (and within 200h OT ceiling)
 * - T3: Cross-department + SAFE/CAUTION donor impact (and within 200h OT ceiling)
 * - T4: Last Resort -> Either > 200h monthly OT ceiling (BLLĐ 2019) OR CRITICAL_SHORTAGE donor impact
 */
export function classifyPriorityTier(emp, targetDepartmentCode, donorImpact, monthHours = 0) {
  const isCrossDept = Boolean(
    targetDepartmentCode &&
      targetDepartmentCode !== 'ALL' &&
      emp.department_code &&
      emp.department_code !== targetDepartmentCode
  );
  const hasOnCall = Boolean(emp.on_call_shift_id || emp.has_on_call_today);
  const isOvertimeCap = Number(monthHours || 0) > OT_CEILING_HOURS;
  const isDonorCritical = donorImpact?.risk_level === 'CRITICAL_SHORTAGE';
  const affinity = getDeptAffinity(emp.department_code, targetDepartmentCode);

  const demotionReasons = [];
  if (isOvertimeCap) demotionReasons.push('OVERTIME_CAP_200H');
  if (isDonorCritical) demotionReasons.push('DONOR_CRITICAL_SHORTAGE');

  if (isOvertimeCap || isDonorCritical) {
    return {
      priority_tier: 4,
      tier_code: 'T4_LAST_RESORT',
      tier_label: 'T4 - Dự phòng',
      is_overtime_cap: isOvertimeCap,
      is_donor_critical: isDonorCritical,
      demotion_reasons: demotionReasons,
      dept_affinity_rank: affinity.rank,
      dept_affinity_label: affinity.label
    };
  }

  if (!isCrossDept && hasOnCall) {
    return {
      priority_tier: 1,
      tier_code: 'T1_ON_CALL_INTERNAL',
      tier_label: 'T1 - Thường trú',
      is_overtime_cap: false,
      is_donor_critical: false,
      demotion_reasons: [],
      dept_affinity_rank: 0,
      dept_affinity_label: 'Đúng khoa sở tại'
    };
  }

  if (!isCrossDept) {
    return {
      priority_tier: 2,
      tier_code: 'T2_INTERNAL_STANDBY',
      tier_label: 'T2 - Nội bộ',
      is_overtime_cap: false,
      is_donor_critical: false,
      demotion_reasons: [],
      dept_affinity_rank: 0,
      dept_affinity_label: 'Đúng khoa sở tại'
    };
  }

  return {
    priority_tier: 3,
    tier_code: 'T3_CROSS_DEPT_SAFE',
    tier_label: 'T3 - Liên khoa',
    is_overtime_cap: false,
    is_donor_critical: false,
    demotion_reasons: [],
    dept_affinity_rank: affinity.rank,
    dept_affinity_label: affinity.label
  };
}

/**
 * Deterministic Lexicographic Comparator (Zero 100-point weights)
 * Order:
 * 1. Priority Tier ASC (T1 < T2 < T3 < T4)
 * 2. Within T3 (Cross-department): ON_CALL first -> Donor SAFE before CAUTION -> Closer Clinical Dept Affinity
 * 3. Fairness Rotation 30d ASC (fewest accepted surge dispatches in past 30 days first)
 * 4. Monthly Workload Hours ASC (lowest accumulated hours first - BLLĐ 2019)
 * 5. Experience Years DESC (final objective tie-breaker from issue_date / hire_date)
 */
export function compareSurgeCandidates(a, b) {
  const tierA = Number(a.priority_tier ?? 4);
  const tierB = Number(b.priority_tier ?? 4);
  if (tierA !== tierB) return tierA - tierB;

  if (tierA === 3) {
    const onCallA = Boolean(a.has_on_call_today);
    const onCallB = Boolean(b.has_on_call_today);
    if (onCallA !== onCallB) return onCallA ? -1 : 1;

    const riskRank = { SAFE: 0, CAUTION: 1, CRITICAL_SHORTAGE: 2 };
    const rA = riskRank[a.donor_impact?.risk_level || 'SAFE'] ?? 0;
    const rB = riskRank[b.donor_impact?.risk_level || 'SAFE'] ?? 0;
    if (rA !== rB) return rA - rB;

    const affA = Number(a.dept_affinity_rank ?? 3);
    const affB = Number(b.dept_affinity_rank ?? 3);
    if (affA !== affB) return affA - affB;
  }

  const surgeA = Number(a.recent_surge_count_30d ?? 0);
  const surgeB = Number(b.recent_surge_count_30d ?? 0);
  if (surgeA !== surgeB) return surgeA - surgeB;

  const hrsA = Number(a.month_hours ?? 0);
  const hrsB = Number(b.month_hours ?? 0);
  if (hrsA !== hrsB) return hrsA - hrsB;

  const expA = Number(a.experience_years ?? 0);
  const expB = Number(b.experience_years ?? 0);
  if (expA !== expB) return expB - expA;

  return String(a.staff_id || '').localeCompare(String(b.staff_id || ''));
}

/**
 * QĐ 73/2011/QĐ-TTg Emergency Surge Allowance Estimator (VND)
 */
export function estimateQd73Allowance(alertLevel = 'LEVEL_1_SURGE', role = 'DOCTOR', customQd73Map = null) {
  const bucket = normalizeSurgeRoleBucket(role);
  const defaultMap = {
    CODE_RED: { DOCTOR: 450000, NURSE: 300000, TECHNICIAN: 250000 },
    LEVEL_2_DISASTER: { DOCTOR: 350000, NURSE: 240000, TECHNICIAN: 200000 },
    LEVEL_2_SURGE: { DOCTOR: 350000, NURSE: 240000, TECHNICIAN: 200000 },
    LEVEL_1_SURGE: { DOCTOR: 250000, NURSE: 180000, TECHNICIAN: 150000 }
  };
  const source = customQd73Map && typeof customQd73Map === 'object' ? customQd73Map : defaultMap;
  const levelMap = source[alertLevel] || defaultMap[alertLevel] || {};
  const estimatedVnd = Number(levelMap[bucket] ?? levelMap.TECHNICIAN ?? 200000);
  return {
    legal_basis: 'QĐ 73/2011/QĐ-TTg',
    alert_level: alertLevel,
    role_bucket: bucket,
    estimated_allowance_vnd: estimatedVnd
  };
}

/**
 * Breakthrough B: Multi-Role Rapid Response Team Builder
 * Assembles an optimal multi-role emergency crew using Lexicographic Tiered Ranking
 * while avoiding draining more than 50% of any single donor department.
 */
export function assembleRapidResponseTeam(eligibleCandidates = [], teamSpec = {}, alertLevel = 'LEVEL_1_SURGE') {
  const reqDoc = Math.max(0, Number(teamSpec.DOCTOR ?? 1));
  const reqNur = Math.max(0, Number(teamSpec.NURSE ?? 1));
  const reqTech = Math.max(0, Number(teamSpec.TECHNICIAN ?? 0));

  const requestedCrew = { DOCTOR: reqDoc, NURSE: reqNur, TECHNICIAN: reqTech };
  const selectedMembers = [];
  const usedStaffIds = new Set();
  const donorDeptPickedCount = new Map();
  const donorDeptTotalMap = new Map();

  for (const c of eligibleCandidates) {
    if (c.is_cross_department && c.department_code) {
      donorDeptTotalMap.set(c.department_code, (donorDeptTotalMap.get(c.department_code) || 0) + 1);
    }
  }

  const pickForRole = (roleBucket, countNeeded) => {
    const picked = [];
    for (let i = 0; i < countNeeded; i += 1) {
      const pool = eligibleCandidates.filter(
        (c) => !usedStaffIds.has(c.staff_id) && normalizeSurgeRoleBucket(c.role) === roleBucket
      );
      if (pool.length === 0) break;

      const ranked = [...pool].sort((a, b) => {
        const aOverCap =
          a.is_cross_department &&
          (donorDeptPickedCount.get(a.department_code) || 0) >=
            Math.ceil((donorDeptTotalMap.get(a.department_code) || 1) / 2);
        const bOverCap =
          b.is_cross_department &&
          (donorDeptPickedCount.get(b.department_code) || 0) >=
            Math.ceil((donorDeptTotalMap.get(b.department_code) || 1) / 2);
        if (aOverCap !== bOverCap) return aOverCap ? 1 : -1;

        return compareSurgeCandidates(a, b);
      });

      const chosen = ranked[0];
      usedStaffIds.add(chosen.staff_id);
      if (chosen.is_cross_department && chosen.department_code) {
        donorDeptPickedCount.set(
          chosen.department_code,
          (donorDeptPickedCount.get(chosen.department_code) || 0) + 1
        );
      }
      const allowance = estimateQd73Allowance(alertLevel, chosen.role);
      const memberObj = {
        ...chosen,
        assigned_role_bucket: roleBucket,
        estimated_allowance_vnd: allowance.estimated_allowance_vnd
      };
      picked.push(memberObj);
      selectedMembers.push(memberObj);
    }
    return picked.length;
  };

  const gotDoc = pickForRole('DOCTOR', reqDoc);
  const gotNur = pickForRole('NURSE', reqNur);
  const gotTech = pickForRole('TECHNICIAN', reqTech);

  const missingRoles = [];
  if (gotDoc < reqDoc) missingRoles.push({ role: 'DOCTOR', required: reqDoc, assembled: gotDoc, deficit: reqDoc - gotDoc });
  if (gotNur < reqNur) missingRoles.push({ role: 'NURSE', required: reqNur, assembled: gotNur, deficit: reqNur - gotNur });
  if (gotTech < reqTech) missingRoles.push({ role: 'TECHNICIAN', required: reqTech, assembled: gotTech, deficit: reqTech - gotTech });

  const readinessEta = selectedMembers.length > 0
    ? Math.max(...selectedMembers.map((m) => Number(m.eta_minutes || 15)))
    : 0;
  const totalEstimatedVnd = selectedMembers.reduce(
    (sum, m) => sum + Number(m.estimated_allowance_vnd || 0),
    0
  );

  return {
    requested_crew: requestedCrew,
    assembled_count: selectedMembers.length,
    requested_total: reqDoc + reqNur + reqTech,
    is_complete: missingRoles.length === 0 && selectedMembers.length > 0,
    missing_roles: missingRoles,
    team_readiness_eta_minutes: readinessEta,
    donor_departments_used: Array.from(donorDeptPickedCount.keys()),
    total_estimated_qd73_vnd: totalEstimatedVnd,
    members: selectedMembers
  };
}

/**
 * Pillar 5: Quantitative Benchmark Comparison (Physical Metrics Only - Zero Arbitrary Scores)
 * Compares Manual Phone-Tree (picking top-K raw staff without 5 clinical gates or workload sorting)
 * against Lexicographic Clinical Dispatch Engine (HRMS-WPT).
 */
export function computeSurgeBenchmark({
  rawEmployees = [],
  excludedCandidates = [],
  topCandidates = [],
  hoursMap = new Map()
}) {
  const sampleSize = Math.max(1, Math.min(5, rawEmployees.length));
  const naivePick = rawEmployees.slice(0, sampleSize);
  const excludedByCode = new Map(excludedCandidates.map((e) => [e.staff_id, e]));

  let naiveCchn = 0;
  let naiveLeave = 0;
  let naiveOnShift = 0;
  let naiveRest24h = 0;
  let naiveBusySurge = 0;
  let naiveOvertimeCap = 0;
  let naiveHoursTotal = 0;

  for (const emp of naivePick) {
    const hrs = Number(hoursMap?.get?.(emp.employee_code) ?? 0);
    naiveHoursTotal += hrs;
    if (hrs > OT_CEILING_HOURS) naiveOvertimeCap += 1;

    const ex = excludedByCode.get(emp.employee_code);
    if (!ex) continue;
    const code = ex.gate_code || '';
    if (code === 'GATE_CCHN') naiveCchn += 1;
    else if (code === 'GATE_LEAVE') naiveLeave += 1;
    else if (code === 'GATE_ACTIVE_SHIFT') naiveOnShift += 1;
    else if (code === 'GATE_REST_24H') naiveRest24h += 1;
    else if (code === 'GATE_BUSY_SURGE') naiveBusySurge += 1;
  }

  const naiveAvgHours =
    naivePick.length > 0 ? Number((naiveHoursTotal / naivePick.length).toFixed(1)) : 0;

  const optDonorCritical = topCandidates.filter(
    (c) => c.donor_impact?.risk_level === 'CRITICAL_SHORTAGE'
  ).length;
  const optOvertimeCap = topCandidates.filter(
    (c) => Number(c.month_hours || 0) > OT_CEILING_HOURS
  ).length;
  const optAvgHours =
    topCandidates.length > 0
      ? Number(
          (
            topCandidates.reduce((s, c) => s + Number(c.month_hours || 0), 0) / topCandidates.length
          ).toFixed(1)
        )
      : 0;

  const totalNaiveViolations = naiveCchn + naiveLeave + naiveOnShift + naiveRest24h + naiveBusySurge;

  return {
    sample_size: sampleSize,
    naive_phone_tree: {
      cchn_violations: naiveCchn,
      leave_violations: naiveLeave,
      on_shift_collisions: naiveOnShift,
      rest_24h_violations: naiveRest24h,
      busy_surge_collisions: naiveBusySurge,
      overtime_cap_hits: naiveOvertimeCap,
      avg_month_hours: naiveAvgHours,
      total_unsafe_calls: totalNaiveViolations
    },
    clinical_priority_engine: {
      cchn_violations: 0,
      leave_violations: 0,
      on_shift_collisions: 0,
      rest_24h_violations: 0,
      busy_surge_collisions: 0,
      donor_critical_hits: optDonorCritical,
      overtime_cap_hits: optOvertimeCap,
      avg_month_hours: optAvgHours
    },
    improvements: {
      unsafe_calls_prevented: totalNaiveViolations,
      excluded_total: excludedCandidates.length
    }
  };
}
