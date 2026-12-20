import axiosClient from './axiosClient';

export type AlertLevel =
  | 'LEVEL_1_SURGE'
  | 'LEVEL_2_SURGE'
  | 'LEVEL_2_DISASTER'
  | 'LEVEL_3_SURGE'
  | 'CODE_RED';

export type SurgeResponseStatus =
  | 'PENDING'
  | 'ACCEPTED'
  | 'ACCEPTED_15M'
  | 'ACCEPTED_30M'
  | 'UNREACHABLE'
  | 'REJECTED'
  | 'AUTO_EXPIRED';

export type CallOutcome =
  | 'ACCEPTED_15M'
  | 'ACCEPTED_30M'
  | 'UNREACHABLE'
  | 'REJECTED';

export interface DonorImpactInfo {
  is_cross_dept: boolean;
  risk_level: 'SAFE' | 'CAUTION' | 'CRITICAL_SHORTAGE';
  affected_shift_time: string | null;
  remaining_same_role_count: number | null;
  summary: string;
}

export interface SurgePlaybook {
  id: string;
  name: string;
  alert_level: AlertLevel;
  scope: string;
  sla_minutes: number;
  team_spec: { DOCTOR: number; NURSE: number; TECHNICIAN: number };
  default_reason: string;
}

export interface RapidResponseTeam {
  requested_crew: { DOCTOR: number; NURSE: number; TECHNICIAN: number };
  assembled_count: number;
  requested_total: number;
  is_complete: boolean;
  missing_roles: Array<{ role: string; required: number; assembled: number; deficit: number }>;
  team_readiness_eta_minutes: number;
  donor_departments_used: string[];
  total_estimated_qd73_vnd: number;
  members: Array<SurgeCandidate & { assigned_role_bucket: string; estimated_allowance_vnd: number }>;
}

export interface SurgeBenchmark {
  sample_size: number;
  naive_phone_tree: {
    cchn_violations: number;
    leave_violations: number;
    on_shift_collisions: number;
    rest_24h_violations: number;
    busy_surge_collisions: number;
    overtime_cap_hits?: number;
    avg_month_hours: number;
    total_unsafe_calls: number;
  };
  clinical_priority_engine: {
    cchn_violations: number;
    leave_violations: number;
    on_shift_collisions: number;
    rest_24h_violations: number;
    busy_surge_collisions: number;
    donor_critical_hits: number;
    overtime_cap_hits?: number;
    avg_month_hours: number;
  };
  improvements: {
    unsafe_calls_prevented: number;
    excluded_total: number;
  };
}

export interface SurgeAnalytics {
  total_sessions: number;
  active_count: number;
  resolved_count: number;
  accepted_count: number;
  sla_met_count: number;
  sla_compliance_pct: number;
  avg_response_minutes: number;
  cross_dept_escalations: number;
  total_estimated_qd73_vnd: number;
  recent_sessions: Array<{
    id: string;
    department_code: string;
    alert_level: string;
    selected_staff_id: string;
    response_status: string;
    status: string;
    estimated_arrival_minutes: number;
    actual_response_minutes: number | null;
    sla_met: boolean | null;
    created_at: string;
  }>;
}

export interface CandidateRankingCriteria {
  priority_tier: 1 | 2 | 3 | 4;
  tier_code: string;
  tier_label: string;
  is_overtime_cap: boolean;
  is_donor_critical: boolean;
  demotion_reasons?: string[];
  dept_affinity_rank?: number;
  dept_affinity_label?: string;
  recent_surge_count_30d: number;
  month_hours: number;
  experience_years: number;
  has_on_call: boolean;
  is_cross_dept: boolean;
  justification?: string;
}

