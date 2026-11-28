import { randomUUID } from 'crypto';

export const CLINICAL_LICENSE_ROLES = ['DOCTOR', 'NURSE', 'TECHNICIAN', 'DEPARTMENT_HEAD'];

function offsetDateString(dateStr, days) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d + days);
  const resY = dt.getFullYear();
  const resM = String(dt.getMonth() + 1).padStart(2, '0');
  const resD = String(dt.getDate()).padStart(2, '0');
  return `${resY}-${resM}-${resD}`;
}

function parseSqlDateTimeMs(dtStr) {
  if (!dtStr) return NaN;
  const iso = String(dtStr).includes('T') ? String(dtStr) : String(dtStr).replace(' ', 'T');
  return new Date(iso).getTime();
}

function shiftDurationHours(startTime, endTime) {
  const s = parseSqlDateTimeMs(startTime);
  const e = parseSqlDateTimeMs(endTime);
  if (isNaN(s) || isNaN(e) || e <= s) return 0;
  return Number(((e - s) / (1000 * 60 * 60)).toFixed(2));
}

function isWeekendDate(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const day = new Date(y, m - 1, d).getDay();
  return day === 0 || day === 6;
}

export function normalizeRoleBucket(role) {
  if (!role) return 'OTHER';
  const r = String(role).toUpperCase();
  if (r === 'DOCTOR' || r === 'DEPARTMENT_HEAD') return 'DOCTOR';
  if (r === 'NURSE' || r === 'CHIEF_NURSE') return 'NURSE';
  if (r === 'TECHNICIAN') return 'TECHNICIAN';
  return 'OTHER';
}

function computeStdDev(values) {
  if (!values || values.length <= 1) return 0;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance = values.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0) / values.length;
  return Number(Math.sqrt(variance).toFixed(2));
}

function getDailySlotsForModel(dateStr, dayIndex, is2Ca3Kip, teamKeys) {
  const nextDateStr = offsetDateString(dateStr, 1);
  if (is2Ca3Kip) {
    return [
      {
        shift_type: 'MORNING',
        start_time: `${dateStr} 07:00:00`,
        end_time: `${dateStr} 17:00:00`,
        team_code: teamKeys[dayIndex % 3]
      },
      {
        shift_type: 'NIGHT',
        start_time: `${dateStr} 17:00:00`,
        end_time: `${nextDateStr} 07:00:00`,
        team_code: teamKeys[(dayIndex + 2) % 3]
      }
    ];
  }

  return [
    {
      shift_type: 'MORNING',
      start_time: `${dateStr} 07:00:00`,
      end_time: `${dateStr} 14:00:00`,
      team_code: teamKeys[dayIndex % 4]
    },
    {
      shift_type: 'AFTERNOON',
      start_time: `${dateStr} 14:00:00`,
      end_time: `${dateStr} 21:00:00`,
      team_code: teamKeys[(dayIndex + 3) % 4]
    },
    {
      shift_type: 'NIGHT',
      start_time: `${dateStr} 21:00:00`,
      end_time: `${nextDateStr} 07:00:00`,
      team_code: teamKeys[(dayIndex + 2) % 4]
    }
  ];
}

function hasLeaveConflict(staffId, startTime, endTime, leaveMap) {
  const leaves = leaveMap.get(staffId) || [];
  const sDate = startTime.slice(0, 10);
  const eDate = endTime.slice(0, 10);
  return leaves.find((lv) => lv.start_date <= eDate && lv.end_date >= sDate) || null;
}

function hasShiftOverlap(staffId, startTime, endTime, shiftMap) {
  const list = shiftMap.get(staffId) || [];
  return list.find((sh) => sh.start_time < endTime && sh.end_time > startTime) || null;
}

