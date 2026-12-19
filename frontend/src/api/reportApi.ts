import axiosClient from './axiosClient';

export interface ReportFilterParams {
  month?: string;
  start_date?: string;
  end_date?: string;
  department_code?: string;
}

export const reportApi = {
  getIndividualReport: async (staffId: string, params?: ReportFilterParams) => {
    const res = await axiosClient.get(`/reports/individual/${staffId}`, { params });
    return res.data?.data;
  },

  getDepartmentReport: async (deptCode: string, params?: ReportFilterParams) => {
    const res = await axiosClient.get(`/reports/department/${deptCode || 'ALL'}`, { params });
    return res.data?.data;
  },

  getDiscrepanciesReport: async (params?: ReportFilterParams) => {
    const res = await axiosClient.get('/reports/discrepancies', { params });
    return res.data?.data;
  },

  getCommendationsDisciplinesReport: async (params?: ReportFilterParams) => {
    const res = await axiosClient.get('/reports/commendations-disciplines', { params });
    return res.data?.data;
  },

  getAttendanceDevicesReport: async () => {
    const res = await axiosClient.get('/reports/attendance-devices');
    return res.data?.data;
  }
};

export default reportApi;
