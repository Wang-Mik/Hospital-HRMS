import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, renderHook, act } from '@testing-library/react';
import '@testing-library/jest-dom';
import { parseRosterCsvText } from '../../utils/rosterCsv';
import { useRosterDraftStorage } from '../../hooks/useRosterDraftStorage';
import { DeliberateRosterReviewTab } from '../DeliberateRosterReviewTab';
import { ScenarioBenchmarkLab } from '../ScenarioBenchmarkLab';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

describe('Roster CSV Round-Trip, Local Draft Crash Recovery & Deliberate Review UI', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('parses re-imported Excel CSV/TSV while skipping Vietnamese guidance row #2', () => {
    const sampleCsv = [
      '\uFEFFshift_row_id,date,shift_type,start_time,end_time,team_code,required_role,staff_id,staff_name,assignment_source,rebalance_reason',
      '#HUONG_DAN (KHONG SUA MA DONG),YYYY-MM-DD,MORNING/AFTERNOON/NIGHT,YYYY-MM-DD HH:mm:ss,YYYY-MM-DD HH:mm:ss,TEAM_A..TEAM_D,DOCTOR/NURSE,Sua ma nhan su,Ten,Nguon,Ly do',
      'row-101,2026-12-08,NIGHT,2026-12-08 21:00:00,2026-12-09 07:00:00,TEAM_A,DOCTOR,EMP-DOC-002,BS Tran Binh,MANUAL,Doi nguoi truc'
    ].join('\r\n');

    const parsed = parseRosterCsvText(sampleCsv);
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.skippedRows).toBe(1);
    expect(parsed.rows[0].shift_row_id).toBe('row-101');
    expect(parsed.rows[0].staff_id).toBe('EMP-DOC-002');
    expect(parsed.rows[0].shift_type).toBe('NIGHT');
  });

  it('persists roster draft in localStorage across unmount/remount crash simulation and clears on publish', () => {
    const { result, unmount } = renderHook(() =>
      useRosterDraftStorage('EMP-HEAD-001', 'DEP-EMERG')
    );

    act(() => {
      result.current.saveDraft({
        rotateForm: {
          rotation_model: '3CA_4KIP',
          department_code: 'DEP-EMERG',
          start_date: '2026-12-08',
          end_date: '2026-12-14',
          min_doctors: 1,
          min_nurses: 2,
          min_technicians: 0,
          enable_auto_backfill: true
        },
        policyConstraints: {
          max_night_shifts_per_staff: 3,
          fairness_mode: 'BALANCED_30D',
          strict_11h_turnaround: true,
          avoid_staff_dates: [],
          pin_staff_shifts: []
        },
        selectedStaffForRotate: ['EMP-DOC-001', 'EMP-NUR-001'],
        rotatePreviewData: {
          shifts: [{ id: 'sh-draft-1', staff_id: 'EMP-DOC-001' }]
        },
        reviewStatuses: { 'sh-draft-1': 'APPROVED' }
      });
    });

    // Simulate sudden tab close & re-open
    unmount();

    const remounted = renderHook(() =>
      useRosterDraftStorage('EMP-HEAD-001', 'DEP-EMERG')
    );
    expect(remounted.result.current.restoredDraft).not.toBeNull();
    expect(remounted.result.current.restoredDraft?.rotatePreviewData?.shifts).toHaveLength(1);
    expect(remounted.result.current.restoredDraft?.reviewStatuses['sh-draft-1']).toBe('APPROVED');

    act(() => {
      remounted.result.current.clearDraft();
    });
    expect(remounted.result.current.restoredDraft).toBeNull();
  });

  it('renders DeliberateRosterReviewTab with pending counters and supports approving all valid rows', () => {
    const onApproveAll = vi.fn();
    const onMarkRow = vi.fn();
    const onSwap = vi.fn();
    const onValidate = vi.fn().mockResolvedValue({ audit: { total_violations: 0 } });

    render(
      <DeliberateRosterReviewTab
        rotateForm={{
          rotation_model: '3CA_4KIP',
          department_code: 'DEP-EMERG',
          start_date: '2026-12-08',
          end_date: '2026-12-10',
          min_doctors: 1,
          min_nurses: 1,
          min_technicians: 0
        }}
        rotatePreviewData={{
          eligible_staff: [
            { employee_code: 'EMP-DOC-001', staff_name: 'BS An', role: 'DOCTOR', role_bucket: 'DOCTOR' },
            { employee_code: 'EMP-DOC-002', staff_name: 'BS Bình', role: 'DOCTOR', role_bucket: 'DOCTOR' }
          ],
          shifts: [
            {
              id: 'sh-r1',
              staff_id: 'EMP-DOC-001',
              staff_name: 'BS An',
              role_bucket: 'DOCTOR',
              start_time: '2026-12-08 21:00:00',
              end_time: '2026-12-09 07:00:00',
              shift_type: 'NIGHT',
              team_code: 'TEAM_A',
              assignment_source: 'AUTO_REBALANCED',
              rebalance_reason: 'Bù khuyết công bằng 30d'
            }
          ],
          audit: { total_violations: 0, item_violations: [] },
          decision_explanations: [{ type: 'COUNTERFACTUAL_REBALANCE', summary: 'Chọn BS An (0 đêm 30d).' }]
        }}
        previewShiftsToRender={[
          {
            id: 'sh-r1',
            staff_id: 'EMP-DOC-001',
            staff_name: 'BS An',
            role_bucket: 'DOCTOR',
            start_time: '2026-12-08 21:00:00',
            end_time: '2026-12-09 07:00:00',
            shift_type: 'NIGHT',
            team_code: 'TEAM_A',
            assignment_source: 'AUTO_REBALANCED',
            rebalance_reason: 'Bù khuyết công bằng 30d'
          }
        ]}
        previewFilterSearch=""
        onSearchChange={vi.fn()}
        reviewStatuses={{ 'sh-r1': 'PENDING_REVIEW' }}
        onMarkRowStatus={onMarkRow}
        onApproveAllValidRows={onApproveAll}
        onInlineSwap={onSwap}
        onReimportValidated={vi.fn()}
        isValidating={false}
        onValidateWithServer={onValidate}
      />
    );

    expect(screen.getByText(/Chờ rà soát: 1/i)).toBeInTheDocument();
    expect(screen.getByText(/Chọn BS An \(0 đêm 30d\)/i)).toBeInTheDocument();

    const scrollContainer = screen.getByTestId('deliberate-review-scroll-container');
    expect(scrollContainer).not.toHaveClass('overflow-hidden');
    expect(scrollContainer.style.overflowY).toBe('auto');

    fireEvent.click(screen.getByRole('button', { name: /Duyệt Tất Cả Dòng Hợp Lệ/i }));
    expect(onApproveAll).toHaveBeenCalledTimes(1);
  });

  it('omits Độ phủ định biên and Điểm công bằng from ScenarioBenchmarkLab table', () => {
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false } }
    });
    render(
      <QueryClientProvider client={qc}>
        <ScenarioBenchmarkLab
          startDate="2026-12-01"
          endDate="2026-12-14"
          liveBenchmark={{
            strategies: {
              s0_manual_effort: { manual_cell_checks_required: 100, estimated_minutes: 10 },
              s1_eligible_rr: {
                label: 'S1: Cyclic',
                shifts_filled: 20,
                total_demand_slots: 24,
                coverage_rate_pct: 83.3,
                uncovered_gaps: 4,
                night_spread_max_min: 2,
                fairness_score: 75,
                total_violations: 0
              },
              s3_mrv_2opt: {
                label: 'S3: MRV+2Opt',
                shifts_filled: 24,
                total_demand_slots: 24,
                coverage_rate_pct: 100,
                uncovered_gaps: 0,
                night_spread_max_min: 1,
                fairness_score: 92,
                total_violations: 0
              }
            }
          }}
        />
      </QueryClientProvider>
    );

    expect(screen.queryByText(/ĐỘ PHỦ/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/ĐIỂM CÔNG BẰNG/i)).not.toBeInTheDocument();
    expect(screen.getByText(/SỐ CA XẾP/i)).toBeInTheDocument();
    expect(screen.getByText('24/24')).toBeInTheDocument();
  });
});
