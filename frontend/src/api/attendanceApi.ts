import axiosClient from './axiosClient';

export interface AttendanceDevice {
  id: string;
  device_code: string;
  device_name: string;
  location_name: string;
  department_code?: string | null;
  department_name?: string | null;
  clock_method: 'BIOMETRIC' | 'RFID_CARD' | 'KIOSK_TERMINAL' | 'MOBILE_GEOFENCE';
  is_active: boolean | number;
  notes?: string | null;
  total_punches?: number;
  created_at?: string;
  updated_at?: string;
}

export interface AttendanceAdjustment {
  id: string;
  attendance_id?: string | null;
  shift_id?: string | null;
  staff_id: string;
  staff_name?: string;
  department_code?: string;
  department_name?: string;
  device_id?: string | null;
  device_code?: string | null;
  device_location?: string | null;
  requested_clock_in: string;
  requested_clock_out?: string | null;
  adjustment_type: 'FIX_TIME' | 'MISSED_PUNCH' | 'EXCUSED_LATE';
  reason: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  reviewed_by?: string | null;
  reviewer_name?: string | null;
  reviewer_feedback?: string | null;
  reviewed_at?: string | null;
  synced_to_payroll?: boolean | number;
  created_at: string;
}

export const attendanceApi = {
  getAll: async (params?: { staff_id?: string; department_code?: string; status?: string }) => {
    const res = await axiosClient.get('/attendance', { params });
    return res.data?.data || [];
  },

  clockIn: async (payload: {
    staff_id: string;
    shift_id?: string | null;
    clock_in_method?: string;
    clock_in_time?: string;
    device_id?: string | null;
    device_code?: string | null;
    device_location?: string | null;
  }) => {
    const res = await axiosClient.post('/attendance/clock-in', payload);
    return res.data?.data;
  },

  clockOut: async (
    attendanceId: string,
    payload: {
      clock_out_time?: string;
      handover_notes?: string | null;
      is_overrun?: boolean;
      overrun_minutes?: number;
      overrun_reason?: string | null;
      clinical_case_ref?: string | null;
    }
  ) => {
    const res = await axiosClient.post(`/attendance/${attendanceId}/clock-out`, payload);
    return res.data?.data;
  },

  getDevices: async (params?: { department_code?: string; is_active?: string }): Promise<AttendanceDevice[]> => {
    const res = await axiosClient.get('/attendance/devices', { params });
    return res.data?.data || [];
  },

  createDevice: async (payload: Partial<AttendanceDevice>): Promise<AttendanceDevice> => {
    const res = await axiosClient.post('/attendance/devices', payload);
    return res.data?.data;
  },

  updateDevice: async (id: string, payload: Partial<AttendanceDevice>): Promise<AttendanceDevice> => {
    const res = await axiosClient.put(`/attendance/devices/${id}`, payload);
    return res.data?.data;
  },

  deleteDevice: async (id: string) => {
    const res = await axiosClient.delete(`/attendance/devices/${id}`);
    return res.data;
  },

  getAdjustments: async (params?: {
    staff_id?: string;
    status?: string;
    department_code?: string;
  }): Promise<AttendanceAdjustment[]> => {
    const res = await axiosClient.get('/attendance/adjustments', { params });
    return res.data?.data || [];
  },

  submitAdjustment: async (payload: {
    attendance_id?: string | null;
    shift_id?: string | null;
    staff_id?: string;
    device_id?: string | null;
    requested_clock_in: string;
    requested_clock_out?: string | null;
    adjustment_type: 'FIX_TIME' | 'MISSED_PUNCH' | 'EXCUSED_LATE';
    reason: string;
  }): Promise<AttendanceAdjustment> => {
    const res = await axiosClient.post('/attendance/adjustments', payload);
    return res.data?.data;
  },

  reviewAdjustment: async (
    id: string,
    payload: { status: 'APPROVED' | 'REJECTED'; reviewer_feedback: string }
  ): Promise<AttendanceAdjustment> => {
    const res = await axiosClient.patch(`/attendance/adjustments/${id}/review`, payload);
    return res.data?.data;
  }
};

export default attendanceApi;
