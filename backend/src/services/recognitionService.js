import { randomUUID } from 'crypto';
import pool from '../db.js';
import auditService from './auditService.js';
import { ROLE_GROUPS, hasAnyRole } from '../constants/roles.js';

function fail(message, statusCode = 400) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function dateRange(cycle, periodStart) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(periodStart || '')) throw fail('Ngày đầu kỳ phải theo dạng YYYY-MM-DD.');
  const date = new Date(`${periodStart}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) throw fail('Ngày đầu kỳ không hợp lệ.');
  if (cycle === 'MONTHLY') {
    if (date.getUTCDate() !== 1) throw fail('Kỳ tháng phải bắt đầu từ ngày đầu tháng.');
    date.setUTCMonth(date.getUTCMonth() + 1);
    date.setUTCDate(0);
  } else if (cycle === 'YEARLY') {
    if (date.getUTCMonth() !== 0 || date.getUTCDate() !== 1) throw fail('Kỳ năm phải bắt đầu ngày 1 tháng 1.');
    date.setUTCFullYear(date.getUTCFullYear() + 1);
    date.setUTCDate(0);
  } else {
    throw fail('Chu kỳ chỉ nhận MONTHLY hoặc YEARLY.');
  }
  return date.toISOString().slice(0, 10);
}

export const recognitionService = {
  async list(filters = {}, actor = {}) {
    const { status, record_type, award_cycle, period_start } = filters;
    let sql = `SELECT n.*, e.first_name, e.last_name, e.department_code,
                      r.decision_number, r.signatory_authority
               FROM Recognition_Nominations n
               JOIN Employees e ON e.employee_code = n.staff_id
               LEFT JOIN Commendations_Disciplines r ON r.id = n.approved_record_id
               WHERE 1=1`;
    const params = [];
    if (status) { sql += ' AND n.status = ?'; params.push(status); }
    if (record_type) { sql += ' AND n.record_type = ?'; params.push(record_type); }
    if (award_cycle) { sql += ' AND n.award_cycle = ?'; params.push(award_cycle); }
    if (period_start) { sql += ' AND n.period_start = ?'; params.push(period_start); }
    if (['DEPARTMENT_HEAD', 'CHIEF_NURSE'].includes(actor.role)) {
      if (!actor.department_code) throw fail('Tài khoản quản lý chưa được gán khoa.', 403);
      sql += ' AND e.department_code = ?';
      params.push(actor.department_code);
    }
    sql += ' ORDER BY n.period_start DESC, n.created_at DESC';
    const [rows] = await pool.query(sql, params);
    return rows.map((row) => ({ ...row, criteria_json: typeof row.criteria_json === 'string' ? JSON.parse(row.criteria_json) : row.criteria_json }));
  },

  async nominate(data = {}, actor = {}) {
    const { staff_id, record_type, award_cycle, period_start, title, nomination_reason, criteria_json, evidence_url = null } = data;
    if (!actor.employee_code || !staff_id || !['COMMENDATION', 'DISCIPLINE'].includes(record_type) || !title?.trim() || !nomination_reason?.trim()) throw fail('Cần nhân viên, loại ghi nhận, tiêu đề và căn cứ đề cử.');
    if (!hasAnyRole(actor, [...ROLE_GROUPS.HR_OPERATIONS, ...ROLE_GROUPS.DEPARTMENT_LEADERS])) throw fail('Chỉ HR hoặc quản lý lâm sàng được gửi đề cử.', 403);
    if (['DEPARTMENT_HEAD', 'CHIEF_NURSE'].includes(actor.role)) {
      if (!actor.department_code) throw fail('Tài khoản quản lý chưa được gán khoa.', 403);
      const [employees] = await pool.query('SELECT department_code FROM Employees WHERE employee_code = ? LIMIT 1', [staff_id]);
      if (!employees.length || employees[0].department_code !== actor.department_code) throw fail('Chỉ được đề cử nhân viên trong khoa phụ trách.', 403);
    }
    const period_end = dateRange(award_cycle, period_start);
    if (!criteria_json || typeof criteria_json !== 'object' || Array.isArray(criteria_json) || !Object.keys(criteria_json).length) throw fail('Cần ghi ít nhất một tiêu chí đã áp dụng.');
    if (evidence_url && !/^https?:\/\//i.test(evidence_url)) throw fail('Đường dẫn minh chứng phải là URL http hoặc https.');
    const id = randomUUID();
    await pool.execute(
      `INSERT INTO Recognition_Nominations
       (id, staff_id, record_type, award_cycle, period_start, period_end, title, nomination_reason, criteria_json, evidence_url, nominated_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, staff_id, record_type, award_cycle, period_start, period_end, title.trim(), nomination_reason.trim(), JSON.stringify(criteria_json), evidence_url, actor.employee_code]
    );
    await auditService.logAudit({ actor_id: actor.employee_code, actor_name: actor.name, action: 'SUBMIT_RECOGNITION_NOMINATION', resource_type: 'Recognition_Nominations', resource_id: id, new_values: { staff_id, record_type, award_cycle, period_start, period_end, title, nomination_reason, criteria_json, evidence_url }, ip_address: actor.ip });
    return { id, staff_id, record_type, award_cycle, period_start, period_end, status: 'SUBMITTED' };
  },

  async decide(id, { status, reviewer_notes }, actor = {}) {
    const connection = await pool.getConnection();
    let nomination;
    let officialRecordId = null;
    try {
      await connection.beginTransaction();
      const [rows] = await connection.query('SELECT * FROM Recognition_Nominations WHERE id = ? FOR UPDATE', [id]);
      nomination = rows[0];
      if (!nomination) throw fail('Không tìm thấy đề cử.', 404);
      if (nomination.status === 'APPROVED' && nomination.approved_record_id) {
        await connection.commit();
        return { id, status: 'APPROVED', approved_record_id: nomination.approved_record_id, idempotent_replay: true };
      }
      if (!String(reviewer_notes || '').trim()) throw fail('Cần ghi căn cứ cho bước xử lý này.');
      if (status === 'UNDER_REVIEW') {
        if (!hasAnyRole(actor, ROLE_GROUPS.HR_OPERATIONS)) throw fail('Chỉ HR được tiếp nhận đề cử để thẩm định.', 403);
        if (nomination.status !== 'SUBMITTED') throw fail('Chỉ đề cử mới gửi mới được tiếp nhận.', 409);
      } else if (['APPROVED', 'REJECTED'].includes(status)) {
        if (!hasAnyRole(actor, ROLE_GROUPS.HOSPITAL_APPROVERS)) throw fail('Chỉ người phê duyệt cấp viện được kết luận đề cử.', 403);
        if (nomination.status !== 'UNDER_REVIEW') throw fail('Đề cử cần qua bước thẩm định của HR trước.', 409);
        if (nomination.nominated_by === actor.employee_code) throw fail('Người đề cử không được tự phê duyệt.', 403);
        if (status === 'APPROVED') {
          officialRecordId = randomUUID();
          const decisionNumber = `NOM-${id.slice(0, 8).toUpperCase()}`;
          await connection.execute(
            `INSERT INTO Commendations_Disciplines
             (id, staff_id, record_type, decision_number, decision_date, signatory_authority, title, reason, reward_or_fine_amount, effective_date, expiration_date)
             VALUES (?, ?, ?, ?, CURRENT_DATE, ?, ?, ?, 0, ?, NULL)`,
            [officialRecordId, nomination.staff_id, nomination.record_type, decisionNumber, actor.name || actor.role || 'Ban Giám Đốc', nomination.title, nomination.nomination_reason, nomination.period_start]
          );
        }
      } else {
        throw fail('Trạng thái chỉ nhận UNDER_REVIEW, APPROVED hoặc REJECTED.');
      }
      await connection.execute(
        `UPDATE Recognition_Nominations SET status = ?, reviewed_by = ?, reviewer_notes = ?, approved_record_id = ? WHERE id = ?`,
        [status, actor.employee_code, String(reviewer_notes).trim(), officialRecordId, id]
      );
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
    await auditService.logAudit({ actor_id: actor.employee_code, actor_name: actor.name, action: `DECIDE_RECOGNITION_${status}`, resource_type: 'Recognition_Nominations', resource_id: id, old_values: { status: nomination.status }, new_values: { status, reviewer_notes, approved_record_id: officialRecordId }, ip_address: actor.ip });
    return { id, status, approved_record_id: officialRecordId };
  }
};

export default recognitionService;
