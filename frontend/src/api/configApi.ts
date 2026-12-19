import axiosClient from './axiosClient';

export interface HospitalPolicyConfig {
  id: string;
  standard_monthly_hours: number;
  default_base_hourly_rate: number;
  night_shift_multiplier: number;
  overtime_multiplier: number;
  social_insurance_rate: number;
  personal_tax_deduction: number;
  tax_rate: number;
  default_on_call_allowance: number;
  default_surge_allowance: number;
  default_surgery_allowance: number;
  kpi_bonus_grade_a: number;
  kpi_bonus_grade_b: number;
  kpi_bonus_grade_c: number;
  kpi_bonus_grade_d: number;
  late_threshold_minutes: number;
  early_leave_threshold_minutes: number;
  auto_approve_overrun_minutes: number;
  irregular_overrun_minutes: number;
  shift_match_window_hours: number;
  annual_ot_ceiling_hours: number;
  default_annual_leave_days: number;
  seniority_leave_step_years: number;
  license_expiry_warning_days: number;
  contract_expiry_warning_days: number;
  shift_templates?: Record<string, any> | null;
  qd73_allowance?: Record<string, any> | null;
  updated_at?: string;
}

export interface PayrollScopeOverride {
  id: string;
  department_code: string;
  role_code: string;
  base_hourly_rate: number | null;
  night_shift_multiplier: number | null;
  overtime_multiplier: number | null;
  on_call_allowance: number | null;
  surgery_allowance: number | null;
  hazard_allowance: number;
  kpi_bonus_multiplier: number;
  is_active: boolean | number;
  notes?: string | null;
  updated_at?: string;
}

export interface SeniorityTier {
  id: string;
  tier_name: string;
  min_years: number;
  max_years: number | null;
  hourly_rate_multiplier: number;
  monthly_seniority_allowance: number;
  extra_leave_days: number;
  is_active: boolean | number;
}

export interface KpiConfigRule {
  id: string;
  department_code: string;
  role_code: string;
  weight_discipline: number;
  weight_task_completion: number;
  weight_work_quality: number;
  weight_communication: number;
  weight_competence: number;
  weight_innovation: number;
  target_shifts: number;
  target_hours: number;
  grade_a_min: number;
  grade_b_min: number;
  grade_c_min: number;
  bonus_a_vnd: number;
  bonus_b_vnd: number;
  bonus_c_vnd: number;
  bonus_d_vnd: number;
  is_active: boolean | number;
}

export interface SurgePlaybookConfig {
  id: string;
  playbook_code: string;
  title_vi: string;
  title_en?: string | null;
  min_staff_extra: number;
  night_boost_ratio: number;
  max_daily_ot_hours: number;
  recommended_allowance_multiplier: number;
  is_active: boolean | number;
  notes?: string | null;
}

export interface AllSystemConfigs {
  policy: HospitalPolicyConfig;
  scope_overrides: PayrollScopeOverride[];
  seniority_tiers: SeniorityTier[];
  kpi_configs: KpiConfigRule[];
  surge_playbooks: SurgePlaybookConfig[];
}

export const configApi = {
  getAll: async (): Promise<AllSystemConfigs> => {
    const res = await axiosClient.get('/config/all');
    return res.data?.data;
  },

  getPolicy: async (): Promise<HospitalPolicyConfig> => {
    const res = await axiosClient.get('/config/policies');
    return res.data?.data;
  },

  updatePolicy: async (payload: Partial<HospitalPolicyConfig>): Promise<HospitalPolicyConfig> => {
    const res = await axiosClient.put('/config/policies', payload);
    return res.data?.data;
  },

  getPayrollScopes: async (): Promise<PayrollScopeOverride[]> => {
    const res = await axiosClient.get('/config/payroll/scopes');
    return res.data?.data || [];
  },

  upsertPayrollScope: async (payload: Partial<PayrollScopeOverride>): Promise<PayrollScopeOverride> => {
    const res = await axiosClient.put('/config/payroll/scopes', payload);
    return res.data?.data;
  },

  deletePayrollScope: async (id: string) => {
    const res = await axiosClient.delete(`/config/payroll/scopes/${id}`);
    return res.data;
  },

  getSeniorityTiers: async (): Promise<SeniorityTier[]> => {
    const res = await axiosClient.get('/config/seniority-tiers');
    return res.data?.data || [];
  },

  upsertSeniorityTier: async (payload: Partial<SeniorityTier>): Promise<SeniorityTier> => {
    if (payload.id) {
      const res = await axiosClient.put(`/config/seniority-tiers/${payload.id}`, payload);
      return res.data?.data;
    }
    const res = await axiosClient.post('/config/seniority-tiers', payload);
    return res.data?.data;
  },

  deleteSeniorityTier: async (id: string) => {
    const res = await axiosClient.delete(`/config/seniority-tiers/${id}`);
    return res.data;
  },

  getKpiConfigs: async (): Promise<KpiConfigRule[]> => {
    const res = await axiosClient.get('/config/kpi');
    return res.data?.data || [];
  },

  upsertKpiConfig: async (payload: Partial<KpiConfigRule>): Promise<KpiConfigRule> => {
    const res = await axiosClient.put('/config/kpi', payload);
    return res.data?.data;
  },

  deleteKpiConfig: async (id: string) => {
    const res = await axiosClient.delete(`/config/kpi/${id}`);
    return res.data;
  },

  getSurgePlaybooks: async (): Promise<SurgePlaybookConfig[]> => {
    const res = await axiosClient.get('/config/surge-playbooks');
    return res.data?.data || [];
  },

  updateSurgePlaybook: async (
    code: string,
    payload: Partial<SurgePlaybookConfig>
  ): Promise<SurgePlaybookConfig> => {
    const res = await axiosClient.put(`/config/surge-playbooks/${code}`, payload);
    return res.data?.data;
  }
};

export default configApi;