export interface SurgeCandidate {
  rank: number;
  rank_order?: number;
  staff_id: string;
  first_name?: string;
  last_name?: string;
  full_name: string;
  staff_name?: string;
  clinical_title_prefix?: string;
  highest_degree_level?: string | null;
  role: string;
  job_title: string;
  specialty: string;
  phone_contact: string;
  license_number: string;
  license_status?: string;
  department_code?: string;
  department_name?: string;
  is_cross_department?: boolean;
  has_on_call_today?: boolean;
  priority_tier?: 1 | 2 | 3 | 4;
  tier_code?: string;
  tier_label?: string;
  is_overtime_cap?: boolean;
  dept_affinity_rank?: number;
  dept_affinity_label?: string;
  recent_surge_count_30d?: number;
  month_hours?: number;
  experience_years?: number;
  eta_minutes: number;
  estimated_arrival_minutes?: number;
  ranking_criteria?: CandidateRankingCriteria;
  donor_impact?: DonorImpactInfo;
  attempted?: boolean;
  call_status?: string;
  call_timestamp?: string;
  call_note?: string;
}

export interface ExcludedSurgeCandidate {
  staff_id: string;
  staff_name: string;
  full_name?: string;
  role: string;
  specialty?: string;
  phone?: string;
  gate_code?: string;
  exclusion_reason: string;
}

export interface SurgeCandidateResponse {
  department_code: string;
  target_date?: string;
  evaluation_time?: string;
  total_eligible: number;
  candidates: SurgeCandidate[];
  top_candidates?: SurgeCandidate[];
  excluded_candidates?: ExcludedSurgeCandidate[];
  playbooks?: SurgePlaybook[];
  rapid_response_team?: RapidResponseTeam;
  benchmark?: SurgeBenchmark;
}

export interface CreateSurgeDispatchPayload {
  department_code: string;
  alert_level: AlertLevel;
  reason: string;
  clinical_notes?: string;
  required_count?: number;
  staff_type?: 'DOCTOR' | 'NURSE' | 'TECHNICIAN' | 'ANY' | 'ALL';
  required_role?: string;
  selected_candidate_id?: string;
  selected_staff_id?: string;
  team_member_ids?: string[];
}

export interface SurgeDispatchSession {
  id?: string;
  dispatch_id: string;
  department_code: string;
  department_name?: string;
  alert_level: AlertLevel;
  reason: string;
  clinical_notes?: string;
  status: 'IN_PROGRESS' | 'RESOLVED' | 'CANCELLED';
  selected_staff_id?: string;
  responder_name?: string;
  responder_role?: string;
  responder_specialty?: string;
  clinical_title_prefix?: string;
  highest_degree_level?: string | null;
  phone_contact?: string;
  priority_tier?: 1 | 2 | 3 | 4;
  tier_code?: string;
  tier_label?: string;
  ranking_criteria?: CandidateRankingCriteria;
  response_status: SurgeResponseStatus;
  estimated_arrival_minutes?: number;
  acknowledged_at?: string;
  actual_clock_in_time?: string;
  coordinator_notes?: string;
  rejection_reason?: string;
  candidates_snapshot?: SurgeCandidate[];
  active_responders?: SurgeCandidate[];
  call_timeline?: Array<{
    staff_id: string;
    staff_name: string;
    role?: string;
    call_status: string;
    timestamp?: string;
    note?: string;
  }>;
  qd73_allowance?: {
    legal_basis: string;
    alert_level: string;
    role_bucket: string;
    estimated_allowance_vnd: number;
  };
  initiated_by?: string;
  initiator_name?: string;
  initiator_role?: string;
  resolved_by?: string;
  resolver_name?: string;
  created_at: string;
  resolved_at?: string;
  resolution_notes?: string;
}

export interface LogCallPayload {
  call_outcome: CallOutcome;
  call_result?: CallOutcome;
  target_staff_id?: string;
  staff_id?: string;
  note?: string;
  coordinator_notes?: string;
}

export interface ResolveSurgeDispatchPayload {
  resolution_notes?: string;
}

