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

describe('RosterStudioWorkspace department filter -> staff_id sync', () => {
  beforeEach(() => {
    vi.clearAllMocks();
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
      { department_code: 'DEP-HSTC', name: 'Khoa Hồi Sức Tích Cực & Chống Độc (ICU)', status: 'ACTIVE' } as any
    ]);
    vi.spyOn(employeeApi, 'getAll').mockResolvedValue([
      {
        employee_code: 'EMP-HR-001',
        first_name: 'Văn K',
        last_name: 'Nguyễn',
        role: 'HR_MANAGER',
        department_code: 'DEP-KHTH'
      } as any,
      {
        employee_code: 'EMP-DOC-001',
        first_name: 'Văn B',
        last_name: 'Nguyễn',
        role: 'DEPARTMENT_HEAD',
        department_code: 'DEP-HSTC'
      } as any
    ]);
  });

  it('syncs batchForm.staff_id to EMP-DOC-001 when switching department filter to DEP-HSTC without manually re-selecting staff', async () => {
    const createBatchSpy = vi.spyOn(shiftApi, 'createBatch').mockResolvedValue({
      success: true,
      data: { created_count: 20, conflicts_count: 0 }
    });

    const { container } = renderWorkspace(<RosterStudioWorkspace />);

    fireEvent.click(screen.getByRole('button', { name: /Lịch Định Kỳ|Recurring Batch Schedule/i }));

    await waitFor(() => {
      expect(screen.getByText(/Nguyễn Văn B \(EMP-DOC-001\)/i)).toBeInTheDocument();
    });

    const selects = container.querySelectorAll('select');
    const deptSelect = selects[0];
    fireEvent.change(deptSelect, { target: { value: 'DEP-HSTC' } });

    await waitFor(() => {
      const updatedSelects = container.querySelectorAll('select');
      expect((updatedSelects[1] as HTMLSelectElement).value).toBe('EMP-DOC-001');
    });

    const form = container.querySelector('form')!;
    fireEvent.submit(form);

    await waitFor(() => {
      expect(createBatchSpy).toHaveBeenCalledTimes(1);
    });

    expect(createBatchSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        staff_id: 'EMP-DOC-001',
        department_code: 'DEP-HSTC'
      })
    );
  });
});
