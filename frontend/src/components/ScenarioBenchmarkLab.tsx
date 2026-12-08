import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { RefreshCw, BarChart3 } from 'lucide-react';
import { shiftApi } from '../api/shiftApi';
import { useTranslation } from '../i18n/useTranslation';

interface ScenarioBenchmarkLabProps {
  liveBenchmark: any;
  startDate: string;
  endDate: string;
}

export const ScenarioBenchmarkLab: React.FC<ScenarioBenchmarkLabProps> = ({
  liveBenchmark,
  startDate,
  endDate
}) => {
  const { t } = useTranslation();
  const {
    data: threeScenarios,
    isFetching,
    refetch
  } = useQuery({
    queryKey: ['rosterScenarioBenchmarks'],
    queryFn: () => shiftApi.getScenarioBenchmarks(),
    staleTime: 120000
  });

  const liveStrategies = liveBenchmark?.strategies;

  return (
    <div className="d-flex flex-column gap-3">
      {/* Live Departmental Comparison S0..S3 */}
      {liveStrategies && (
        <div className="d-flex flex-column gap-2">
          <div
            className="p-2.5 rounded-2 border bg-light d-flex flex-wrap justify-content-between align-items-center gap-2"
            style={{ fontSize: '12px' }}
          >
            <span className="fw-semibold text-dark d-inline-flex align-items-center gap-1.5">
              <BarChart3 size={14} className="text-primary" />
              <span>
                {t('benchmark.live_title')} ({startDate} -&gt; {endDate})
              </span>
            </span>
          </div>

          <div className="table-responsive border rounded-2">
            <table className="table table-sm align-middle mb-0" style={{ fontSize: '11.5px' }}>
              <thead className="table-light">
                <tr>
                  <th>{t('benchmark.col_strategy')}</th>
                  <th className="text-center">{t('benchmark.col_filled')}</th>
                  <th className="text-center">{t('benchmark.col_gaps')}</th>
                  <th className="text-center">{t('benchmark.col_night_spread')}</th>
                  <th className="text-center">{t('benchmark.col_violations')}</th>
                </tr>
              </thead>
              <tbody className="font-mono">
                <tr className="table-secondary">
                  <td className="font-sans">
                    {t('benchmark.s0_label')}
                  </td>
                  <td className="text-center text-muted" colSpan={3}>
                    {t('benchmark.s0_effort_prefix')} {liveStrategies.s0_manual_effort?.manual_cell_checks_required || 0} {t('benchmark.s0_effort_mid')}
                    {liveStrategies.s0_manual_effort?.estimated_minutes || 0} {t('benchmark.s0_effort_suffix')}
                  </td>
                  <td className="text-center text-muted">-</td>
                </tr>
                {[liveStrategies.s1_eligible_rr, liveStrategies.s2_greedy, liveStrategies.s3_mrv_2opt].map(
                  (st: any, idx: number) =>
                    st && (
                      <tr key={idx} className={idx === 2 ? 'table-primary' : undefined}>
                        <td className={`font-sans ${idx === 2 ? 'fw-bold text-primary' : ''}`}>{st.label}</td>
                        <td className="text-center">
                          {st.shifts_filled}/{st.total_demand_slots}
                        </td>
                        <td className="text-center">{st.uncovered_gaps}</td>
                        <td className="text-center">{st.night_spread_max_min}</td>
                        <td className="text-center text-success fw-bold">{st.total_violations}</td>
                      </tr>
                    )
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Standardized 3-Scenario Advisor Benchmark Lab */}
      <div className="p-2.5 rounded-2 border bg-white d-flex flex-column gap-2">
        <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
          <div>
            <div className="fw-semibold text-dark" style={{ fontSize: '12.5px' }}>
              {t('benchmark.lab_title')}
            </div>
            <div className="text-muted" style={{ fontSize: '11px' }}>
              {t('benchmark.lab_desc')}
            </div>
          </div>
          <button
            type="button"
            className="btn btn-xs btn-outline-primary py-1 px-2 d-inline-flex align-items-center gap-1"
            style={{ fontSize: '11px' }}
            disabled={isFetching}
            onClick={() => refetch()}
          >
            <RefreshCw size={11} />
            <span>{isFetching ? t('benchmark.running_btn') : t('benchmark.rerun_btn')}</span>
          </button>
        </div>

        {threeScenarios?.scenarios && (
          <div className="d-flex flex-column gap-2">
            {threeScenarios.scenarios.map((sc: any) => (
              <div key={sc.scenario_id} className="p-2 rounded-2 border bg-light">
                <div className="d-flex justify-content-between align-items-center mb-1">
                  <span className="fw-semibold text-dark" style={{ fontSize: '11.5px' }}>
                    {sc.title}
                  </span>
                  <span className="badge bg-light text-dark border font-mono" style={{ fontSize: '10px' }}>
                    Runtime S3: {sc.runtime_ms} ms
                  </span>
                </div>
                <div className="table-responsive">
                  <table className="table table-sm mb-0 bg-white" style={{ fontSize: '11px' }}>
                    <thead>
                      <tr>
                        <th>{t('benchmark.tbl_strategy')}</th>
                        <th className="text-center">{t('benchmark.tbl_filled')}</th>
                        <th className="text-center">{t('benchmark.tbl_gaps')}</th>
                        <th className="text-center">{t('benchmark.tbl_night')}</th>
                        <th className="text-center">{t('benchmark.tbl_violations')}</th>
                      </tr>
                    </thead>
                    <tbody className="font-mono">
                      {[sc.strategies?.s1_eligible_rr, sc.strategies?.s2_greedy, sc.strategies?.s3_mrv_2opt].map(
                        (row: any, rIdx: number) =>
                          row && (
                            <tr key={rIdx} className={rIdx === 2 ? 'table-success' : undefined}>
                              <td className="font-sans">{row.label}</td>
                              <td className="text-center">
                                {row.shifts_filled}/{row.total_demand_slots}
                              </td>
                              <td className="text-center">{row.uncovered_gaps}</td>
                              <td className="text-center">{row.night_spread_max_min}</td>
                              <td className="text-center fw-bold">{row.total_violations}</td>
                            </tr>
                          )
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
