import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { RosterStudioWorkspace } from '../RosterStudioWorkspace';
import { useAuthStore } from '../../store/authStore';
import { employeeApi } from '../../api/employeeApi';
import { departmentApi } from '../../api/departmentApi';
import { shiftApi } from '../../api/shiftApi';

function renderWorkspace(ui: React.ReactElement) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } }
  });
  return render(
    <MemoryRouter>
      <QueryClientProvider client={qc}>{ui}</QueryClientProvider>
    </MemoryRouter>
  );
}

describe('RosterStudioWorkspace Exclude Dates & HYBRID_OFFICE_NIGHT UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    useAuthStore.setState({
      user: {
        id: '10',
        employee_code: 'EMP-HR-001',
        role: 'HR_MANAGER',
        department_code: 'DEP-KHTH',
        first_name: 'Văn K',
        last_name: 'Nguyễn'
      } as any
    });
    vi.spyOn(departmentApi, 'getAll').mockResolvedValue([
      { department_code: 'DEP-KHTH', name: 'Phòng Kế Hoạch Tổng Hợp', status: 'ACTIVE' } as any,
      { department_code: 'DEP-CDHA', name: 'Khoa Chẩn Đoán Hình Ảnh', status: 'ACTIVE' } as any
    ]);
    vi.spyOn(employeeApi, 'getAll').mockResolvedValue([
      {
        employee_code: 'EMP-CDHA-DOC1',
        first_name: 'Bác Sĩ 1',
        last_name: 'Lê',
        role: 'DOCTOR',
        department_code: 'DEP-CDHA'
      } as any,
      {
        employee_code: 'EMP-CDHA-TEC1',
        first_name: 'KTV 1',
        last_name: 'Trần',
        role: 'TECHNICIAN',
        department_code: 'DEP-CDHA'
      } as any,
      {
        employee_code: 'EMP-CDHA-TEC2',
        first_name: 'KTV 2',
        last_name: 'Phạm',
        role: 'TECHNICIAN',
        department_code: 'DEP-CDHA'
      } as any
    ]);
  });

  it('Batch tab submits exclude_dates and enforce_post_night_rest while updating batchPreviewCount', async () => {
    const createBatchSpy = vi.spyOn(shiftApi, 'createBatch').mockResolvedValue({
      success: true,
      data: {
        created_count: 3,
        conflicts_count: 2,
        breakdown: {
          post_night_rest_off: 1,
          excluded_dates: 1,
          leave_conflicts: 0,
          overlap_conflicts: 0
        }
      }
    });

    const { container } = renderWorkspace(<RosterStudioWorkspace />);
    fireEvent.click(screen.getByRole('button', { name: /Lịch Định Kỳ|Recurring Batch Schedule/i }));

    await waitFor(() => {
      expect(screen.getByTestId('exclude-dates-batch-hr')).toBeInTheDocument();
    });

    // Set fixed Mon-Fri date range 2026-10-05..2026-10-09 (5 days matching days_of_week [1..5])
    const dateInputs = container.querySelectorAll('input[type="date"]');
    fireEvent.change(dateInputs[0], { target: { value: '2026-10-05' } });
    fireEvent.change(dateInputs[1], { target: { value: '2026-10-09' } });
    // Exclude 2026-10-07 (Wednesday inside the Mon-Fri window)
    fireEvent.change(dateInputs[2], { target: { value: '2026-10-07' } });

    const excludeWidget = screen.getByTestId('exclude-dates-batch-hr');
    const addBtn = excludeWidget.querySelector('button')!;
    fireEvent.click(addBtn);

    await waitFor(() => {
      expect(screen.getByText('2026-10-07')).toBeInTheDocument();
      // Preview button should now reflect 4 shifts (5 - 1 excluded)
      expect(screen.getByRole('button', { name: /4 Ca|4 Shifts/i })).toBeInTheDocument();
    });

    fireEvent.submit(container.querySelector('form')!);

    await waitFor(() => {
      expect(createBatchSpy).toHaveBeenCalledTimes(1);
    });

    expect(createBatchSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        exclude_dates: ['2026-10-07'],
        enforce_post_night_rest: true
      })
    );
  });

  it('Auto-Rotate auto-selects HYBRID_OFFICE_NIGHT preset (0 BS, 0 ĐD, 1 KTV) when choosing DEP-CDHA and sends hybrid_config on preview', async () => {
    const autoRotateSpy = vi.spyOn(shiftApi, 'autoRotate').mockResolvedValue({
      success: true,
      data: {
        preview_only: true,
        rotation_model: 'HYBRID_OFFICE_NIGHT',
        department_code: 'DEP-CDHA',
        count: 4,
        shifts: [],
        coverage_matrix: [],
        staff_workload: [],
        audit: { total_violations: 0, item_violations: [] },
        optimization_metrics: {
          auto_backfilled_count: 0,
          excluded_unlicensed_count: 0,
          understaffed_slots: 0,
          compute_ms: 1.5
        }
      }
    });

    const { container } = renderWorkspace(<RosterStudioWorkspace />);
    fireEvent.click(screen.getByRole('button', { name: /Tự Động Xoay Kíp|Auto-Rotate/i }));

    await waitFor(() => {
      expect(screen.getByText(/DEP-CDHA/i)).toBeInTheDocument();
    });

    // Switch Auto-Rotate department dropdown to DEP-CDHA
    const selects = container.querySelectorAll('select');
    fireEvent.change(selects[0], { target: { value: 'DEP-CDHA' } });

    await waitFor(() => {
      expect(screen.getByTestId('hybrid-config-box')).toBeInTheDocument();
    });

    // Verify min_doctors=0, min_nurses=0, min_technicians=1 auto-applied
    const numInputs = Array.from(container.querySelectorAll('input[type="number"]')) as HTMLInputElement[];
    expect(numInputs[0].value).toBe('0');
    expect(numInputs[1].value).toBe('0');
    expect(numInputs[2].value).toBe('1');

    // Generate preview
    fireEvent.submit(container.querySelector('form')!);

    await waitFor(() => {
      expect(autoRotateSpy).toHaveBeenCalledTimes(1);
    });

    expect(autoRotateSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        department_code: 'DEP-CDHA',
        rotation_model: 'HYBRID_OFFICE_NIGHT',
        min_doctors: 0,
        min_nurses: 0,
        min_technicians: 1,
        hybrid_config: expect.objectContaining({
          night_slot_mode: 'NIGHT_1630_0730',
          weekend_24h: true,
          min_day_office: 1
        })
      })
    );
  });
});
