import { runThreeScenarioBenchmarkSuite } from '../backend/src/services/rosterBenchmarkService.js';

const result = runThreeScenarioBenchmarkSuite();

console.log('===================================================================');
console.log(' HRMS-WPT Deterministic Clinical Scheduler Benchmark (S0 .. S3)');
console.log(` Solver: ${result.solver_name}`);
console.log(` Generated At: ${result.generated_at}`);
console.log('===================================================================');

for (const sc of result.scenarios) {
  console.log(`\n[${sc.scenario_id}] ${sc.title}`);
  console.log(`Staff: ${sc.staff_summary.eligible_staff}/${sc.staff_summary.total_staff} eligible (Excluded C1: ${sc.staff_summary.excluded_unlicensed}) | Runtime S3: ${sc.runtime_ms} ms`);
  console.log(`S0 Manual Lookup: ${sc.strategies.s0_manual_effort.manual_cell_checks_required} matrix checks (~${sc.strategies.s0_manual_effort.estimated_minutes} min)`);
  console.table([
    {
      Strategy: 'S1: Eligible Cyclic',
      Filled: `${sc.strategies.s1_eligible_rr.shifts_filled}/${sc.strategies.s1_eligible_rr.total_demand_slots}`,
      CoveragePct: sc.strategies.s1_eligible_rr.coverage_rate_pct,
      Gaps: sc.strategies.s1_eligible_rr.uncovered_gaps,
      NightSpread: sc.strategies.s1_eligible_rr.night_spread_max_min,
      NightStdDev: sc.strategies.s1_eligible_rr.night_stddev,
      Fairness: sc.strategies.s1_eligible_rr.fairness_score,
      Violations: sc.strategies.s1_eligible_rr.total_violations
    },
    {
      Strategy: 'S2: Greedy 1-Pass',
      Filled: `${sc.strategies.s2_greedy.shifts_filled}/${sc.strategies.s2_greedy.total_demand_slots}`,
      CoveragePct: sc.strategies.s2_greedy.coverage_rate_pct,
      Gaps: sc.strategies.s2_greedy.uncovered_gaps,
      NightSpread: sc.strategies.s2_greedy.night_spread_max_min,
      NightStdDev: sc.strategies.s2_greedy.night_stddev,
      Fairness: sc.strategies.s2_greedy.fairness_score,
      Violations: sc.strategies.s2_greedy.total_violations
    },
    {
      Strategy: 'S3: MRV+LCV+Eject+2Opt',
      Filled: `${sc.strategies.s3_mrv_2opt.shifts_filled}/${sc.strategies.s3_mrv_2opt.total_demand_slots}`,
      CoveragePct: sc.strategies.s3_mrv_2opt.coverage_rate_pct,
      Gaps: sc.strategies.s3_mrv_2opt.uncovered_gaps,
      NightSpread: sc.strategies.s3_mrv_2opt.night_spread_max_min,
      NightStdDev: sc.strategies.s3_mrv_2opt.night_stddev,
      Fairness: sc.strategies.s3_mrv_2opt.fairness_score,
      Violations: sc.strategies.s3_mrv_2opt.total_violations
    }
  ]);
}
