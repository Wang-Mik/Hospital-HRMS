import { randomUUID } from 'crypto';
import pool from '../db.js';
import auditService from './auditService.js';
import { ROLE_GROUPS, hasAnyRole } from '../constants/roles.js';

function denied(message, statusCode = 403) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function dateOnly(value) {
  return value instanceof Date ? value.toISOString().slice(0, 10) : String(value || '').slice(0, 10);
}

export const licenseRenewalService = {
  async list(filters = {}, actor = {}) {
    const isHr = hasAnyRole(actor, ROLE_GROUPS.HR_OPERATIONS);
    const staffId = isHr ? (filters.staff_id || null) : actor.employee_code;
    let sql = `SELECT r.*, l.license_number, l.license_type, l.expiration_date,
                      e.employee_code AS staff_id, CONCAT(e.last_name, ' ', e.first_name) AS staff_name,
                      nl.license_number AS renewed_license_number, nl.expiration_date AS renewed_expiration_date
               FROM License_Renewal_Requests r
               JOIN Medical_Licenses l ON l.id = r.license_id
               JOIN Employees e ON e.id = l.employee_id
               LEFT JOIN Medical_Licenses nl ON nl.id = r.new_license_id
               WHERE 1=1`;
    const params = [];
    if (staffId) { sql += ' AND e.employee_code = ?'; params.push(staffId); }
    if (filters.status) { sql += ' AND r.status = ?'; params.push(filters.status); }
    sql += ' ORDER BY r.created_at DESC';
    const [rows] = await pool.query(sql, params);
    return rows;
  },

  async create(licenseId, { notes = null, document_url = null } = {}, actor = {}) {
    const [licenses] = await pool.query(
      `SELECT l.id, l.employee_id, l.license_number, e.employee_code
       FROM Medical_Licenses l JOIN Employees e ON e.id = l.employee_id WHERE l.id = ? LIMIT 1`,
      [licenseId]
    );
    const license = licenses[0];
    if (!license) throw denied('Không tìm thấy giấy phép hành nghề.', 404);
    if (license.employee_code !== actor.employee_code && !hasAnyRole(actor, ROLE_GROUPS.HR_OPERATIONS)) {
      throw denied('Chỉ nhân viên sở hữu hồ sơ hoặc HR mới được mở yêu cầu gia hạn.');
    }
    const [active] = await pool.query(
      `SELECT id FROM License_Renewal_Requests WHERE license_id = ? AND status IN ('PREPARING','SUBMITTED','UNDER_REVIEW') LIMIT 1`,
      [licenseId]
    );
    if (active.length) throw denied('Đã có yêu cầu gia hạn đang xử lý cho giấy phép này.', 409);
    const id = randomUUID();
    await pool.execute(
      `INSERT INTO License_Renewal_Requests (id, license_id, status, notes, document_url, created_by)
       VALUES (?, ?, 'PREPARING', ?, ?, ?)`,
      [id, licenseId, notes, document_url, actor.employee_code]
    );
    await auditService.logAudit({ actor_id: actor.employee_code, actor_name: actor.name, action: 'CREATE_LICENSE_RENEWAL', resource_type: 'License_Renewal_Requests', resource_id: id, new_values: { license_id: licenseId, license_number: license.license_number, status: 'PREPARING' }, ip_address: actor.ip });
    return { id, license_id: licenseId, status: 'PREPARING' };
  },

  async updateStatus(id, { status, notes = null, document_url = null, new_license_id = null } = {}, actor = {}) {
    const isHr = hasAnyRole(actor, ROLE_GROUPS.HR_OPERATIONS);
    const transitions = {
      PREPARING: ['SUBMITTED'],
      SUBMITTED: ['UNDER_REVIEW', 'REJECTED'],
      UNDER_REVIEW: ['APPROVED', 'REJECTED']
    };
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const [rows] = await connection.query(
        `SELECT r.*, l.employee_id, l.license_number, l.expiration_date, e.employee_code AS staff_id
         FROM License_Renewal_Requests r JOIN Medical_Licenses l ON l.id = r.license_id
         JOIN Employees e ON e.id = l.employee_id
         WHERE r.id = ? FOR UPDATE`, [id]
      );
      const request = rows[0];
      if (!request) throw denied('Không tìm thấy yêu cầu gia hạn.', 404);
      if (!(isHr || (status === 'SUBMITTED' && actor.employee_code === request.staff_id))) throw denied('Chỉ chủ hồ sơ được nộp yêu cầu; HR xử lý các bước còn lại.');
      if (!(transitions[request.status] || []).includes(status)) throw denied(`Không thể chuyển yêu cầu từ ${request.status} sang ${status}.`, 409);
      if (status === 'APPROVED') {
        if (!new_license_id) throw denied('Cần chọn giấy phép mới đã xác minh trước khi hoàn tất gia hạn.', 400);
        const [newLicenses] = await connection.query(
          `SELECT id, employee_id, verification_status, expiration_date, scope_verified FROM Medical_Licenses WHERE id = ? LIMIT 1 FOR UPDATE`,
          [new_license_id]
        );
        const nextLicense = newLicenses[0];
        if (!nextLicense || Number(nextLicense.employee_id) !== Number(request.employee_id) || nextLicense.verification_status !== 'VERIFIED' || !nextLicense.scope_verified || dateOnly(nextLicense.expiration_date) <= dateOnly(request.expiration_date)) {
          throw denied('Giấy phép mới phải thuộc cùng nhân viên, đã xác minh cả phạm vi hành nghề và có hạn dài hơn giấy phép cũ.', 400);
        }
      }
      await connection.execute(
        `UPDATE License_Renewal_Requests
         SET status = ?, notes = COALESCE(?, notes), document_url = COALESCE(?, document_url),
             new_license_id = COALESCE(?, new_license_id),
             submitted_at = IF(? = 'SUBMITTED', CURRENT_TIMESTAMP, submitted_at),
             reviewed_by = IF(? IN ('APPROVED','REJECTED'), ?, reviewed_by),
             reviewed_at = IF(? IN ('APPROVED','REJECTED'), CURRENT_TIMESTAMP, reviewed_at)
         WHERE id = ?`,
        [status, notes, document_url, new_license_id, status, status, actor.employee_code, status, id]
      );
      await connection.commit();
      await auditService.logAudit({ actor_id: actor.employee_code, actor_name: actor.name, action: 'UPDATE_LICENSE_RENEWAL', resource_type: 'License_Renewal_Requests', resource_id: id, old_values: { status: request.status }, new_values: { status, notes, document_url, new_license_id }, ip_address: actor.ip });
      return { id, status, new_license_id };
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }
};

export default licenseRenewalService;
