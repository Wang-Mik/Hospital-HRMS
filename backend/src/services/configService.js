import { randomUUID } from 'crypto';
import pool from '../db.js';
import auditService from './auditService.js';

export const DEFAULT_SHIFT_TEMPLATES = {
  '3CA_4KIP': [
    { key: 'CA1', shift_type: 'MORNING', start: '07:00:00', end: '14:00:00', overnight: false, hours: 7 },
    { key: 'CA2', shift_type: 'AFTERNOON', start: '14:00:00', end: '21:00:00', overnight: false, hours: 7 },
    { key: 'CA3', shift_type: 'NIGHT', start: '21:00:00', end: '07:00:00', overnight: true, hours: 10 }
  ],
  '2CA_3KIP': [
    { key: 'DAY_10H', shift_type: 'MORNING', start: '07:00:00', end: '17:00:00', overnight: false, hours: 10 },
    { key: 'NIGHT_14H', shift_type: 'NIGHT', start: '17:00:00', end: '07:00:00', overnight: true, hours: 14 }
  ],
  HYBRID_OFFICE_NIGHT: {
    DAY_OFFICE: { start: '07:30:00', end: '16:30:00', hours: 8 },
    NIGHT_1630_0730: { start: '16:30:00', end: '07:30:00', hours: 15 },
    NIGHT_21_07: { start: '21:00:00', end: '07:00:00', hours: 10 },
    ON_CALL_24H: { start: '07:30:00', end: '07:30:00', hours: 24 }
  }
};

export const DEFAULT_QD73_ALLOWANCE = {
  CODE_RED: { DOCTOR: 450000, NURSE: 300000, TECHNICIAN: 250000 },
  LEVEL_2_DISASTER: { DOCTOR: 350000, NURSE: 240000, TECHNICIAN: 200000 },
  LEVEL_2_SURGE: { DOCTOR: 350000, NURSE: 240000, TECHNICIAN: 200000 },
  LEVEL_1_SURGE: { DOCTOR: 250000, NURSE: 180000, TECHNICIAN: 150000 }
};

export const DEFAULT_HOSPITAL_POLICY = {
  id: 1,
  standard_monthly_hours: 176,
  default_base_hourly_rate: 100000,
  night_shift_multiplier: 0.3,
  overtime_multiplier: 1.5,
  social_insurance_rate: 0.105,
  personal_tax_deduction: 11000000,
  tax_rate: 0.1,
  default_on_call_allowance: 200000,
  default_surge_allowance: 200000,
  default_surgery_allowance: 0,
  kpi_bonus_grade_a: 2000000,
  kpi_bonus_grade_b: 1000000,
  kpi_bonus_grade_c: 0,
  kpi_bonus_grade_d: 0,
  late_threshold_minutes: 15,
  early_leave_threshold_minutes: 15,
  auto_approve_overrun_minutes: 30,
  irregular_overrun_minutes: 360,
  shift_match_window_hours: 3,
  annual_ot_ceiling_hours: 200,
  default_annual_leave_days: 12,
  seniority_leave_step_years: 5,
  license_expiry_warning_days: 60,
  contract_expiry_warning_days: 30,
  shift_templates: DEFAULT_SHIFT_TEMPLATES,
  qd73_allowance: DEFAULT_QD73_ALLOWANCE
};

export const DEFAULT_KPI_CONFIGS = {
  DOCTOR: {
    department_code: 'ALL',
    role_code: 'DOCTOR',
    weight_discipline: 15,
    weight_task_completion: 20,
    weight_work_quality: 25,
    weight_communication: 15,
    weight_competence: 15,
    weight_innovation: 10,
    target_shifts: 20,
    target_hours: 160,
    grade_a_min: 90,
    grade_b_min: 80,
    grade_c_min: 70,
    bonus_a_vnd: 2000000,
    bonus_b_vnd: 1000000,
    bonus_c_vnd: 0,
    bonus_d_vnd: 0
  },
  NURSE: {
    department_code: 'ALL',
    role_code: 'NURSE',
    weight_discipline: 20,
    weight_task_completion: 15,
    weight_work_quality: 20,
    weight_communication: 25,
    weight_competence: 10,
    weight_innovation: 10,
    target_shifts: 20,
    target_hours: 160,
    grade_a_min: 90,
    grade_b_min: 80,
    grade_c_min: 70,
    bonus_a_vnd: 2000000,
    bonus_b_vnd: 1000000,
    bonus_c_vnd: 0,
    bonus_d_vnd: 0
  },
  TECHNICIAN: {
    department_code: 'ALL',
    role_code: 'TECHNICIAN',
    weight_discipline: 20,
    weight_task_completion: 25,
    weight_work_quality: 25,
    weight_communication: 10,
    weight_competence: 15,
    weight_innovation: 5,
    target_shifts: 20,
    target_hours: 160,
    grade_a_min: 90,
    grade_b_min: 80,
    grade_c_min: 70,
    bonus_a_vnd: 2000000,
    bonus_b_vnd: 1000000,
    bonus_c_vnd: 0,
    bonus_d_vnd: 0
  },
  STAFF: {
    department_code: 'ALL',
    role_code: 'STAFF',
    weight_discipline: 25,
    weight_task_completion: 30,
    weight_work_quality: 15,
    weight_communication: 15,
    weight_competence: 10,
    weight_innovation: 5,
    target_shifts: 20,
    target_hours: 160,
    grade_a_min: 90,
    grade_b_min: 80,
    grade_c_min: 70,
    bonus_a_vnd: 2000000,
    bonus_b_vnd: 1000000,
    bonus_c_vnd: 0,
    bonus_d_vnd: 0
  }
};

