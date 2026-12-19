import { z } from 'zod';

export const updateHospitalPolicySchema = z.object({
  standard_monthly_hours: z.coerce.number().min(40).max(320).optional(),
  default_base_hourly_rate: z.coerce.number().min(0).max(50000000).optional(),
  night_shift_multiplier: z.coerce.number().min(0).max(3).optional(),
  overtime_multiplier: z.coerce.number().min(1).max(5).optional(),
  social_insurance_rate: z.coerce.number().min(0).max(0.5).optional(),
  personal_tax_deduction: z.coerce.number().min(0).max(100000000).optional(),
  tax_rate: z.coerce.number().min(0).max(0.5).optional(),
  default_on_call_allowance: z.coerce.number().min(0).max(20000000).optional(),
  default_surge_allowance: z.coerce.number().min(0).max(20000000).optional(),
  default_surgery_allowance: z.coerce.number().min(0).max(50000000).optional(),
  kpi_bonus_grade_a: z.coerce.number().min(0).max(100000000).optional(),
  kpi_bonus_grade_b: z.coerce.number().min(0).max(100000000).optional(),
  kpi_bonus_grade_c: z.coerce.number().min(0).max(100000000).optional(),
  kpi_bonus_grade_d: z.coerce.number().min(0).max(100000000).optional(),
  late_threshold_minutes: z.coerce.number().int().min(0).max(180).optional(),
  early_leave_threshold_minutes: z.coerce.number().int().min(0).max(180).optional(),
  auto_approve_overrun_minutes: z.coerce.number().int().min(0).max(240).optional(),
  irregular_overrun_minutes: z.coerce.number().int().min(30).max(720).optional(),
  shift_match_window_hours: z.coerce.number().int().min(1).max(12).optional(),
  annual_ot_ceiling_hours: z.coerce.number().int().min(40).max(500).optional(),
  default_annual_leave_days: z.coerce.number().min(0).max(60).optional(),
  seniority_leave_step_years: z.coerce.number().int().min(1).max(20).optional(),
  license_expiry_warning_days: z.coerce.number().int().min(1).max(365).optional(),
  contract_expiry_warning_days: z.coerce.number().int().min(1).max(365).optional(),
  shift_templates: z.any().optional(),
  qd73_allowance: z.any().optional()
});

export const upsertPayrollScopeSchema = z.object({
  department_code: z.string().trim().min(1).max(50).default('ALL'),
  role_code: z.string().trim().min(1).max(50).default('ALL'),
  base_hourly_rate: z.coerce.number().min(0).nullable().optional(),
  night_shift_multiplier: z.coerce.number().min(0).max(3).nullable().optional(),
  overtime_multiplier: z.coerce.number().min(1).max(5).nullable().optional(),
  on_call_allowance: z.coerce.number().min(0).nullable().optional(),
  surgery_allowance: z.coerce.number().min(0).nullable().optional(),
  hazard_allowance: z.coerce.number().min(0).optional().default(0),
  kpi_bonus_multiplier: z.coerce.number().min(0).max(5).optional().default(1),
  is_active: z.boolean().optional().default(true),
  notes: z.string().trim().max(255).nullable().optional()
});

export const upsertSeniorityTierSchema = z
  .object({
    id: z.string().trim().optional(),
    tier_name: z.string().trim().min(1, 'Tên bậc thâm niên là bắt buộc').max(100),
    min_years: z.coerce.number().min(0).max(60),
    max_years: z.coerce.number().min(0).max(80).nullable().optional(),
    hourly_rate_multiplier: z.coerce.number().min(0.5).max(5).default(1),
    monthly_seniority_allowance: z.coerce.number().min(0).max(100000000).default(0),
    extra_leave_days: z.coerce.number().min(0).max(30).default(0),
    is_active: z.boolean().optional().default(true)
  })
  .superRefine((data, ctx) => {
    if (data.max_years !== null && data.max_years !== undefined && data.max_years <= data.min_years) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['max_years'],
        message: 'Số năm tối đa phải lớn hơn số năm tối thiểu.'
      });
    }
  });

export const upsertKpiConfigSchema = z
  .object({
    department_code: z.string().trim().min(1).max(50).default('ALL'),
    role_code: z.string().trim().min(1).max(50).default('ALL'),
    weight_discipline: z.coerce.number().min(0).max(100),
    weight_task_completion: z.coerce.number().min(0).max(100),
    weight_work_quality: z.coerce.number().min(0).max(100),
    weight_communication: z.coerce.number().min(0).max(100),
    weight_competence: z.coerce.number().min(0).max(100),
    weight_innovation: z.coerce.number().min(0).max(100),
    target_shifts: z.coerce.number().int().min(1).max(60).default(20),
    target_hours: z.coerce.number().min(8).max(400).default(160),
    grade_a_min: z.coerce.number().min(0).max(100).default(90),
    grade_b_min: z.coerce.number().min(0).max(100).default(80),
    grade_c_min: z.coerce.number().min(0).max(100).default(70),
    bonus_a_vnd: z.coerce.number().min(0).default(2000000),
    bonus_b_vnd: z.coerce.number().min(0).default(1000000),
    bonus_c_vnd: z.coerce.number().min(0).default(0),
    bonus_d_vnd: z.coerce.number().min(0).default(0),
    is_active: z.boolean().optional().default(true)
  })
  .superRefine((data, ctx) => {
    const sum =
      Number(data.weight_discipline) +
      Number(data.weight_task_completion) +
      Number(data.weight_work_quality) +
      Number(data.weight_communication) +
      Number(data.weight_competence) +
      Number(data.weight_innovation);
    if (Math.abs(sum - 100) > 0.05) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['weight_discipline'],
        message: `Tổng 6 trọng số KPI phải bằng đúng 100% (hiện tại: ${sum.toFixed(2)}%).`
      });
    }
    if (data.grade_a_min <= data.grade_b_min || data.grade_b_min <= data.grade_c_min) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['grade_a_min'],
        message: 'Ngưỡng xếp loại phải giảm dần hợp lệ: A > B > C.'
      });
    }
  });

export const updateSurgePlaybookSchema = z.object({
  name: z.string().trim().min(2).max(150).optional(),
  alert_level: z.enum(['LEVEL_1_SURGE', 'LEVEL_2_DISASTER', 'CODE_RED']).optional(),
  scope: z.enum(['INTERNAL_DEPT', 'CROSS_DEPT', 'HOSPITAL_WIDE']).optional(),
  sla_minutes: z.coerce.number().int().min(1).max(120).optional(),
  min_doctors: z.coerce.number().int().min(0).max(20).optional(),
  min_nurses: z.coerce.number().int().min(0).max(30).optional(),
  min_technicians: z.coerce.number().int().min(0).max(20).optional(),
  default_reason: z.string().trim().min(5).max(255).optional(),
  is_active: z.boolean().optional()
});
