import { randomUUID } from 'crypto';
import pool from '../db.js';
import auditService from './auditService.js';

const ALLOWED_DOMAINS = new Set(['PAYROLL', 'KPI', 'LEAVE', 'LICENSE']);
const ALLOWED_PAY_COMPONENTS = new Set([
  'night_multiplier', 'overtime_multiplier', 'social_insurance_rate', 'tax_free_allowance',
  'income_tax_rate',
  'education_allowance', 'specialty_allowance', 'tenure_allowance', 'kpi_bonus_cap',
  'kpi_bonus_by_grade',
  'job_category_allowance',
  'on_call_allowance', 'surgery_allowance', 'discipline_deduction_cap'
]);
const KPI_WEIGHT_KEYS = ['discipline', 'task_completion', 'work_quality', 'communication', 'competence', 'innovation'];

function invalid(message) {
  const error = new Error(message);
  error.statusCode = 400;
  return error;
}

function isConfiguredNumber(value) {
  return value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value));
}

function dateOnly(value) {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

function validateRules(domain, rules) {
  if (!rules || typeof rules !== 'object' || Array.isArray(rules)) throw invalid('Cấu hình phải là một đối tượng dữ liệu.');
  if (domain === 'PAYROLL') {
    if (rules.salary_source !== 'ACTIVE_CONTRACT') throw invalid('Nguồn lương cơ bản bắt buộc là hợp đồng đang có hiệu lực.');
    if (!isConfiguredNumber(rules.monthly_hours) || Number(rules.monthly_hours) <= 0 || Number(rules.monthly_hours) > 744) {
      throw invalid('monthly_hours phải lớn hơn 0 và không quá 744.');
    }
    if (!isConfiguredNumber(rules.hours_per_workday) || Number(rules.hours_per_workday) <= 0 || Number(rules.hours_per_workday) > 24) {
      throw invalid('hours_per_workday phải lớn hơn 0 và không quá 24 để tính lương nghỉ hưởng lương.');
    }
    if (!rules.components || typeof rules.components !== 'object' || Array.isArray(rules.components)) throw invalid('Thiếu cấu hình components.');
    for (const key of ['night_multiplier', 'overtime_multiplier', 'social_insurance_rate', 'income_tax_rate', 'tax_free_allowance']) {
      if (!isConfiguredNumber(rules.components[key]) || Number(rules.components[key]) < 0) throw invalid(`Cần cấu hình tham số ${key} bằng số không âm.`);
    }
    for (const key of ['social_insurance_rate', 'income_tax_rate']) {
      if (Number(rules.components[key]) > 1) throw invalid(`${key} phải nằm trong khoảng 0 đến 1.`);
    }
    const unknown = Object.keys(rules.components).filter((key) => !ALLOWED_PAY_COMPONENTS.has(key));
    if (unknown.length) throw invalid(`Thành phần lương không được hỗ trợ: ${unknown.join(', ')}.`);
    for (const [key, value] of Object.entries(rules.components)) {
      if (key === 'education_allowance' || key === 'specialty_allowance' || key === 'tenure_allowance' || key === 'job_category_allowance' || key === 'kpi_bonus_by_grade') {
        if (!value || typeof value !== 'object' || Array.isArray(value) || Object.values(value).some((n) => !isConfiguredNumber(n) || Number(n) < 0)) {
          throw invalid(`${key} phải là bảng tham số số không âm.`);
        }
      } else if (!isConfiguredNumber(value) || Number(value) < 0) {
        throw invalid(`${key} phải là số không âm.`);
      }
    }
  } else if (domain === 'KPI') {
    if (rules.period !== 'MONTH') throw invalid('KPI được chấm theo tháng; ngày/tuần là màn hình xem tiến độ.');
    if (!rules.weights || typeof rules.weights !== 'object' || Array.isArray(rules.weights)) throw invalid('Thiếu bảng trọng số KPI.');
    for (const [group, weights] of Object.entries(rules.weights)) {
      if (!weights || KPI_WEIGHT_KEYS.some((key) => !isConfiguredNumber(weights[key]) || Number(weights[key]) < 0 || Number(weights[key]) > 1)) {
        throw invalid(`Trọng số KPI của nhóm ${group} không hợp lệ.`);
      }
      const total = KPI_WEIGHT_KEYS.reduce((sum, key) => sum + Number(weights[key]), 0);
      if (Math.abs(total - 1) > 0.0001) throw invalid(`Tổng trọng số KPI nhóm ${group} phải bằng 1.`);
    }
    for (const group of ['DOCTOR', 'NURSE', 'TECHNICIAN', 'STAFF', 'ORDERLY']) {
      if (!rules.weights[group]) throw invalid(`Thiếu bảng trọng số KPI cho nhóm ${group}.`);
    }
    const metrics = rules.metrics;
    if (!metrics || typeof metrics !== 'object' || Array.isArray(metrics)) throw invalid('Thiếu cấu hình cách tính KPI tháng.');
    for (const key of ['monthly_target_shifts', 'hours_per_shift', 'task_completion_ratio', 'score_if_scheduled_target_met', 'score_if_scheduled_target_missed', 'attendance_bonus', 'minimum_task_score', 'incident_penalty_cap']) {
      if (!isConfiguredNumber(metrics[key]) || Number(metrics[key]) < 0) throw invalid(`Cần cấu hình KPI metrics.${key} bằng số không âm.`);
    }
    if (Number(metrics.monthly_target_shifts) <= 0 || Number(metrics.hours_per_shift) <= 0 || Number(metrics.task_completion_ratio) > 1 || Number(metrics.minimum_task_score) > 100) {
      throw invalid('Định mức ca/giờ KPI phải lớn hơn 0; task_completion_ratio từ 0 đến 1; điểm tối thiểu không quá 100.');
    }
    for (const key of ['score_if_scheduled_target_met', 'score_if_scheduled_target_missed', 'attendance_bonus', 'incident_penalty_cap']) {
      if (Number(metrics[key]) > 100) throw invalid(`KPI metrics.${key} không được lớn hơn 100.`);
    }
    const grades = metrics.grade_thresholds;
    if (!grades || !['A', 'B', 'C'].every((key) => isConfiguredNumber(grades[key])) || !(Number(grades.A) > Number(grades.B) && Number(grades.B) > Number(grades.C))) {
      throw invalid('Cần ngưỡng xếp loại KPI A/B/C hợp lệ và giảm dần.');
    }
  } else if (domain === 'LEAVE') {
    if (!rules.types || typeof rules.types !== 'object' || Array.isArray(rules.types)) throw invalid('Thiếu cấu hình loại nghỉ.');
    for (const [type, policy] of Object.entries(rules.types)) {
      if (!policy || !['PAID', 'UNPAID', 'SOCIAL_INSURANCE'].includes(policy.pay_source)) throw invalid(`Nguồn chi trả loại nghỉ ${type} không hợp lệ.`);
      if (typeof policy.deduct_annual_balance !== 'boolean' || typeof policy.blocks_roster !== 'boolean') throw invalid(`Cấu hình loại nghỉ ${type} thiếu quy tắc phép hoặc lịch trực.`);
      if (!['WORKING_DAYS', 'CALENDAR_DAYS'].includes(policy.counting_method)) throw invalid(`Loại nghỉ ${type} cần cách tính WORKING_DAYS hoặc CALENDAR_DAYS.`);
      const weekdays = policy.calendar?.working_weekdays;
      if (!Array.isArray(weekdays) || !weekdays.length || weekdays.some((day) => !Number.isInteger(day) || day < 0 || day > 6)) throw invalid(`Loại nghỉ ${type} cần calendar.working_weekdays từ 0 đến 6.`);
      if (!Array.isArray(policy.calendar.holidays) || policy.calendar.holidays.some((date) => !/^\d{4}-\d{2}-\d{2}$/.test(date))) throw invalid(`Loại nghỉ ${type} cần calendar.holidays là danh sách ngày YYYY-MM-DD.`);
      if (type === 'PATERNITY') {
        const paternity = policy.paternity;
        const days = paternity?.days_by_condition;
        if (!paternity || !isConfiguredNumber(paternity.max_days_after_birth) || !isConfiguredNumber(paternity.premature_before_weeks) || !days || !['STANDARD', 'COMPLICATED', 'MULTIPLE', 'MULTIPLE_CESAREAN', 'SECOND_CHILD_CONDITION'].every((key) => isConfiguredNumber(days[key]) && Number(days[key]) > 0)) {
          throw invalid('PATERNITY cần cấu hình hạn bắt đầu, ngưỡng sinh non và số ngày cho từng trường hợp.');
        }
        if (paternity.second_child_effective_from && !/^\d{4}-\d{2}-\d{2}$/.test(paternity.second_child_effective_from)) throw invalid('Ngày hiệu lực quyền lợi PATERNITY thứ hai phải theo dạng YYYY-MM-DD.');
      }
    }
  } else if (domain === 'LICENSE') {
    const blockDays = Number(rules.block_days_before_expiry);
    if (!Number.isInteger(blockDays) || blockDays < 30 || blockDays > 365) throw invalid('Ngưỡng chặn phải tối thiểu 30 ngày trước hạn và không quá 365 ngày.');
    if (rules.allow_after_expiration !== false) throw invalid('Không cho phép xếp ca sau ngày hết hạn giấy phép.');
  }
  return rules;
}

export const hrRuleService = {
  async list(domain) {
    if (!ALLOWED_DOMAINS.has(domain)) throw invalid('Miền cấu hình không hợp lệ.');
    const [rows] = await pool.query(
      `SELECT id, domain, version_no, status, effective_from, effective_to, rules_json,
              created_by, approved_by, approved_at, created_at
       FROM HR_Rule_Sets WHERE domain = ? ORDER BY version_no DESC`,
      [domain]
    );
    return rows.map((row) => ({ ...row, rules_json: typeof row.rules_json === 'string' ? JSON.parse(row.rules_json) : row.rules_json }));
  },

  async createDraft({ domain, effective_from, effective_to = null, rules }, actor = {}) {
    if (!ALLOWED_DOMAINS.has(domain)) throw invalid('Miền cấu hình không hợp lệ.');
    if (!actor.employee_code) { const error = new Error('Không xác định được người tạo cấu hình.'); error.statusCode = 401; throw error; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(effective_from || '')) throw invalid('effective_from phải theo dạng YYYY-MM-DD.');
    if (effective_to && (!/^\d{4}-\d{2}-\d{2}$/.test(effective_to) || effective_to < effective_from)) throw invalid('effective_to phải sau effective_from.');
    const safeRules = validateRules(domain, rules);
    const [versions] = await pool.query('SELECT COALESCE(MAX(version_no), 0) + 1 AS next_version FROM HR_Rule_Sets WHERE domain = ?', [domain]);
    const id = randomUUID();
    const versionNo = Number(versions[0]?.next_version || 1);
    await pool.execute(
      `INSERT INTO HR_Rule_Sets (id, domain, version_no, status, effective_from, effective_to, rules_json, created_by)
       VALUES (?, ?, ?, 'DRAFT', ?, ?, ?, ?)`,
      [id, domain, versionNo, effective_from, effective_to, JSON.stringify(safeRules), actor.employee_code]
    );
    await auditService.logAudit({ actor_id: actor.employee_code, actor_name: actor.name, action: 'CREATE_HR_RULE_DRAFT', resource_type: 'HR_Rule_Sets', resource_id: id, new_values: { domain, version_no: versionNo, rules: safeRules }, ip_address: actor.ip });
    return (await this.list(domain)).find((row) => row.id === id);
  },

  async submit(id, actor = {}) {
    const [rows] = await pool.query('SELECT * FROM HR_Rule_Sets WHERE id = ? LIMIT 1', [id]);
    const row = rows[0];
    if (!row) { const error = new Error('Không tìm thấy phiên bản cấu hình.'); error.statusCode = 404; throw error; }
    if (row.status !== 'DRAFT') { const error = new Error('Chỉ cấu hình ở trạng thái nháp mới được gửi duyệt.'); error.statusCode = 409; throw error; }
    if (row.created_by !== actor.employee_code) { const error = new Error('Chỉ người tạo mới được gửi cấu hình này đi duyệt.'); error.statusCode = 403; throw error; }
    await pool.execute("UPDATE HR_Rule_Sets SET status = 'PENDING_APPROVAL' WHERE id = ? AND status = 'DRAFT'", [id]);
    await auditService.logAudit({ actor_id: actor.employee_code, actor_name: actor.name, action: 'SUBMIT_HR_RULE_FOR_APPROVAL', resource_type: 'HR_Rule_Sets', resource_id: id, old_values: { status: 'DRAFT' }, new_values: { status: 'PENDING_APPROVAL' }, ip_address: actor.ip });
    return { id, status: 'PENDING_APPROVAL' };
  },

  async approve(id, actor = {}) {
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const [rows] = await connection.query('SELECT * FROM HR_Rule_Sets WHERE id = ? FOR UPDATE', [id]);
      const row = rows[0];
      if (!row) { const error = new Error('Không tìm thấy phiên bản cấu hình.'); error.statusCode = 404; throw error; }
      if (row.status !== 'PENDING_APPROVAL') { const error = new Error('Cấu hình chưa ở trạng thái chờ duyệt.'); error.statusCode = 409; throw error; }
      if (row.created_by === actor.employee_code) { const error = new Error('Người tạo cấu hình không được tự phê duyệt.'); error.statusCode = 403; throw error; }
      const [overlaps] = await connection.query(
        `SELECT id, effective_from, effective_to FROM HR_Rule_Sets WHERE domain = ? AND status = 'APPROVED'
           AND effective_from <= COALESCE(?, '9999-12-31')
           AND COALESCE(effective_to, '9999-12-31') >= ? FOR UPDATE`,
        [row.domain, row.effective_to, row.effective_from]
      );
      for (const other of overlaps) {
        const oldStart = dateOnly(other.effective_from);
        const oldEnd = dateOnly(other.effective_to);
        const newStart = dateOnly(row.effective_from);
        const newEnd = dateOnly(row.effective_to);
        // A single version row cannot represent both sides of a finite override.
        // Reject that case instead of silently deleting future policy coverage.
        if (oldStart >= newStart || (newEnd && (!oldEnd || oldEnd > newEnd))) {
          const error = new Error('Khoảng hiệu lực chồng lấn với phiên bản đã duyệt. Hãy chọn ngày bắt đầu sau phiên bản hiện tại hoặc kết thúc cấu hình mới trước một phiên bản tương lai.');
          error.statusCode = 409;
          throw error;
        }
        const nextDay = new Date(`${newStart}T00:00:00Z`);
        nextDay.setUTCDate(nextDay.getUTCDate() - 1);
        const previousEnd = nextDay.toISOString().slice(0, 10);
        await connection.execute(
          "UPDATE HR_Rule_Sets SET effective_to = ? WHERE id = ?",
          [previousEnd, other.id]
        );
      }
      await connection.execute("UPDATE HR_Rule_Sets SET status = 'APPROVED', approved_by = ?, approved_at = CURRENT_TIMESTAMP WHERE id = ?", [actor.employee_code, id]);
      await connection.commit();
      await auditService.logAudit({ actor_id: actor.employee_code, actor_name: actor.name, action: 'APPROVE_HR_RULE_SET', resource_type: 'HR_Rule_Sets', resource_id: id, old_values: { status: row.status }, new_values: { status: 'APPROVED', domain: row.domain, version_no: row.version_no, effective_from: row.effective_from }, ip_address: actor.ip });
      return { id, domain: row.domain, version_no: row.version_no, status: 'APPROVED' };
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  },

  async getEffective(domain, date) {
    if (!ALLOWED_DOMAINS.has(domain)) throw invalid('Miền cấu hình không hợp lệ.');
    const [rows] = await pool.query(
      `SELECT * FROM HR_Rule_Sets WHERE domain = ? AND status = 'APPROVED'
         AND effective_from <= ? AND (effective_to IS NULL OR effective_to >= ?)
       ORDER BY effective_from DESC, version_no DESC LIMIT 1`,
      [domain, date, date]
    );
    const row = rows[0];
    return row ? { ...row, rules_json: typeof row.rules_json === 'string' ? JSON.parse(row.rules_json) : row.rules_json } : null;
  }
};

export default hrRuleService;
