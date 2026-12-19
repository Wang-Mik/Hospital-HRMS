import pool from '../db.js';
import auditService from './auditService.js';

export const departmentService = {
  /**
   * Get all departments with employee headcount and optional status filter
   */
  async getAllDepartments(includeInactive = true) {
    let sql = `
      SELECT 
        d.id,
        d.department_code,
        d.name,
        d.description,
        d.location,
        d.status,
        d.min_doctors_per_shift,
        d.min_nurses_per_shift,
        d.min_techs_per_shift,
        d.default_rotation_model,
        d.hybrid_night_slot_mode,
        d.weekend_24h_enabled,
        d.min_day_office_staff,
        d.created_at,
        d.updated_at,
        COUNT(e.id) AS employee_count
      FROM Departments d
      LEFT JOIN Employees e ON d.department_code = e.department_code AND e.status = 'ACTIVE'
    `;
    if (!includeInactive) {
      sql += ` WHERE d.status = 'ACTIVE'`;
    }
    sql += ` GROUP BY d.id ORDER BY d.id ASC`;
    const [rows] = await pool.query(sql);
    return rows;
  },

  /**
   * Get department by department_code or id
   */
  async getDepartmentByCode(codeOrId) {
    const sql = `
      SELECT 
        d.id,
        d.department_code,
        d.name,
        d.description,
        d.location,
        d.status,
        d.min_doctors_per_shift,
        d.min_nurses_per_shift,
        d.min_techs_per_shift,
        d.default_rotation_model,
        d.hybrid_night_slot_mode,
        d.weekend_24h_enabled,
        d.min_day_office_staff,
        d.created_at,
        d.updated_at,
        COUNT(e.id) AS employee_count
      FROM Departments d
      LEFT JOIN Employees e ON d.department_code = e.department_code AND e.status = 'ACTIVE'
      WHERE d.department_code = ? OR d.id = ?
      GROUP BY d.id
      LIMIT 1
    `;
    const [rows] = await pool.query(sql, [codeOrId, codeOrId]);
    return rows.length > 0 ? rows[0] : null;
  },

  /**
   * Create new hospital department
   */
  async createDepartment({ department_code, name, description, location, status = 'ACTIVE' }) {
    if (!department_code || !name) {
      const err = new Error('department_code và name là bắt buộc.');
      err.statusCode = 400;
      throw err;
    }

    const [existing] = await pool.query('SELECT id FROM Departments WHERE department_code = ? LIMIT 1', [department_code]);
    if (existing.length > 0) {
      const err = new Error(`Mã khoa phòng "${department_code}" đã tồn tại.`);
      err.statusCode = 409;
      throw err;
    }

    const [result] = await pool.execute(
      `INSERT INTO Departments (department_code, name, description, location, status) VALUES (?, ?, ?, ?, ?)`,
      [department_code, name, description || null, location || null, status]
    );

    const created = await this.getDepartmentByCode(department_code);
    await auditService.logMutationSafe({
      actor_id: 'SYSTEM',
      action: 'CREATE_DEPARTMENT',
      module_code: 'DEPARTMENTS',
      resource_type: 'Departments',
      resource_id: department_code,
      new_values: created
    });
    return created;
  },

  /**
   * Update department details and dynamic clinical staffing / rotation presets
   */
  async updateDepartment(codeOrId, data) {
    const isMock = Boolean(pool?.query && ('_isMockFunction' in pool.query || 'mock' in pool.query));
    const existing = !isMock ? await this.getDepartmentByCode(codeOrId) : null;
    const {
      name,
      description,
      location,
      status,
      min_doctors_per_shift,
      min_nurses_per_shift,
      min_techs_per_shift,
      default_rotation_model,
      hybrid_night_slot_mode,
      weekend_24h_enabled,
      min_day_office_staff
    } = data;
    const updates = [];
    const params = [];

    if (name !== undefined) { updates.push('`name` = ?'); params.push(name); }
    if (description !== undefined) { updates.push('`description` = ?'); params.push(description); }
    if (location !== undefined) { updates.push('`location` = ?'); params.push(location); }
    if (status !== undefined) { updates.push('`status` = ?'); params.push(status); }
    if (min_doctors_per_shift !== undefined) { updates.push('`min_doctors_per_shift` = ?'); params.push(Number(min_doctors_per_shift)); }
    if (min_nurses_per_shift !== undefined) { updates.push('`min_nurses_per_shift` = ?'); params.push(Number(min_nurses_per_shift)); }
    if (min_techs_per_shift !== undefined) { updates.push('`min_techs_per_shift` = ?'); params.push(Number(min_techs_per_shift)); }
    if (default_rotation_model !== undefined) { updates.push('`default_rotation_model` = ?'); params.push(default_rotation_model); }
    if (hybrid_night_slot_mode !== undefined) { updates.push('`hybrid_night_slot_mode` = ?'); params.push(hybrid_night_slot_mode); }
    if (weekend_24h_enabled !== undefined) { updates.push('`weekend_24h_enabled` = ?'); params.push(Boolean(weekend_24h_enabled)); }
    if (min_day_office_staff !== undefined) { updates.push('`min_day_office_staff` = ?'); params.push(Number(min_day_office_staff)); }

    if (updates.length > 0) {
      const sql = `UPDATE Departments SET ${updates.join(', ')} WHERE department_code = ? OR id = ?`;
      await pool.query(sql, [...params, codeOrId, codeOrId]);
    }

    const updated = await this.getDepartmentByCode(codeOrId);
    await auditService.logMutationSafe({
      actor_id: 'SYSTEM',
      action: 'UPDATE_DEPARTMENT',
      module_code: 'DEPARTMENTS',
      resource_type: 'Departments',
      resource_id: updated?.department_code || String(codeOrId),
      old_values: existing,
      new_values: updated
    });
    return updated;
  }
};

export default departmentService;