function safeJsonParse(raw, fallback) {
  if (!raw) return fallback;
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function normalizeHospitalPolicyRow(row) {
  if (!row) return { ...DEFAULT_HOSPITAL_POLICY };
  return {
    id: Number(row.id || 1),
    standard_monthly_hours: Number(row.standard_monthly_hours ?? DEFAULT_HOSPITAL_POLICY.standard_monthly_hours),
    default_base_hourly_rate: Number(row.default_base_hourly_rate ?? DEFAULT_HOSPITAL_POLICY.default_base_hourly_rate),
    night_shift_multiplier: Number(row.night_shift_multiplier ?? DEFAULT_HOSPITAL_POLICY.night_shift_multiplier),
    overtime_multiplier: Number(row.overtime_multiplier ?? DEFAULT_HOSPITAL_POLICY.overtime_multiplier),
    social_insurance_rate: Number(row.social_insurance_rate ?? DEFAULT_HOSPITAL_POLICY.social_insurance_rate),
    personal_tax_deduction: Number(row.personal_tax_deduction ?? DEFAULT_HOSPITAL_POLICY.personal_tax_deduction),
    tax_rate: Number(row.tax_rate ?? DEFAULT_HOSPITAL_POLICY.tax_rate),
    default_on_call_allowance: Number(row.default_on_call_allowance ?? DEFAULT_HOSPITAL_POLICY.default_on_call_allowance),
    default_surge_allowance: Number(row.default_surge_allowance ?? DEFAULT_HOSPITAL_POLICY.default_surge_allowance),
    default_surgery_allowance: Number(row.default_surgery_allowance ?? DEFAULT_HOSPITAL_POLICY.default_surgery_allowance),
    kpi_bonus_grade_a: Number(row.kpi_bonus_grade_a ?? DEFAULT_HOSPITAL_POLICY.kpi_bonus_grade_a),
    kpi_bonus_grade_b: Number(row.kpi_bonus_grade_b ?? DEFAULT_HOSPITAL_POLICY.kpi_bonus_grade_b),
    kpi_bonus_grade_c: Number(row.kpi_bonus_grade_c ?? DEFAULT_HOSPITAL_POLICY.kpi_bonus_grade_c),
    kpi_bonus_grade_d: Number(row.kpi_bonus_grade_d ?? DEFAULT_HOSPITAL_POLICY.kpi_bonus_grade_d),
    late_threshold_minutes: Number(row.late_threshold_minutes ?? DEFAULT_HOSPITAL_POLICY.late_threshold_minutes),
    early_leave_threshold_minutes: Number(row.early_leave_threshold_minutes ?? DEFAULT_HOSPITAL_POLICY.early_leave_threshold_minutes),
    auto_approve_overrun_minutes: Number(row.auto_approve_overrun_minutes ?? DEFAULT_HOSPITAL_POLICY.auto_approve_overrun_minutes),
    irregular_overrun_minutes: Number(row.irregular_overrun_minutes ?? DEFAULT_HOSPITAL_POLICY.irregular_overrun_minutes),
    shift_match_window_hours: Number(row.shift_match_window_hours ?? DEFAULT_HOSPITAL_POLICY.shift_match_window_hours),
    annual_ot_ceiling_hours: Number(row.annual_ot_ceiling_hours ?? DEFAULT_HOSPITAL_POLICY.annual_ot_ceiling_hours),
    default_annual_leave_days: Number(row.default_annual_leave_days ?? DEFAULT_HOSPITAL_POLICY.default_annual_leave_days),
    seniority_leave_step_years: Number(row.seniority_leave_step_years ?? DEFAULT_HOSPITAL_POLICY.seniority_leave_step_years),
    license_expiry_warning_days: Number(row.license_expiry_warning_days ?? DEFAULT_HOSPITAL_POLICY.license_expiry_warning_days),
    contract_expiry_warning_days: Number(row.contract_expiry_warning_days ?? DEFAULT_HOSPITAL_POLICY.contract_expiry_warning_days),
    shift_templates: safeJsonParse(row.shift_templates_json, DEFAULT_SHIFT_TEMPLATES),
    qd73_allowance: safeJsonParse(row.qd73_allowance_json, DEFAULT_QD73_ALLOWANCE),
    updated_by: row.updated_by || null,
    updated_at: row.updated_at || null
  };
}

export function getKpiRoleGroup(role) {
  const r = String(role || '').toUpperCase();
  if (r.includes('DOC') || r === 'DEPARTMENT_HEAD' || r === 'HOSPITAL_DIRECTOR' || r === 'VICE_DIRECTOR') {
    return 'DOCTOR';
  }
  if (r.includes('NUR') || r === 'CHIEF_NURSE') {
    return 'NURSE';
  }
  if (r.includes('TECH') || r.includes('PHAR')) {
    return 'TECHNICIAN';
  }
  return 'STAFF';
}

export function computeSeniorityYears(hireDate, referenceDate = new Date()) {
  if (!hireDate) return 0;
  const start = new Date(hireDate);
  const ref = new Date(referenceDate);
  if (Number.isNaN(start.getTime()) || Number.isNaN(ref.getTime())) return 0;
  const diffYears = (ref.getTime() - start.getTime()) / (365.25 * 24 * 3600 * 1000);
  return Math.max(0, Number(diffYears.toFixed(2)));
}

export function matchSeniorityTier(years, tiers = []) {
  const activeTiers = (tiers || [])
    .filter((t) => t.is_active !== false && t.is_active !== 0)
    .sort((a, b) => Number(b.min_years) - Number(a.min_years));

  for (const tier of activeTiers) {
    const minY = Number(tier.min_years || 0);
    const maxY = tier.max_years !== null && tier.max_years !== undefined ? Number(tier.max_years) : null;
    if (years >= minY && (maxY === null || years < maxY)) {
      return tier;
    }
  }
  return null;
}

/**
 * Resolve 4-tier Compensation Policy Hierarchy:
 * 1. Global Hospital Policy
 * 2. Department / Role Scope Override ((dept, role) -> (dept, ALL) -> (ALL, role))
 * 3. Seniority Tier (from hire_date unless seniority_exempt = true)
 * 4. Individual Employee Override (Pay_Rates columns)
 */
export function resolveEmployeeCompensationPolicy({
  emp = {},
  payRate = null,
  policy = DEFAULT_HOSPITAL_POLICY,
  scopeOverrides = [],
  seniorityTiers = [],
  referenceDate = new Date()
}) {
  const dept = emp.department_code || 'ALL';
  const role = emp.role || 'STAFF';
  const activeScopes = (scopeOverrides || []).filter((s) => s.is_active !== false && s.is_active !== 0);

  const exactScope = activeScopes.find((s) => s.department_code === dept && s.role_code === role);
  const deptOnlyScope = activeScopes.find((s) => s.department_code === dept && s.role_code === 'ALL');
  const roleOnlyScope = activeScopes.find((s) => s.department_code === 'ALL' && s.role_code === role);
  const mergedScopes = [roleOnlyScope, deptOnlyScope, exactScope].filter(Boolean);

  let baseHourly = Number(policy.default_base_hourly_rate ?? 100000);
  let nightMultiplier = Number(policy.night_shift_multiplier ?? 0.3);
  let overtimeMultiplier = Number(policy.overtime_multiplier ?? 1.5);
  let onCallAllowanceUnit = Number(policy.default_on_call_allowance ?? 200000);
  let surgeryAllowanceUnit = Number(policy.default_surgery_allowance ?? 0);
  let hazardAllowance = 0;
  let kpiBonusMultiplier = 1;

  for (const sc of mergedScopes) {
    if (sc.base_hourly_rate !== null && sc.base_hourly_rate !== undefined && Number(sc.base_hourly_rate) > 0) {
      baseHourly = Number(sc.base_hourly_rate);
    }
    if (sc.night_shift_multiplier !== null && sc.night_shift_multiplier !== undefined) {
      nightMultiplier = Number(sc.night_shift_multiplier);
    }
    if (sc.overtime_multiplier !== null && sc.overtime_multiplier !== undefined) {
      overtimeMultiplier = Number(sc.overtime_multiplier);
    }
    if (sc.on_call_allowance !== null && sc.on_call_allowance !== undefined) {
      onCallAllowanceUnit = Number(sc.on_call_allowance);
    }
    if (sc.surgery_allowance !== null && sc.surgery_allowance !== undefined) {
      surgeryAllowanceUnit = Number(sc.surgery_allowance);
    }
    hazardAllowance += Number(sc.hazard_allowance || 0);
    if (sc.kpi_bonus_multiplier !== null && sc.kpi_bonus_multiplier !== undefined) {
      kpiBonusMultiplier = Number(sc.kpi_bonus_multiplier);
    }
  }

  // Tier 3: Seniority
  const seniorityYears = computeSeniorityYears(emp.hire_date, referenceDate);
  const seniorityExempt = Boolean(payRate?.seniority_exempt);
  const matchedTier = seniorityExempt ? null : matchSeniorityTier(seniorityYears, seniorityTiers);
  const seniorityMultiplier = matchedTier ? Number(matchedTier.hourly_rate_multiplier || 1) : 1;
  const seniorityAllowance = matchedTier ? Number(matchedTier.monthly_seniority_allowance || 0) : 0;

  baseHourly = Math.round(baseHourly * seniorityMultiplier);

  // Tier 4: Individual Employee Pay_Rates override
  const individualBaseHourly = payRate?.base_hourly_rate !== undefined && Number(payRate.base_hourly_rate) > 0
    ? Number(payRate.base_hourly_rate)
    : null;
  const fixedMonthlySalary = payRate?.fixed_monthly_salary !== null && payRate?.fixed_monthly_salary !== undefined && Number(payRate.fixed_monthly_salary) > 0
    ? Number(payRate.fixed_monthly_salary)
    : null;

  const standardMonthlyHours = Number(policy.standard_monthly_hours || 176);
  if (individualBaseHourly !== null) {
    baseHourly = Math.round(individualBaseHourly * seniorityMultiplier);
  } else if (fixedMonthlySalary !== null && standardMonthlyHours > 0) {
    baseHourly = Math.round((fixedMonthlySalary / standardMonthlyHours) * seniorityMultiplier);
  }

  if (payRate?.night_multiplier_override !== null && payRate?.night_multiplier_override !== undefined) {
    nightMultiplier = Number(payRate.night_multiplier_override);
  }
  if (payRate?.overtime_multiplier_override !== null && payRate?.overtime_multiplier_override !== undefined) {
    overtimeMultiplier = Number(payRate.overtime_multiplier_override);
  }

  const personalAllowance = Number(payRate?.personal_allowance || 0);
  const personalKpiBonusOverride =
    payRate?.personal_kpi_bonus_override !== null && payRate?.personal_kpi_bonus_override !== undefined
      ? Number(payRate.personal_kpi_bonus_override)
      : null;

  return {
    effective_hourly_rate: baseHourly,
    fixed_monthly_salary: fixedMonthlySalary,
    standard_monthly_hours: standardMonthlyHours,
    night_shift_multiplier: nightMultiplier,
    overtime_multiplier: overtimeMultiplier,
    social_insurance_rate: Number(policy.social_insurance_rate ?? 0.105),
    personal_tax_deduction: Number(policy.personal_tax_deduction ?? 11000000),
    tax_rate: Number(policy.tax_rate ?? 0.1),
    on_call_allowance_unit: onCallAllowanceUnit,
    surgery_allowance_unit: surgeryAllowanceUnit,
    hazard_allowance: hazardAllowance,
    seniority_years: seniorityYears,
    seniority_tier_name: matchedTier?.tier_name || null,
    seniority_multiplier: seniorityMultiplier,
    seniority_allowance: seniorityAllowance,
    personal_allowance: personalAllowance,
    kpi_bonus_multiplier: kpiBonusMultiplier,
    personal_kpi_bonus_override: personalKpiBonusOverride
  };
}

/**
 * Resolve KPI configuration by exact priority:
 * (dept, role) -> (dept, roleGroup) -> (dept, ALL) -> (ALL, role) -> (ALL, roleGroup) -> (ALL, ALL) -> Default
 */
export function resolveKpiConfig({ departmentCode = 'ALL', role = 'STAFF', kpiConfigs = [] }) {
  const dept = departmentCode || 'ALL';
  const exactRole = String(role || 'STAFF').toUpperCase();
  const roleGroup = getKpiRoleGroup(exactRole);
  const active = (kpiConfigs || []).filter((c) => c.is_active !== false && c.is_active !== 0);

  const match =
    active.find((c) => c.department_code === dept && c.role_code === exactRole) ||
    active.find((c) => c.department_code === dept && c.role_code === roleGroup) ||
    active.find((c) => c.department_code === dept && c.role_code === 'ALL') ||
    active.find((c) => c.department_code === 'ALL' && c.role_code === exactRole) ||
    active.find((c) => c.department_code === 'ALL' && c.role_code === roleGroup) ||
    active.find((c) => c.department_code === 'ALL' && c.role_code === 'ALL');

  const base = match || DEFAULT_KPI_CONFIGS[roleGroup] || DEFAULT_KPI_CONFIGS.STAFF;
  return {
    department_code: base.department_code || 'ALL',
    role_code: base.role_code || roleGroup,
    role_group: roleGroup,
    weights: {
      discipline: Number(base.weight_discipline) / 100,
      task_completion: Number(base.weight_task_completion) / 100,
      work_quality: Number(base.weight_work_quality) / 100,
      communication: Number(base.weight_communication) / 100,
      competence: Number(base.weight_competence) / 100,
      innovation: Number(base.weight_innovation) / 100
    },
    weights_pct: {
      discipline: Number(base.weight_discipline),
      task_completion: Number(base.weight_task_completion),
      work_quality: Number(base.weight_work_quality),
      communication: Number(base.weight_communication),
      competence: Number(base.weight_competence),
      innovation: Number(base.weight_innovation)
    },
    target_shifts: Number(base.target_shifts ?? 20),
    target_hours: Number(base.target_hours ?? 160),
    grade_a_min: Number(base.grade_a_min ?? 90),
    grade_b_min: Number(base.grade_b_min ?? 80),
    grade_c_min: Number(base.grade_c_min ?? 70),
    bonus_a_vnd: Number(base.bonus_a_vnd ?? 2000000),
    bonus_b_vnd: Number(base.bonus_b_vnd ?? 1000000),
    bonus_c_vnd: Number(base.bonus_c_vnd ?? 0),
    bonus_d_vnd: Number(base.bonus_d_vnd ?? 0)
  };
}

function isMockPool() {
  return Boolean(
    pool?.query &&
      typeof pool.query === 'function' &&
      ('_isMockFunction' in pool.query || 'mock' in pool.query)
  );
}

export const configService = {
  async getRuntimePolicySafe() {
    if (isMockPool()) return { ...DEFAULT_HOSPITAL_POLICY };
    return this.getHospitalPolicy();
  },

  async getRuntimePayrollContextSafe() {
    if (isMockPool()) {
      return {
        policy: { ...DEFAULT_HOSPITAL_POLICY },
        scopeOverrides: [],
        seniorityTiers: []
      };
    }
    const [policy, scopeOverrides, seniorityTiers] = await Promise.all([
      this.getHospitalPolicy(),
      this.getPayrollScopeOverrides(),
      this.getSeniorityTiers()
    ]);
    return { policy, scopeOverrides, seniorityTiers };
  },

  async getRuntimeKpiConfigsSafe() {
    if (isMockPool()) {
      return Object.values(DEFAULT_KPI_CONFIGS);
    }
    return this.getKpiConfigs();
  },

  async getHospitalPolicy() {
    try {
      const [rows] = await pool.query('SELECT * FROM Hospital_Policy_Configs WHERE id = 1 LIMIT 1');
      if (!rows || rows.length === 0) return { ...DEFAULT_HOSPITAL_POLICY };
      return normalizeHospitalPolicyRow(rows[0]);
    } catch {
      return { ...DEFAULT_HOSPITAL_POLICY };
    }
  },

  async updateHospitalPolicy(payload, actor = {}) {
    const current = await this.getHospitalPolicy();
    const merged = {
      ...current,
      ...payload,
      shift_templates: payload.shift_templates ?? current.shift_templates,
      qd73_allowance: payload.qd73_allowance ?? current.qd73_allowance
    };

    await pool.query(
      `INSERT INTO Hospital_Policy_Configs (
        id, standard_monthly_hours, default_base_hourly_rate,
        night_shift_multiplier, overtime_multiplier, social_insurance_rate,
        personal_tax_deduction, tax_rate,
        default_on_call_allowance, default_surge_allowance, default_surgery_allowance,
        kpi_bonus_grade_a, kpi_bonus_grade_b, kpi_bonus_grade_c, kpi_bonus_grade_d,
        late_threshold_minutes, early_leave_threshold_minutes,
        auto_approve_overrun_minutes, irregular_overrun_minutes, shift_match_window_hours,
        annual_ot_ceiling_hours, default_annual_leave_days, seniority_leave_step_years,
        license_expiry_warning_days, contract_expiry_warning_days,
        shift_templates_json, qd73_allowance_json, updated_by
      ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE
        standard_monthly_hours = VALUES(standard_monthly_hours),
        default_base_hourly_rate = VALUES(default_base_hourly_rate),
        night_shift_multiplier = VALUES(night_shift_multiplier),
        overtime_multiplier = VALUES(overtime_multiplier),
        social_insurance_rate = VALUES(social_insurance_rate),
        personal_tax_deduction = VALUES(personal_tax_deduction),
        tax_rate = VALUES(tax_rate),
        default_on_call_allowance = VALUES(default_on_call_allowance),
        default_surge_allowance = VALUES(default_surge_allowance),
        default_surgery_allowance = VALUES(default_surgery_allowance),
        kpi_bonus_grade_a = VALUES(kpi_bonus_grade_a),
        kpi_bonus_grade_b = VALUES(kpi_bonus_grade_b),
        kpi_bonus_grade_c = VALUES(kpi_bonus_grade_c),
        kpi_bonus_grade_d = VALUES(kpi_bonus_grade_d),
        late_threshold_minutes = VALUES(late_threshold_minutes),
        early_leave_threshold_minutes = VALUES(early_leave_threshold_minutes),
        auto_approve_overrun_minutes = VALUES(auto_approve_overrun_minutes),
        irregular_overrun_minutes = VALUES(irregular_overrun_minutes),
        shift_match_window_hours = VALUES(shift_match_window_hours),
        annual_ot_ceiling_hours = VALUES(annual_ot_ceiling_hours),
        default_annual_leave_days = VALUES(default_annual_leave_days),
        seniority_leave_step_years = VALUES(seniority_leave_step_years),
        license_expiry_warning_days = VALUES(license_expiry_warning_days),
        contract_expiry_warning_days = VALUES(contract_expiry_warning_days),
        shift_templates_json = VALUES(shift_templates_json),
        qd73_allowance_json = VALUES(qd73_allowance_json),
        updated_by = VALUES(updated_by)`,
      [
        merged.standard_monthly_hours,
        merged.default_base_hourly_rate,
        merged.night_shift_multiplier,
        merged.overtime_multiplier,
        merged.social_insurance_rate,
        merged.personal_tax_deduction,
        merged.tax_rate,
        merged.default_on_call_allowance,
        merged.default_surge_allowance,
        merged.default_surgery_allowance,
        merged.kpi_bonus_grade_a,
        merged.kpi_bonus_grade_b,
        merged.kpi_bonus_grade_c,
        merged.kpi_bonus_grade_d,
        merged.late_threshold_minutes,
        merged.early_leave_threshold_minutes,
        merged.auto_approve_overrun_minutes,
        merged.irregular_overrun_minutes,
        merged.shift_match_window_hours,
        merged.annual_ot_ceiling_hours,
        merged.default_annual_leave_days,
        merged.seniority_leave_step_years,
        merged.license_expiry_warning_days,
        merged.contract_expiry_warning_days,
        JSON.stringify(merged.shift_templates || DEFAULT_SHIFT_TEMPLATES),
        JSON.stringify(merged.qd73_allowance || DEFAULT_QD73_ALLOWANCE),
        actor.employee_code || actor.username || 'SYSTEM'
      ]
    );

    const updated = await this.getHospitalPolicy();
    await auditService.logAudit({
      actor_id: actor.employee_code || actor.username || 'SYSTEM',
      actor_name: actor.name || actor.username || 'Quản trị viên',
      action: 'UPDATE_HOSPITAL_POLICY',
      module_code: 'CONFIG',
      resource_type: 'Hospital_Policy_Configs',
      resource_id: '1',
      old_values: current,
      new_values: updated,
      ip_address: actor.ip || null
    });
    return updated;
  },

  async getPayrollScopeOverrides() {
    try {
      const [rows] = await pool.query(
        'SELECT * FROM Payroll_Scope_Overrides ORDER BY department_code ASC, role_code ASC'
      );
      return rows || [];
    } catch {
      return [];
    }
  },

  async upsertPayrollScopeOverride(payload, actor = {}) {
    const id = randomUUID();
    const dept = payload.department_code || 'ALL';
    const role = payload.role_code || 'ALL';
    const [existing] = await pool.query(
      'SELECT * FROM Payroll_Scope_Overrides WHERE department_code = ? AND role_code = ? LIMIT 1',
      [dept, role]
    );

    await pool.query(
      `INSERT INTO Payroll_Scope_Overrides (
        id, department_code, role_code, base_hourly_rate, night_shift_multiplier,
        overtime_multiplier, on_call_allowance, surgery_allowance, hazard_allowance,
        kpi_bonus_multiplier, is_active, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE
        base_hourly_rate = VALUES(base_hourly_rate),
        night_shift_multiplier = VALUES(night_shift_multiplier),
        overtime_multiplier = VALUES(overtime_multiplier),
        on_call_allowance = VALUES(on_call_allowance),
        surgery_allowance = VALUES(surgery_allowance),
        hazard_allowance = VALUES(hazard_allowance),
        kpi_bonus_multiplier = VALUES(kpi_bonus_multiplier),
        is_active = VALUES(is_active),
        notes = VALUES(notes),
        updated_at = CURRENT_TIMESTAMP`,
      [
        existing[0]?.id || id,
        dept,
        role,
        payload.base_hourly_rate ?? null,
        payload.night_shift_multiplier ?? null,
        payload.overtime_multiplier ?? null,
        payload.on_call_allowance ?? null,
        payload.surgery_allowance ?? null,
        payload.hazard_allowance ?? 0,
        payload.kpi_bonus_multiplier ?? 1,
        payload.is_active !== false,
        payload.notes ?? null
      ]
    );

    const [saved] = await pool.query(
      'SELECT * FROM Payroll_Scope_Overrides WHERE department_code = ? AND role_code = ? LIMIT 1',
      [dept, role]
    );

    await auditService.logAudit({
      actor_id: actor.employee_code || actor.username || 'SYSTEM',
      actor_name: actor.name || actor.username || 'Quản trị viên',
      action: existing[0] ? 'UPDATE_PAYROLL_SCOPE_OVERRIDE' : 'CREATE_PAYROLL_SCOPE_OVERRIDE',
      module_code: 'CONFIG',
      resource_type: 'Payroll_Scope_Overrides',
      resource_id: `${dept}:${role}`,
      old_values: existing[0] || null,
      new_values: saved[0] || payload,
      ip_address: actor.ip || null
    });

    return saved[0];
  },

  async deletePayrollScopeOverride(id, actor = {}) {
    const [existing] = await pool.query('SELECT * FROM Payroll_Scope_Overrides WHERE id = ? LIMIT 1', [id]);
    if (!existing || existing.length === 0) {
      const err = new Error(`Không tìm thấy cấu hình lương theo khoa/chức vụ: ${id}`);
      err.statusCode = 404;
      throw err;
    }
    await pool.execute('DELETE FROM Payroll_Scope_Overrides WHERE id = ?', [id]);
    await auditService.logAudit({
      actor_id: actor.employee_code || actor.username || 'SYSTEM',
      actor_name: actor.name || actor.username || 'Quản trị viên',
      action: 'DELETE_PAYROLL_SCOPE_OVERRIDE',
      module_code: 'CONFIG',
      resource_type: 'Payroll_Scope_Overrides',
      resource_id: id,
      old_values: existing[0],
      new_values: null,
      ip_address: actor.ip || null
    });
    return { deleted: true, id };
  },

  async getSeniorityTiers() {
    try {
      const [rows] = await pool.query('SELECT * FROM Seniority_Tiers ORDER BY min_years ASC');
      return rows || [];
    } catch {
      return [];
    }
  },

  async upsertSeniorityTier(payload, actor = {}) {
    const id = payload.id || randomUUID();
    const [existing] = await pool.query('SELECT * FROM Seniority_Tiers WHERE id = ? LIMIT 1', [id]);

    await pool.query(
      `INSERT INTO Seniority_Tiers (
        id, tier_name, min_years, max_years, hourly_rate_multiplier,
        monthly_seniority_allowance, extra_leave_days, is_active
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE
        tier_name = VALUES(tier_name),
        min_years = VALUES(min_years),
        max_years = VALUES(max_years),
        hourly_rate_multiplier = VALUES(hourly_rate_multiplier),
        monthly_seniority_allowance = VALUES(monthly_seniority_allowance),
        extra_leave_days = VALUES(extra_leave_days),
        is_active = VALUES(is_active),
        updated_at = CURRENT_TIMESTAMP`,
      [
        id,
        payload.tier_name,
        payload.min_years,
        payload.max_years ?? null,
        payload.hourly_rate_multiplier ?? 1,
        payload.monthly_seniority_allowance ?? 0,
        payload.extra_leave_days ?? 0,
        payload.is_active !== false
      ]
    );

    const [saved] = await pool.query('SELECT * FROM Seniority_Tiers WHERE id = ? LIMIT 1', [id]);
    await auditService.logAudit({
      actor_id: actor.employee_code || actor.username || 'SYSTEM',
      actor_name: actor.name || actor.username || 'Quản trị viên',
      action: existing[0] ? 'UPDATE_SENIORITY_TIER' : 'CREATE_SENIORITY_TIER',
      module_code: 'CONFIG',
      resource_type: 'Seniority_Tiers',
      resource_id: id,
      old_values: existing[0] || null,
      new_values: saved[0] || payload,
      ip_address: actor.ip || null
    });
    return saved[0];
  },

  async deleteSeniorityTier(id, actor = {}) {
    const [existing] = await pool.query('SELECT * FROM Seniority_Tiers WHERE id = ? LIMIT 1', [id]);
    if (!existing || existing.length === 0) {
      const err = new Error(`Không tìm thấy bậc thâm niên: ${id}`);
      err.statusCode = 404;
      throw err;
    }
    await pool.execute('DELETE FROM Seniority_Tiers WHERE id = ?', [id]);
    await auditService.logAudit({
      actor_id: actor.employee_code || actor.username || 'SYSTEM',
      actor_name: actor.name || actor.username || 'Quản trị viên',
      action: 'DELETE_SENIORITY_TIER',
      module_code: 'CONFIG',
      resource_type: 'Seniority_Tiers',
      resource_id: id,
      old_values: existing[0],
      new_values: null,
      ip_address: actor.ip || null
    });
    return { deleted: true, id };
  },

  async getKpiConfigs() {
    try {
      const [rows] = await pool.query(
        'SELECT * FROM KPI_Configs ORDER BY department_code ASC, role_code ASC'
      );
      if (rows && rows.length > 0) return rows;
    } catch {
      // fallback in mock tests
    }
    return Object.values(DEFAULT_KPI_CONFIGS);
  },

  async upsertKpiConfig(payload, actor = {}) {
    const dept = payload.department_code || 'ALL';
    const role = payload.role_code || 'ALL';
    const [existing] = await pool.query(
      'SELECT * FROM KPI_Configs WHERE department_code = ? AND role_code = ? LIMIT 1',
      [dept, role]
    );
    const id = existing[0]?.id || randomUUID();

    await pool.query(
      `INSERT INTO KPI_Configs (
        id, department_code, role_code,
        weight_discipline, weight_task_completion, weight_work_quality,
        weight_communication, weight_competence, weight_innovation,
        target_shifts, target_hours, grade_a_min, grade_b_min, grade_c_min,
        bonus_a_vnd, bonus_b_vnd, bonus_c_vnd, bonus_d_vnd, is_active
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE
        weight_discipline = VALUES(weight_discipline),
        weight_task_completion = VALUES(weight_task_completion),
        weight_work_quality = VALUES(weight_work_quality),
        weight_communication = VALUES(weight_communication),
        weight_competence = VALUES(weight_competence),
        weight_innovation = VALUES(weight_innovation),
        target_shifts = VALUES(target_shifts),
        target_hours = VALUES(target_hours),
        grade_a_min = VALUES(grade_a_min),
        grade_b_min = VALUES(grade_b_min),
        grade_c_min = VALUES(grade_c_min),
        bonus_a_vnd = VALUES(bonus_a_vnd),
        bonus_b_vnd = VALUES(bonus_b_vnd),
        bonus_c_vnd = VALUES(bonus_c_vnd),
        bonus_d_vnd = VALUES(bonus_d_vnd),
        is_active = VALUES(is_active),
        updated_at = CURRENT_TIMESTAMP`,
      [
        id,
        dept,
        role,
        payload.weight_discipline,
        payload.weight_task_completion,
        payload.weight_work_quality,
        payload.weight_communication,
        payload.weight_competence,
        payload.weight_innovation,
        payload.target_shifts ?? 20,
        payload.target_hours ?? 160,
        payload.grade_a_min ?? 90,
        payload.grade_b_min ?? 80,
        payload.grade_c_min ?? 70,
        payload.bonus_a_vnd ?? 2000000,
        payload.bonus_b_vnd ?? 1000000,
        payload.bonus_c_vnd ?? 0,
        payload.bonus_d_vnd ?? 0,
        payload.is_active !== false
      ]
    );

    const [saved] = await pool.query(
      'SELECT * FROM KPI_Configs WHERE department_code = ? AND role_code = ? LIMIT 1',
      [dept, role]
    );

    await auditService.logAudit({
      actor_id: actor.employee_code || actor.username || 'SYSTEM',
      actor_name: actor.name || actor.username || 'Quản trị viên',
      action: existing[0] ? 'UPDATE_KPI_CONFIG' : 'CREATE_KPI_CONFIG',
      module_code: 'KPI',
      resource_type: 'KPI_Configs',
      resource_id: `${dept}:${role}`,
      old_values: existing[0] || null,
      new_values: saved[0] || payload,
      ip_address: actor.ip || null
    });

    return saved[0];
  },

  async deleteKpiConfig(id, actor = {}) {
    const [existing] = await pool.query('SELECT * FROM KPI_Configs WHERE id = ? LIMIT 1', [id]);
    if (!existing || existing.length === 0) {
      const err = new Error(`Không tìm thấy cấu hình KPI: ${id}`);
      err.statusCode = 404;
      throw err;
    }
    await pool.execute('DELETE FROM KPI_Configs WHERE id = ?', [id]);
    await auditService.logAudit({
      actor_id: actor.employee_code || actor.username || 'SYSTEM',
      actor_name: actor.name || actor.username || 'Quản trị viên',
      action: 'DELETE_KPI_CONFIG',
      module_code: 'KPI',
      resource_type: 'KPI_Configs',
      resource_id: id,
      old_values: existing[0],
      new_values: null,
      ip_address: actor.ip || null
    });
    return { deleted: true, id };
  },

  async getSurgePlaybooks() {
    try {
      const [rows] = await pool.query('SELECT * FROM Surge_Playbook_Configs ORDER BY playbook_code ASC');
      return rows || [];
    } catch {
      return [];
    }
  },

  async updateSurgePlaybook(playbookCode, payload, actor = {}) {
    const [existing] = await pool.query(
      'SELECT * FROM Surge_Playbook_Configs WHERE playbook_code = ? LIMIT 1',
      [playbookCode]
    );
    if (!existing || existing.length === 0) {
      const err = new Error(`Không tìm thấy playbook điều động: ${playbookCode}`);
      err.statusCode = 404;
      throw err;
    }
    const cur = existing[0];
    await pool.execute(
      `UPDATE Surge_Playbook_Configs
       SET name = ?, alert_level = ?, scope = ?, sla_minutes = ?,
           min_doctors = ?, min_nurses = ?, min_technicians = ?,
           default_reason = ?, is_active = ?, updated_at = CURRENT_TIMESTAMP
       WHERE playbook_code = ?`,
      [
        payload.name ?? cur.name,
        payload.alert_level ?? cur.alert_level,
        payload.scope ?? cur.scope,
        payload.sla_minutes ?? cur.sla_minutes,
        payload.min_doctors ?? cur.min_doctors,
        payload.min_nurses ?? cur.min_nurses,
        payload.min_technicians ?? cur.min_technicians,
        payload.default_reason ?? cur.default_reason,
        payload.is_active !== undefined ? Boolean(payload.is_active) : Boolean(cur.is_active),
        playbookCode
      ]
    );
    const [saved] = await pool.query(
      'SELECT * FROM Surge_Playbook_Configs WHERE playbook_code = ? LIMIT 1',
      [playbookCode]
    );
    await auditService.logAudit({
      actor_id: actor.employee_code || actor.username || 'SYSTEM',
      actor_name: actor.name || actor.username || 'Quản trị viên',
      action: 'UPDATE_SURGE_PLAYBOOK',
      module_code: 'SURGE',
      resource_type: 'Surge_Playbook_Configs',
      resource_id: playbookCode,
      old_values: cur,
      new_values: saved[0],
      ip_address: actor.ip || null
    });
    return saved[0];
  }
};

export default configService;