function hasRest24hViolation(staffId, startTime, existingShiftMap, assignedShiftMap) {
  const candidateStartMs = parseSqlDateTimeMs(startTime);
  if (isNaN(candidateStartMs)) return false;
  const MIN_REST_MS = 24 * 60 * 60 * 1000;

  const checkList = [
    ...(existingShiftMap.get(staffId) || []),
    ...(assignedShiftMap.get(staffId) || [])
  ];

  for (const sh of checkList) {
    if (sh.shift_type !== 'NIGHT') continue;
    const prevEndMs = parseSqlDateTimeMs(sh.end_time);
    if (isNaN(prevEndMs)) continue;
    if (prevEndMs <= candidateStartMs && candidateStartMs - prevEndMs < MIN_REST_MS) {
      return true;
    }
  }
  return false;
}

/**
 * Baseline Naive Round-Robin simulator for quantitative Benchmark Comparison
 * (No C1 CCHN filter, flat role-blind idx % k, no C3 leave/overlap/24h rest filter, no backfill)
 */
function runNaiveBenchmark({
  rawStaff,
  dates,
  is2Ca3Kip,
  teamKeys,
  minCrew,
  leaveMap,
  existingShiftMap
}) {
  const t0 = performance.now();
  const naiveTeams = {};
  teamKeys.forEach((k) => {
    naiveTeams[k] = [];
  });
  rawStaff.forEach((emp, idx) => {
    naiveTeams[teamKeys[idx % teamKeys.length]].push(emp);
  });

  let cchnViolations = 0;
  let leaveConflicts = 0;
  let overlapConflicts = 0;
  let rest24hViolations = 0;
  let understaffedSlots = 0;
  let totalSlots = 0;

  const assignedMap = new Map();
  const nightCountMap = new Map();
  rawStaff.forEach((e) => {
    assignedMap.set(e.employee_code, []);
    nightCountMap.set(e.employee_code, 0);
  });

  dates.forEach((dateStr, dayIndex) => {
    const slots = getDailySlotsForModel(dateStr, dayIndex, is2Ca3Kip, teamKeys);
    for (const slot of slots) {
      totalSlots += 1;
      const members = naiveTeams[slot.team_code] || [];
      const roleCounts = { DOCTOR: 0, NURSE: 0, TECHNICIAN: 0 };

      for (const emp of members) {
        const code = emp.employee_code;
        const isClinical = emp.role && CLINICAL_LICENSE_ROLES.includes(emp.role);
        if (isClinical && emp.verified_license_count !== undefined && Number(emp.verified_license_count) === 0) {
          cchnViolations += 1;
        }
        if (hasLeaveConflict(code, slot.start_time, slot.end_time, leaveMap)) {
          leaveConflicts += 1;
        }
        if (hasShiftOverlap(code, slot.start_time, slot.end_time, existingShiftMap)) {
          overlapConflicts += 1;
        }
        if (hasRest24hViolation(code, slot.start_time, existingShiftMap, assignedMap)) {
          rest24hViolations += 1;
        }

        const bucket = normalizeRoleBucket(emp.role);
        if (roleCounts[bucket] !== undefined) roleCounts[bucket] += 1;

        assignedMap.get(code).push({
          start_time: slot.start_time,
          end_time: slot.end_time,
          shift_type: slot.shift_type
        });
        if (slot.shift_type === 'NIGHT') {
          nightCountMap.set(code, (nightCountMap.get(code) || 0) + 1);
        }
      }

      if (
        roleCounts.DOCTOR < (minCrew.DOCTOR || 0) ||
        roleCounts.NURSE < (minCrew.NURSE || 0) ||
        roleCounts.TECHNICIAN < (minCrew.TECHNICIAN || 0)
      ) {
        understaffedSlots += 1;
      }
    }
  });

  const nightStdDev = computeStdDev(Array.from(nightCountMap.values()));
  const fairnessScore = Math.max(0, Math.min(100, Math.round(100 - nightStdDev * 25)));
  const coverageRatePct = totalSlots > 0
    ? Number((((totalSlots - understaffedSlots) / totalSlots) * 100).toFixed(1))
    : 100;
  const computeMs = Number((performance.now() - t0).toFixed(2));

  return {
    cchn_violations: cchnViolations,
    leave_conflicts: leaveConflicts,
    overlap_conflicts: overlapConflicts,
    rest_24h_violations: rest24hViolations,
    understaffed_slots: understaffedSlots,
    total_slots: totalSlots,
    coverage_rate_pct: coverageRatePct,
    night_stddev: nightStdDev,
    fairness_score: fairnessScore,
    compute_ms: computeMs
  };
}

