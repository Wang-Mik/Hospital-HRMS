import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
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

describe('RosterStudioWorkspace Per-Shift Headcount Matrix', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    useAuthStore.setState({
      user: {
        id: '1',
        employee_code: 'EMP-HR-001',
        role: 'HR_MANAGER',
        department_code: 'DEP-EMERG',
        first_name: 'Quan',
        last_name: 'Tri'
      } as any
    });
    vi.spyOn(departmentApi, 'getAll').mockResolvedValue([
      { department_code: 'DEP-EMERG', name: 'Khoa Cấp Cứu', status: 'ACTIVE' } as any
    ]);
    vi.spyOn(employeeApi, 'getAll').mockResolvedValue([
      { employee_code: 'DOC-1', first_name: 'A', last_name: 'BS', role: 'DOCTOR', department_code: 'DEP-EMERG' } as any,
      { employee_code: 'DOC-2', first_name: 'B', last_name: 'BS', role: 'DOCTOR', department_code: 'DEP-EMERG' } as any,
      { employee_code: 'NUR-1', first_name: 'C', last_name: 'DD', role: 'NURSE', department_code: 'DEP-EMERG' } as any,
      { employee_code: 'NUR-2', first_name: 'D', last_name: 'DD', role: 'NURSE', department_code: 'DEP-EMERG' } as any
    ]);
  });

  it('toggles per-shift matrix, updates live totals, switches rows by model, and submits min_crew_by_shift', async () => {
    const autoRotateSpy = vi.spyOn(shiftApi, 'autoRotate').mockResolvedValue({
      success: true,
      data: {
        count: 0,
        shifts: [],
        rotation_model: '3CA_4KIP',
        department_code: 'DEP-EMERG',
        coverage_matrix: [],
        staff_workload: [],
        audit: { total_violations: 0 }
      }
    } as any);

    renderWorkspace(<RosterStudioWorkspace defaultDeptCode="DEP-EMERG" isModalMode={false} />);

    // Open Auto-Rotate tab
    const rotateTab = await screen.findByText(/Tự Động Xoay Kíp|Auto-Rotate/i);
    fireEvent.click(rotateTab);

    // Wait for employees to populate
    await waitFor(() => {
      expect(screen.getAllByText(/DOC-1/i).length).toBeGreaterThan(0);
    });

    // Matrix is hidden by default
    expect(screen.queryByTestId('per-shift-crew-matrix')).not.toBeInTheDocument();

    // Enable per-shift toggle
    const toggle = screen.getByLabelText(/Tùy chỉnh số người theo từng ca|Customize headcount per shift/i);
    fireEvent.click(toggle);

    // 3CA_4KIP shows 3 rows: MORNING, AFTERNOON, NIGHT
    const morningRow = screen.getByTestId('per-shift-row-MORNING');
    const afternoonRow = screen.getByTestId('per-shift-row-AFTERNOON');
    const nightRow = screen.getByTestId('per-shift-row-NIGHT');
    expect(morningRow).toBeInTheDocument();
    expect(afternoonRow).toBeInTheDocument();
    expect(nightRow).toBeInTheDocument();

    // Set Morning = 2 MD + 3 RN = 5, Afternoon = 1 MD + 2 RN = 3, Night = 1 MD + 1 RN = 2
    const morningInputs = within(morningRow).getAllByRole('spinbutton');
    fireEvent.change(morningInputs[0], { target: { value: '2' } });
    fireEvent.change(morningInputs[1], { target: { value: '3' } });

    const afternoonInputs = within(afternoonRow).getAllByRole('spinbutton');
    fireEvent.change(afternoonInputs[0], { target: { value: '1' } });
    fireEvent.change(afternoonInputs[1], { target: { value: '2' } });

    const nightInputs = within(nightRow).getAllByRole('spinbutton');
    fireEvent.change(nightInputs[0], { target: { value: '1' } });
    fireEvent.change(nightInputs[1], { target: { value: '1' } });

    expect(screen.getByTestId('per-shift-total-MORNING')).toHaveTextContent('5');
    expect(screen.getByTestId('per-shift-total-AFTERNOON')).toHaveTextContent('3');
    expect(screen.getByTestId('per-shift-total-NIGHT')).toHaveTextContent('2');

    // Submit preview and verify payload contains min_crew_by_shift
    const form = morningRow.closest('form')!;
    fireEvent.submit(form);

    await waitFor(() => {
      expect(autoRotateSpy).toHaveBeenCalledTimes(1);
    });
    expect(autoRotateSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        min_crew_by_shift: {
          MORNING: { DOCTOR: 2, NURSE: 3, TECHNICIAN: 0 },
          AFTERNOON: { DOCTOR: 1, NURSE: 2, TECHNICIAN: 0 },
          NIGHT: { DOCTOR: 1, NURSE: 1, TECHNICIAN: 0 }
        }
      })
    );

    // Return from preview view to the form before switching model
    const backBtn = await screen.findByRole('button', { name: /Quay Lại|Back/i });
    fireEvent.click(backBtn);

    // Switch to 2CA_3KIP -> only MORNING and NIGHT rows remain
    const model2CaBtn = screen.getByRole('button', { name: /2 Ca 3 Kíp|2 Shifts \/ 3 Teams/i });
    fireEvent.click(model2CaBtn);
    expect(screen.getByTestId('per-shift-row-MORNING')).toBeInTheDocument();
    expect(screen.queryByTestId('per-shift-row-AFTERNOON')).not.toBeInTheDocument();
    expect(screen.getByTestId('per-shift-row-NIGHT')).toBeInTheDocument();

    // Disable toggle -> matrix disappears and payload omits min_crew_by_shift
    const toggleAgain = screen.getByLabelText(/Tùy chỉnh số người theo từng ca|Customize headcount per shift/i);
    fireEvent.click(toggleAgain);
    expect(screen.queryByTestId('per-shift-crew-matrix')).not.toBeInTheDocument();

    fireEvent.submit(screen.getByRole('button', { name: /2 Ca 3 Kíp|2 Shifts \/ 3 Teams/i }).closest('form')!);
    await waitFor(() => {
      expect(autoRotateSpy).toHaveBeenCalledTimes(2);
    });
    expect(autoRotateSpy.mock.calls[1][0].min_crew_by_shift).toBeUndefined();
  });
});
