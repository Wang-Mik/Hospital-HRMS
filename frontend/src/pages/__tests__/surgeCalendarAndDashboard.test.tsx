import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { Dashboard } from '../Dashboard';
import { ShiftRostering } from '../ShiftRostering';
import { useAuthStore } from '../../store/authStore';
import { shiftApi } from '../../api/shiftApi';
import { surgeDispatchApi } from '../../api/surgeDispatchApi';

vi.mock('../../api/taskApi', () => ({ taskApi: { getAll: vi.fn().mockResolvedValue([]) } }));
vi.mock('../../api/handoverApi', () => ({ handoverApi: { getAll: vi.fn().mockResolvedValue([]) } }));
vi.mock('../../api/leaveApi', () => ({
  leaveApi: {
    getBalances: vi.fn().mockResolvedValue([]),
    getRequests: vi.fn().mockResolvedValue([]),
    getAllRequests: vi.fn().mockResolvedValue([])
  }
}));
vi.mock('../../api/notificationApi', () => ({
  notificationApi: { getByStaffId: vi.fn().mockResolvedValue([]) }
}));
vi.mock('../../api/adminApi', () => ({
  adminApi: { getOverview: vi.fn().mockResolvedValue({ kpis: { total_employees: 27, total_departments: 8, pending_leaves: 0, expiring_licenses_30d: 0 } }) }
}));
vi.mock('../../api/departmentApi', () => ({
  departmentApi: { getAll: vi.fn().mockResolvedValue([{ department_code: 'DEP-HSTC', name: 'Khoa Hồi Sức Tích Cực' }]) }
}));
vi.mock('../../api/employeeApi', () => ({
  employeeApi: {
    getAll: vi.fn().mockResolvedValue([
      {
        employee_code: 'EMP-DOC-016',
        first_name: 'Minh Quân',
        last_name: 'Trịnh',
        role: 'DOCTOR',
        department_code: 'DEP-HSTC',
        specialty: 'Hồi sức'
      }
    ])
  }
}));

function renderPage(ui: React.ReactElement) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } }
  });
  return render(
    <MemoryRouter>
      <QueryClientProvider client={qc}>{ui}</QueryClientProvider>
    </MemoryRouter>
  );
}

describe('Surge Dispatch Shift Visibility across Dashboard & TKB dự trù', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    const today = new Date().toISOString().slice(0, 10);
    vi.spyOn(surgeDispatchApi, 'getActiveDispatches').mockResolvedValue([]);
    vi.spyOn(shiftApi, 'getDepartmentRosterDelegate').mockResolvedValue(null as any);
    vi.spyOn(shiftApi, 'getAll').mockResolvedValue([
      {
        id: 'SHF-REG-100',
        staff_id: 'EMP-DOC-016',
        staff_name: 'Trịnh Minh Quân',
        role: 'DOCTOR',
        department_code: 'DEP-HSTC',
        department_name: 'Khoa Hồi Sức Tích Cực',
        shift_type: 'MORNING',
        start_time: `${today} 07:00:00`,
        end_time: `${today} 14:00:00`,
        status: 'SCHEDULED',
        requires_handover: false
      },
      {
        id: 'SHF-SURGE-AAAA1111',
        staff_id: 'EMP-DOC-016',
        staff_name: 'Trịnh Minh Quân',
        role: 'DOCTOR',
        department_code: 'DEP-HSTC',
        department_name: 'Khoa Hồi Sức Tích Cực',
        shift_type: 'EMERGENCY_COVER',
        start_time: `${today} 14:30:00`,
        end_time: `${today} 18:30:00`,
        status: 'EMERGENCY_ACTIVE',
        requires_handover: false
      }
    ] as any);
  });

  it('Dashboard marks EMERGENCY_COVER / SHF-SURGE-* as Dispatch in Active Hospital Shifts', async () => {
    useAuthStore.setState({
      user: {
        id: '16',
        employee_code: 'EMP-DOC-016',
        name: 'BS. Trịnh Minh Quân',
        role: 'DOCTOR',
        department_code: 'DEP-HSTC'
      } as any,
      isAuthenticated: true
    });

    renderPage(<Dashboard />);

    await waitFor(() => {
      expect(screen.getByText(/Ca trực Bệnh viện Đang Hoạt động/i)).toBeInTheDocument();
      expect(screen.getAllByText(/^Dispatch$/i).length).toBeGreaterThanOrEqual(2);
      expect(screen.getByText(/14:30 - 18:30/)).toBeInTheDocument();
    });
  });

  it('ShiftRostering (TKB dự trù) hides surge dispatch shifts (SHF-SURGE-* / EMERGENCY_COVER) while keeping regular shifts', async () => {
    useAuthStore.setState({
      user: {
        id: '16',
        employee_code: 'EMP-DOC-016',
        name: 'BS. Trịnh Minh Quân',
        role: 'DOCTOR',
        department_code: 'DEP-HSTC'
      } as any,
      isAuthenticated: true
    });

    renderPage(<ShiftRostering />);

    await waitFor(() => {
      expect(screen.getByText(/07:00 - 14:00/)).toBeInTheDocument();
    });
    expect(screen.queryByText(/14:30 - 18:30/)).not.toBeInTheDocument();
  });
});