/**
 * Main 5-Pillar Clinical Roster Optimization Engine
 */
export function optimizeClinicalRoster({
  rawStaff = [],
  manualTeams = null,
  dates = [],
  department_code = 'DEP-EMERG',
  rotation_model = '3CA_4KIP',
  min_crew = null,
  leaveMap = new Map(),
  existingShiftMap = new Map(),
  historyStatsMap = new Map(),
  enable_auto_backfill = true,
  include_benchmark = true
}) {
  const t0 = performance.now();
  const is2Ca3Kip = rotation_model === '2CA_3KIP';
  const teamKeys = is2Ca3Kip ? ['TEAM_A', 'TEAM_B', 'TEAM_C'] : ['TEAM_A', 'TEAM_B', 'TEAM_C', 'TEAM_D'];

  // 1. Gate C1: Filter unlicensed clinical staff
  const empMetaMap = new Map();
  const eligibleStaff = [];
  const excludedUnlicensed = [];

  for (const emp of rawStaff) {
    if (!emp || !emp.employee_code) continue;
    empMetaMap.set(emp.employee_code, emp);
    const isClinical = emp.role && CLINICAL_LICENSE_ROLES.includes(emp.role);
    if (isClinical && emp.verified_license_count !== undefined && Number(emp.verified_license_count) === 0) {
      excludedUnlicensed.push({
        staff_id: emp.employee_code,
        staff_name: `${emp.last_name || ''} ${emp.first_name || ''}`.trim() || emp.employee_code,
        role: emp.role,
        reason: 'EXPIRED_OR_INVALID_LICENSE'
      });
      continue;
    }
    eligibleStaff.push(emp);
  }

  // Count eligible staff per role bucket
  const roleBuckets = { DOCTOR: [], NURSE: [], TECHNICIAN: [], OTHER: [] };
  for (const emp of eligibleStaff) {
    const bucket = normalizeRoleBucket(emp.role);
    roleBuckets[bucket].push(emp);
  }

  // Determine effective minimum crew per shift
  const effectiveMinCrew = {
    DOCTOR: min_crew && min_crew.DOCTOR !== undefined
      ? Math.max(0, Number(min_crew.DOCTOR) || 0)
      : (roleBuckets.DOCTOR.length >= teamKeys.length ? 1 : 0),
    NURSE: min_crew && min_crew.NURSE !== undefined
      ? Math.max(0, Number(min_crew.NURSE) || 0)
      : (roleBuckets.NURSE.length >= teamKeys.length ? 1 : 0),
    TECHNICIAN: min_crew && min_crew.TECHNICIAN !== undefined
      ? Math.max(0, Number(min_crew.TECHNICIAN) || 0)
      : 0
  };

  // 2. Pillar 1 & 2: Multi-Role Stratified + Fairness-Aware Team Distribution
  const resolvedTeams = {};
  teamKeys.forEach((k) => {
    resolvedTeams[k] = [];
  });

  if (manualTeams) {
    const unlicensedSet = new Set(excludedUnlicensed.map((u) => u.staff_id));
    for (const tk of teamKeys) {
      resolvedTeams[tk] = (manualTeams[tk] || []).filter((code) => !unlicensedSet.has(code));
    }
  } else {
    // Count how many NIGHT shifts each team will work in this date range
    const teamNightLoad = {};
    teamKeys.forEach((k) => {
      teamNightLoad[k] = 0;
    });
    dates.forEach((dateStr, idx) => {
      const slots = getDailySlotsForModel(dateStr, idx, is2Ca3Kip, teamKeys);
      const nightSlot = slots.find((s) => s.shift_type === 'NIGHT');
      if (nightSlot) teamNightLoad[nightSlot.team_code] += 1;
    });

    // Order teams from LIGHTEST night load to HEAVIEST night load
    const teamsLightToHeavy = [...teamKeys].sort((a, b) => teamNightLoad[a] - teamNightLoad[b]);

    // For each role bucket independently, sort staff from HIGHEST historical fatigue to LOWEST
    // so fatigued staff get assigned to teams with lighter upcoming night load
    for (const bucketKey of ['DOCTOR', 'NURSE', 'TECHNICIAN', 'OTHER']) {
      const group = [...roleBuckets[bucketKey]].sort((a, b) => {
        const ha = historyStatsMap.get(a.employee_code) || { night_shifts_30d: 0, weekend_shifts_30d: 0, total_hours_30d: 0 };
        const hb = historyStatsMap.get(b.employee_code) || { night_shifts_30d: 0, weekend_shifts_30d: 0, total_hours_30d: 0 };
        const scoreA = ha.night_shifts_30d * 4 + ha.weekend_shifts_30d * 2 + ha.total_hours_30d * 0.05;
        const scoreB = hb.night_shifts_30d * 4 + hb.weekend_shifts_30d * 2 + hb.total_hours_30d * 0.05;
        if (scoreB !== scoreA) return scoreB - scoreA;
        return String(a.employee_code).localeCompare(String(b.employee_code));
      });

      group.forEach((emp, idx) => {
        const round = Math.floor(idx / teamsLightToHeavy.length);
        const pos = idx % teamsLightToHeavy.length;
        // Snake draft balances both count and fatigue across teams
        const targetTeam = round % 2 === 0
          ? teamsLightToHeavy[pos]
          : teamsLightToHeavy[teamsLightToHeavy.length - 1 - pos];
        resolvedTeams[targetTeam].push(emp.employee_code);
      });
    }
  }

  // 3. Pillar 2 & 3: Slot Assignment with Gate C3 + Overlap + Boundary 24h Rest + Auto-Backfill
  const assignedShiftMap = new Map();
  const workloadMap = new Map();

  for (const emp of eligibleStaff) {
    const hist = historyStatsMap.get(emp.employee_code) || {
      night_shifts_30d: 0,
      weekend_shifts_30d: 0,
      total_hours_30d: 0
    };
    assignedShiftMap.set(emp.employee_code, []);
    workloadMap.set(emp.employee_code, {
      staff_id: emp.employee_code,
      staff_name: `${emp.last_name || ''} ${emp.first_name || ''}`.trim() || emp.employee_code,
      role: emp.role || 'STAFF',
      role_bucket: normalizeRoleBucket(emp.role),
      morning_shifts: 0,
      afternoon_shifts: 0,
      night_shifts: 0,
      weekend_shifts: 0,
      backfill_shifts: 0,
      total_shifts: 0,
      total_hours: 0,
      historical_nights_30d: hist.night_shifts_30d
    });
  }

  const validShifts = [];
  const skippedConflicts = [];
  const autoBackfills = [];
  const uncoveredGaps = [];
  const coverageMatrix = [];

  const checkCandidateBlockReason = (staffId, slot) => {
    if (hasLeaveConflict(staffId, slot.start_time, slot.end_time, leaveMap)) {
      return 'STAFF_ON_LEAVE';
    }
    if (
      hasShiftOverlap(staffId, slot.start_time, slot.end_time, existingShiftMap) ||
      hasShiftOverlap(staffId, slot.start_time, slot.end_time, assignedShiftMap)
    ) {
      return 'SHIFT_OVERLAP';
    }
    if (hasRest24hViolation(staffId, slot.start_time, existingShiftMap, assignedShiftMap)) {
      return 'INSUFFICIENT_REST_24H';
    }
    return null;
  };

  const findBackfillCandidate = (targetRoleBucket, slot, alreadyInSlotSet) => {
    const candidates = eligibleStaff.filter((emp) => {
      const code = emp.employee_code;
      if (alreadyInSlotSet.has(code)) return false;
      if (targetRoleBucket !== 'ANY' && normalizeRoleBucket(emp.role) !== targetRoleBucket) return false;
      return checkCandidateBlockReason(code, slot) === null;
    });

    if (candidates.length === 0) return null;

    // Pick candidate with lowest combined night shifts & total hours (fairness greedy)
    candidates.sort((a, b) => {
      const wa = workloadMap.get(a.employee_code);
      const wb = workloadMap.get(b.employee_code);
      const nightA = (wa?.night_shifts || 0) + (wa?.historical_nights_30d || 0);
      const nightB = (wb?.night_shifts || 0) + (wb?.historical_nights_30d || 0);
      if (slot.shift_type === 'NIGHT' && nightA !== nightB) return nightA - nightB;
      if ((wa?.total_hours || 0) !== (wb?.total_hours || 0)) {
        return (wa?.total_hours || 0) - (wb?.total_hours || 0);
      }
      return (wa?.total_shifts || 0) - (wb?.total_shifts || 0);
    });

    return candidates[0];
  };

  const recordAssignment = (staffId, slot, dateStr, extra = {}) => {
    const emp = empMetaMap.get(staffId);
    const fullName = emp && (emp.last_name || emp.first_name)
      ? `${emp.last_name || ''} ${emp.first_name || ''}`.trim()
      : staffId;
    const hours = shiftDurationHours(slot.start_time, slot.end_time);

    const shiftObj = {
      id: randomUUID(),
      staff_id: staffId,
      staff_name: fullName,
      staff_role: emp?.role || null,
      role_bucket: normalizeRoleBucket(emp?.role),
      specialty: emp?.specialty || null,
      department_code,
      start_time: slot.start_time,
      end_time: slot.end_time,
      shift_type: slot.shift_type,
      on_call_tier: 'CLINICAL',
      team_code: slot.team_code,
      status: 'SCHEDULED',
      assignment_source: extra.assignment_source || 'ROTATION',
      replaced_staff_id: extra.replaced_staff_id || null,
      rebalance_reason: extra.rebalance_reason || null
    };

    validShifts.push(shiftObj);
    if (!assignedShiftMap.has(staffId)) assignedShiftMap.set(staffId, []);
    assignedShiftMap.get(staffId).push({
      start_time: slot.start_time,
      end_time: slot.end_time,
      shift_type: slot.shift_type
    });

    const w = workloadMap.get(staffId);
    if (w) {
      w.total_shifts += 1;
      w.total_hours = Number((w.total_hours + hours).toFixed(1));
      if (slot.shift_type === 'MORNING') w.morning_shifts += 1;
      else if (slot.shift_type === 'AFTERNOON') w.afternoon_shifts += 1;
      else if (slot.shift_type === 'NIGHT') w.night_shifts += 1;
      if (isWeekendDate(dateStr)) w.weekend_shifts += 1;
      if (extra.assignment_source === 'AUTO_REBALANCED') w.backfill_shifts += 1;
    }

    return shiftObj;
  };

  let totalSlotCount = 0;
  let understaffedSlotCount = 0;

  dates.forEach((dateStr, dayIndex) => {
    const slots = getDailySlotsForModel(dateStr, dayIndex, is2Ca3Kip, teamKeys);
    const dayCoverage = {
      date: dateStr,
      is_weekend: isWeekendDate(dateStr),
      slots: []
    };

    for (const slot of slots) {
      totalSlotCount += 1;
      const slotAssignedSet = new Set();
      const roleCounts = { DOCTOR: 0, NURSE: 0, TECHNICIAN: 0, OTHER: 0 };
      let slotBackfillCount = 0;

      const scheduledTeamCodes = resolvedTeams[slot.team_code] || [];
      for (const staffId of scheduledTeamCodes) {
        const blockReason = checkCandidateBlockReason(staffId, slot);
        const emp = empMetaMap.get(staffId);
        const bucket = normalizeRoleBucket(emp?.role);

        if (!blockReason) {
          recordAssignment(staffId, slot, dateStr, { assignment_source: 'ROTATION' });
          slotAssignedSet.add(staffId);
          roleCounts[bucket] = (roleCounts[bucket] || 0) + 1;
        } else {
          skippedConflicts.push({
            staff_id: staffId,
            staff_name: emp ? `${emp.last_name || ''} ${emp.first_name || ''}`.trim() : staffId,
            role: emp?.role || null,
            date: dateStr,
            shift_type: slot.shift_type,
            start_time: slot.start_time,
            end_time: slot.end_time,
            reason: blockReason
          });

          // Pillar 3: Auto-backfill replacement for the skipped clinician
          if (enable_auto_backfill) {
            const replacement = findBackfillCandidate(bucket, slot, slotAssignedSet);
            if (replacement) {
              recordAssignment(replacement.employee_code, slot, dateStr, {
                assignment_source: 'AUTO_REBALANCED',
                replaced_staff_id: staffId,
                rebalance_reason: blockReason
              });
              slotAssignedSet.add(replacement.employee_code);
              roleCounts[bucket] = (roleCounts[bucket] || 0) + 1;
              slotBackfillCount += 1;
              autoBackfills.push({
                date: dateStr,
                shift_type: slot.shift_type,
                team_code: slot.team_code,
                original_staff_id: staffId,
                replacement_staff_id: replacement.employee_code,
                replacement_name: `${replacement.last_name || ''} ${replacement.first_name || ''}`.trim() || replacement.employee_code,
                role: replacement.role,
                reason: blockReason
              });
            }
          }
        }
      }

      // Check minimum crew composition per role; backfill if still understaffed
      const missingRoles = [];
      for (const reqRole of ['DOCTOR', 'NURSE', 'TECHNICIAN']) {
        const needed = effectiveMinCrew[reqRole] || 0;
        while (roleCounts[reqRole] < needed && enable_auto_backfill) {
          const filler = findBackfillCandidate(reqRole, slot, slotAssignedSet);
          if (!filler) break;
          recordAssignment(filler.employee_code, slot, dateStr, {
            assignment_source: 'AUTO_REBALANCED',
            rebalance_reason: 'MIN_CREW_DEFICIT'
          });
          slotAssignedSet.add(filler.employee_code);
          roleCounts[reqRole] += 1;
          slotBackfillCount += 1;
          autoBackfills.push({
            date: dateStr,
            shift_type: slot.shift_type,
            team_code: slot.team_code,
            original_staff_id: null,
            replacement_staff_id: filler.employee_code,
            replacement_name: `${filler.last_name || ''} ${filler.first_name || ''}`.trim() || filler.employee_code,
            role: filler.role,
            reason: 'MIN_CREW_DEFICIT'
          });
        }

        if (roleCounts[reqRole] < needed) {
          const deficit = needed - roleCounts[reqRole];
          missingRoles.push({ role: reqRole, required: needed, assigned: roleCounts[reqRole], deficit });
        }
      }

      let slotStatus = 'OK';
      if (missingRoles.length > 0) {
        slotStatus = 'UNDERSTAFFED';
        understaffedSlotCount += 1;
        uncoveredGaps.push({
          date: dateStr,
          shift_type: slot.shift_type,
          team_code: slot.team_code,
          start_time: slot.start_time,
          end_time: slot.end_time,
          missing_roles: missingRoles
        });
      } else if (slotBackfillCount > 0) {
        slotStatus = 'REBALANCED';
      }

      dayCoverage.slots.push({
        shift_type: slot.shift_type,
        team_code: slot.team_code,
        doctors: roleCounts.DOCTOR,
        nurses: roleCounts.NURSE,
        technicians: roleCounts.TECHNICIAN,
        total: slotAssignedSet.size,
        backfilled_count: slotBackfillCount,
        status: slotStatus,
        missing_roles: missingRoles
      });
    }

    coverageMatrix.push(dayCoverage);
  });

  // 4. Compute Fairness & Compliance Summary Metrics
  const staffWorkload = Array.from(workloadMap.values()).sort((a, b) =>
    a.role_bucket.localeCompare(b.role_bucket) || a.staff_id.localeCompare(b.staff_id)
  );
  const nightCounts = staffWorkload.map((w) => w.night_shifts);
  const nightStdDev = computeStdDev(nightCounts);
  const fairnessScore = Math.max(0, Math.min(100, Math.round(100 - nightStdDev * 25)));
  const coverageRatePct = totalSlotCount > 0
    ? Number((((totalSlotCount - understaffedSlotCount) / totalSlotCount) * 100).toFixed(1))
    : 100;
  const computeMs = Number((performance.now() - t0).toFixed(2));

  const optimizationMetrics = {
    coverage_rate_pct: coverageRatePct,
    fairness_score: fairnessScore,
    night_stddev: nightStdDev,
    total_slots: totalSlotCount,
    understaffed_slots: understaffedSlotCount,
    auto_backfilled_count: autoBackfills.length,
    excluded_unlicensed_count: excludedUnlicensed.length,
    skipped_conflicts_count: skippedConflicts.length,
    min_crew: effectiveMinCrew,
    compute_ms: computeMs
  };

  // 5. Pillar 5: Built-in Quantitative Benchmark (Naive vs Clinical Optimizer)
  let benchmark = null;
  if (include_benchmark) {
    const naive = runNaiveBenchmark({
      rawStaff,
      dates,
      is2Ca3Kip,
      teamKeys,
      minCrew: effectiveMinCrew,
      leaveMap,
      existingShiftMap
    });
    const optimized = {
      cchn_violations: 0,
      leave_conflicts: 0,
      overlap_conflicts: 0,
      rest_24h_violations: 0,
      understaffed_slots: understaffedSlotCount,
      total_slots: totalSlotCount,
      coverage_rate_pct: coverageRatePct,
      night_stddev: nightStdDev,
      fairness_score: fairnessScore,
      auto_backfilled_count: autoBackfills.length,
      compute_ms: computeMs
    };
    const totalNaiveViolations =
      naive.cchn_violations +
      naive.leave_conflicts +
      naive.overlap_conflicts +
      naive.rest_24h_violations;

    benchmark = {
      naive,
      optimized,
      improvements: {
        violations_eliminated: totalNaiveViolations,
        gaps_repaired: Math.max(0, naive.understaffed_slots - optimized.understaffed_slots),
        fairness_gain: Number((optimized.fairness_score - naive.fairness_score).toFixed(1))
      }
    };
  }

  return {
    teams: resolvedTeams,
    shifts: validShifts,
    eligible_staff: eligibleStaff.map((e) => ({
      employee_code: e.employee_code,
      staff_name: `${e.last_name || ''} ${e.first_name || ''}`.trim() || e.employee_code,
      role: e.role,
      role_bucket: normalizeRoleBucket(e.role),
      specialty: e.specialty || null
    })),
    excluded_unlicensed: excludedUnlicensed,
    skipped_conflicts: skippedConflicts,
    auto_backfills: autoBackfills,
    uncovered_gaps: uncoveredGaps,
    coverage_matrix: coverageMatrix,
    staff_workload: staffWorkload,
    optimization_metrics: optimizationMetrics,
    benchmark
  };
}

export default {
  optimizeClinicalRoster,
  normalizeRoleBucket,
  CLINICAL_LICENSE_ROLES
};