export const surgeDispatchApi = {
  /**
   * Scan and rank available on-call clinical candidates in real-time
   */
  getCandidates: async (
    departmentCode: string,
    staffType?: string,
    alertLevel?: AlertLevel,
    teamSpec?: { DOCTOR?: number; NURSE?: number; TECHNICIAN?: number }
  ): Promise<SurgeCandidateResponse> => {
    const params: Record<string, string> = {};
    if (staffType) {
      params.staff_type = staffType;
      params.required_role = staffType;
    }
    if (alertLevel) {
      params.alert_level = alertLevel;
    }
    if (teamSpec?.DOCTOR !== undefined) params.req_doctors = String(teamSpec.DOCTOR);
    if (teamSpec?.NURSE !== undefined) params.req_nurses = String(teamSpec.NURSE);
    if (teamSpec?.TECHNICIAN !== undefined) params.req_technicians = String(teamSpec.TECHNICIAN);
    const res = await axiosClient.get(
      `/surge-dispatches/candidates/${encodeURIComponent(departmentCode)}`,
      {
        params: Object.keys(params).length > 0 ? params : undefined
      }
    );
    return res.data?.data;
  },

  getAnalytics: async (departmentCode?: string): Promise<SurgeAnalytics> => {
    const res = await axiosClient.get('/surge-dispatches/analytics', {
      params: departmentCode && departmentCode !== 'ALL' ? { department_code: departmentCode } : undefined
    });
    return res.data?.data;
  },

  selfRespond: async (
    dispatchId: string,
    payload: { response: 'ACCEPTED_15M' | 'ACCEPTED_30M' | 'REJECTED'; note?: string }
  ): Promise<SurgeDispatchSession> => {
    const res = await axiosClient.post(
      `/surge-dispatches/${encodeURIComponent(dispatchId)}/self-respond`,
      payload
    );
    return res.data?.data;
  },

  escalateDispatch: async (
    dispatchId: string,
    payload?: {
      target_alert_level?: 'LEVEL_2_DISASTER' | 'CODE_RED';
      reason?: string;
      additional_staff_ids?: string[];
    }
  ): Promise<{ escalated: boolean; message: string; data: SurgeDispatchSession }> => {
    const res = await axiosClient.post(
      `/surge-dispatches/${encodeURIComponent(dispatchId)}/escalate`,
      payload || { target_alert_level: 'LEVEL_2_DISASTER' }
    );
    return res.data;
  },

  /**
   * Initiate an emergency surge dispatch session
   */
  createDispatch: async (payload: CreateSurgeDispatchPayload): Promise<SurgeDispatchSession> => {
    const res = await axiosClient.post('/surge-dispatches', {
      ...payload,
      selected_staff_id: payload.selected_staff_id || payload.selected_candidate_id,
      required_role: payload.required_role || payload.staff_type
    });
    return res.data?.data;
  },

  /**
   * Fetch currently active surge dispatch sessions
   */
  getActiveDispatches: async (departmentCode?: string): Promise<SurgeDispatchSession[]> => {
    const res = await axiosClient.get('/surge-dispatches/active', {
      params: departmentCode ? { department_code: departmentCode } : undefined
    });
    return res.data?.data || [];
  },

  /**
   * Fetch historical surge dispatch sessions (per incident) with optional filters
   */
  getDispatchHistory: async (params?: {
    department_code?: string;
    month?: string;
    status?: string;
    alert_level?: string;
    limit?: number;
  }): Promise<SurgeDispatchSession[]> => {
    const res = await axiosClient.get('/surge-dispatches/history', {
      params: params && Object.keys(params).length > 0 ? params : undefined
    });
    return res.data?.data || [];
  },

  /**
   * Log click-to-call response outcome with auto-fallback promotion if unreachable
   */
  logCallResult: async (dispatchId: string, payload: LogCallPayload): Promise<SurgeDispatchSession> => {
    const res = await axiosClient.post(`/surge-dispatches/${encodeURIComponent(dispatchId)}/log-call`, {
      ...payload,
      call_result: payload.call_result || payload.call_outcome,
      note: payload.note || payload.coordinator_notes
    });
    return res.data?.data;
  },

  /**
   * Close and resolve an active emergency surge dispatch session
   */
  resolveDispatch: async (dispatchId: string, payload?: ResolveSurgeDispatchPayload): Promise<SurgeDispatchSession> => {
    const res = await axiosClient.post(`/surge-dispatches/${encodeURIComponent(dispatchId)}/resolve`, payload || {});
    return res.data?.data;
  }
};

export default surgeDispatchApi;
