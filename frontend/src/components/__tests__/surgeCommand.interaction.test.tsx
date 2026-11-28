import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ActiveSurgeAlertBanner } from '../ActiveSurgeAlertBanner';
import { SurgeDispatchModal } from '../SurgeDispatchModal';
import { useAuthStore } from '../../store/authStore';
import { surgeDispatchApi, SurgeDispatchSession } from '../../api/surgeDispatchApi';

vi.mock('../../api/axiosClient', () => ({
  default: {
    get: vi.fn().mockResolvedValue({
      data: {
        data: [
          { department_code: 'DEP-HSTC', name: 'Khoa Hồi Sức Tích Cực' },
          { department_code: 'DEP-NGOAI', name: 'Khoa Ngoại Tổng Hợp' }
        ]
      }
    }),
    post: vi.fn()
  }
}));

function renderWithQuery(ui: React.ReactElement) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } }
  });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

describe('Layer 2B: Frontend UI Interaction Tests (M2 Surge Command Center)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const mockSession: SurgeDispatchSession = {
    id: 'surge-ui-1',
    dispatch_id: 'surge-ui-1',
    department_code: 'DEP-HSTC',
    department_name: 'Khoa Hồi Sức Tích Cực',
    alert_level: 'CODE_RED',
    reason: 'Tai nạn hàng loạt cần tăng cường Hồi sức',
    status: 'IN_PROGRESS',
    selected_staff_id: 'EMP-DOC-002',
    responder_name: 'BS. Nguyễn Văn C',
    phone_contact: '0908123456',
    response_status: 'PENDING',
    estimated_arrival_minutes: 15,
    qd73_allowance: {
      legal_basis: 'QĐ 73/2011/QĐ-TTg',
      alert_level: 'CODE_RED',
      role_bucket: 'DOCTOR',
      estimated_allowance_vnd: 450000
    },
    created_at: new Date().toISOString()
  };

  it('UI-01: ActiveSurgeAlertBanner shows Live SLA Countdown, QĐ 73 badge, and 2-way self-respond buttons ONLY for dispatched responder', async () => {
    const selfRespondSpy = vi
      .spyOn(surgeDispatchApi, 'selfRespond')
      .mockResolvedValue({ ...mockSession, response_status: 'ACCEPTED' });

    // 1. Logged in as the dispatched responder (EMP-DOC-002)
    useAuthStore.setState({
      user: {
        id: '2',
        employee_code: 'EMP-DOC-002',
        role: 'DOCTOR',
        department_code: 'DEP-NOI'
      } as any,
      isAuthenticated: true
    });

    const { unmount } = renderWithQuery(
      <ActiveSurgeAlertBanner session={mockSession} onOpenCockpit={vi.fn()} />
    );

    expect(screen.getByText(/SLA còn/i)).toBeInTheDocument();
    expect(screen.getByText(/QĐ 73:/i)).toBeInTheDocument();
    const acceptBtn = screen.getByRole('button', { name: /Nhận lệnh \(15p\)/i });
    const rejectBtn = screen.getByRole('button', { name: /Từ chối \(Chuyển tầng\)/i });
    expect(acceptBtn).toBeInTheDocument();
    expect(rejectBtn).toBeInTheDocument();

    fireEvent.click(acceptBtn);
    await waitFor(() => {
      expect(selfRespondSpy).toHaveBeenCalledWith('surge-ui-1', { response: 'ACCEPTED_15M' });
    });

    unmount();

    // 2. Logged in as ANOTHER staff (EMP-DOC-003) -> 2-way buttons must NOT render
    useAuthStore.setState({
      user: {
        id: '3',
        employee_code: 'EMP-DOC-003',
        role: 'DOCTOR',
        department_code: 'DEP-NGOAI'
      } as any,
      isAuthenticated: true
    });

    renderWithQuery(<ActiveSurgeAlertBanner session={mockSession} onOpenCockpit={vi.fn()} />);
    expect(screen.queryByRole('button', { name: /Nhận lệnh \(15p\)/i })).not.toBeInTheDocument();
  });

  it('UI-02: SurgeDispatchModal renders 4 Playbooks, Donor-Dept Safety Shield, Team Builder tab & SLA Benchmark tab', async () => {
    useAuthStore.setState({
      user: {
        id: '1',
        employee_code: 'EMP-ADM-001',
        role: 'HOSPITAL_DIRECTOR',
        department_code: 'DEP-KHTH'
      } as any,
      isAuthenticated: true
    });

    vi.spyOn(surgeDispatchApi, 'getActiveDispatches').mockResolvedValue([]);
    vi.spyOn(surgeDispatchApi, 'getCandidates').mockResolvedValue({
      department_code: 'DEP-HSTC',
      total_eligible: 2,
      candidates: [
        {
          rank: 1,
          staff_id: 'EMP-DOC-003',
          full_name: 'BS. Trần Văn D',
          role: 'DOCTOR',
          job_title: 'Bác sĩ Ngoại',
          specialty: 'Ngoại Chấn Thương',
          phone_contact: '0909888777',
          license_number: 'CCHN-999',
          department_code: 'DEP-NGOAI',
          department_name: 'Khoa Ngoại Tổng Hợp',
          is_cross_department: true,
          has_on_call_today: true,
          priority_tier: 4,
          tier_code: 'T4_LAST_RESORT',
          tier_label: 'T4 - Dự phòng',
          is_overtime_cap: true,
          recent_surge_count_30d: 1,
          month_hours: 208,
          experience_years: 6,
          eta_minutes: 20,
          donor_impact: {
            is_cross_dept: true,
            risk_level: 'CRITICAL_SHORTAGE',
            affected_shift_time: '2026-11-29 07:00',
            remaining_same_role_count: 0,
            summary: 'Cảnh báo thiếu hụt khoa gốc'
          }
        }
      ],
      excluded_candidates: [],
      playbooks: [
        {
          id: 'CODE_RED_INTERNAL',
          name: 'Báo động Đỏ nội viện (Code Red)',
          alert_level: 'CODE_RED',
          scope: 'HOSPITAL_WIDE',
          sla_minutes: 10,
          team_spec: { DOCTOR: 2, NURSE: 2, TECHNICIAN: 0 },
          default_reason: 'BÁO ĐỘNG ĐỎ NỘI VIỆN'
        }
      ],
      rapid_response_team: {
        requested_crew: { DOCTOR: 1, NURSE: 1, TECHNICIAN: 0 },
        assembled_count: 1,
        requested_total: 2,
        is_complete: false,
        missing_roles: [{ role: 'NURSE', required: 1, assembled: 0, deficit: 1 }],
        team_readiness_eta_minutes: 20,
        donor_departments_used: ['DEP-NGOAI'],
        total_estimated_qd73_vnd: 450000,
        members: [
          {
            rank: 1,
            staff_id: 'EMP-DOC-003',
            full_name: 'BS. Trần Văn D',
            role: 'DOCTOR',
            job_title: 'Bác sĩ Ngoại',
            specialty: 'Ngoại Chấn Thương',
            phone_contact: '0909888777',
            license_number: 'CCHN-999',
            department_code: 'DEP-NGOAI',
            department_name: 'Khoa Ngoại Tổng Hợp',
            is_cross_department: true,
            priority_tier: 4,
            tier_label: 'T4 - Dự phòng',
            is_overtime_cap: true,
            month_hours: 208,
            eta_minutes: 20,
            assigned_role_bucket: 'DOCTOR',
            estimated_allowance_vnd: 450000
          }
        ]
      },
      benchmark: {
        sample_size: 3,
        naive_phone_tree: {
          cchn_violations: 1,
          leave_violations: 1,
          on_shift_collisions: 1,
          rest_24h_violations: 0,
          busy_surge_collisions: 0,
          avg_month_hours: 172,
          total_unsafe_calls: 3
        },
        clinical_priority_engine: {
          cchn_violations: 0,
          leave_violations: 0,
          on_shift_collisions: 0,
          rest_24h_violations: 0,
          busy_surge_collisions: 0,
          donor_critical_hits: 1,
          avg_month_hours: 112
        },
        improvements: {
          unsafe_calls_prevented: 3,
          excluded_total: 3
        }
      }
    });
    vi.spyOn(surgeDispatchApi, 'getAnalytics').mockResolvedValue({
      total_sessions: 5,
      active_count: 1,
      resolved_count: 4,
      accepted_count: 4,
      sla_met_count: 4,
      sla_compliance_pct: 100,
      avg_response_minutes: 11.5,
      cross_dept_escalations: 2,
      total_estimated_qd73_vnd: 1500000,
      recent_sessions: []
    });

    renderWithQuery(
      <SurgeDispatchModal show={true} onHide={vi.fn()} departmentCode="DEP-HSTC" />
    );

    // Verify Playbook, Donor Shield, compact >200h tag, Tier pill, and ZERO 100-point/reliability text
    await waitFor(() => {
      expect(screen.getByText(/Báo động Đỏ nội viện \(Code Red\)/i)).toBeInTheDocument();
      expect(screen.getByText(/Thiếu hụt khoa gốc/i)).toBeInTheDocument();
      expect(screen.getByText(/Vượt trần 200h/i)).toBeInTheDocument();
      expect(screen.getAllByText(/T4 - Dự phòng/i).length).toBeGreaterThanOrEqual(1);
      expect(screen.queryByText(/\/100/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/Tin cậy/i)).not.toBeInTheDocument();
    });

    // Expand objective ranking rationale on demand
    fireEvent.click(screen.getByRole('button', { name: /Lý do xếp hạng/i }));
    await waitFor(() => {
      expect(screen.getByText(/1\. Cổng an toàn/i)).toBeInTheDocument();
      expect(screen.getByText(/3\. Luân phiên & Tải/i)).toBeInTheDocument();
    });

    // Switch to Team Builder tab
    fireEvent.click(screen.getByRole('button', { name: /Kíp đa vai trò/i }));
    await waitFor(() => {
      expect(screen.getByText(/Tổ hợp kíp: 1\/2 thành viên/i)).toBeInTheDocument();
      expect(screen.getByText(/ETA ~20p/i)).toBeInTheDocument();
    });

    // Switch to SLA Analytics & Benchmark tab
    fireEvent.click(screen.getByRole('button', { name: /Thống kê & Đối chứng/i }));
    await waitFor(() => {
      expect(screen.getByText(/Đối chứng trên tập nhân sự hiện tại/i)).toBeInTheDocument();
      expect(screen.getByText(/172h/i)).toBeInTheDocument();
      expect(screen.getByText(/112h/i)).toBeInTheDocument();
      expect(screen.getByText(/0 \(An toàn 100%\)/i)).toBeInTheDocument();
    });
  });
});
