import axiosClient from './axiosClient';

export interface Department {
  id: number;
  department_code: string;
  name: string;
  description?: string;
  location?: string;
  status: 'ACTIVE' | 'INACTIVE';
  min_doctors_per_shift?: number;
  min_nurses_per_shift?: number;
  min_techs_per_shift?: number;
  default_rotation_model?: 'FIXED_3_SHIFTS' | 'HYBRID_24H' | 'DAY_OFFICE';
  hybrid_night_slot_mode?: 'ONE_PER_ROLE' | 'ROTATING_ON_CALL';
  weekend_24h_enabled?: boolean | number;
  min_day_office_staff?: number;
  created_at?: string;
  updated_at?: string;
}

export const departmentApi = {
  getAll: async (): Promise<Department[]> => {
    const res = await axiosClient.get('/departments');
    return res.data?.data || [];
  },

  getByCode: async (code: string): Promise<Department> => {
    const res = await axiosClient.get(`/departments/${code}`);
    return res.data?.data;
  },

  create: async (data: Partial<Department>): Promise<Department> => {
    const res = await axiosClient.post('/departments', data);
    return res.data?.data;
  },

  update: async (code: string, data: Partial<Department>): Promise<Department> => {
    const res = await axiosClient.put(`/departments/${code}`, data);
    return res.data?.data;
  }
};

export default departmentApi;
