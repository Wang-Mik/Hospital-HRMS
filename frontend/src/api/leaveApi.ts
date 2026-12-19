import axiosClient from './axiosClient';

export const leaveApi = {
  getBalances: async (staffId: string, year: number = new Date().getFullYear()) => {
    const res = await axiosClient.get(`/leave/balances/${staffId}/${year}`);
    return res.data?.data || [];
  },

  getRequests: async (staffId: string) => {
    const res = await axiosClient.get(`/leave/${staffId}`);
    return res.data?.data || [];
  },

  getAllRequests: async (filters?: { status?: string; leave_type?: string; department_code?: string; staff_id?: string }) => {
    const res = await axiosClient.get('/leave', { params: filters });
    return res.data?.data || [];
  },

  getCoverageCases: async (department_code?: string) => {
    const res = await axiosClient.get('/leave/coverage-cases', { params: { department_code } });
    return res.data?.data || [];
  },

  getCoverageCandidates: async (caseId: string) => {
    const res = await axiosClient.get(`/leave/coverage-cases/${caseId}/candidates`);
    return res.data?.data || { candidates: [] };
  },

  assignCoverage: async (caseId: string, staff_id: string) => {
    const res = await axiosClient.post(`/leave/coverage-cases/${caseId}/assign`, { staff_id });
    return res.data?.data;
  },

  updateRequestStatus: async (id: string, status: 'PENDING' | 'DEPT_APPROVED' | 'APPROVED' | 'REJECTED') => {
    const res = await axiosClient.patch(`/leave/requests/${id}/status`, { status });
    return res.data?.data;
  },

  submitRequest: async (data: {
    staff_id: string;
    start_date: string;
    end_date: string;
    leave_type: string;
    day_part?: 'FULL' | 'FIRST_HALF' | 'SECOND_HALF';
    days_requested?: number;
    supporting_data?: Record<string, unknown>;
    reason?: string;
  }) => {
    const res = await axiosClient.post('/leave', data);
    return res.data?.data;
  },

  setBalance: async (data: {
    staff_id: string;
    accrual_year: number;
    leave_type: string;
    total_days: number;
    used_days?: number;
  }) => {
    const res = await axiosClient.post('/leave-balances', data);
    return res.data?.data;
  }
};

export default leaveApi;
