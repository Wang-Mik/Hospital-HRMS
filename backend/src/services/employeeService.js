import { randomUUID } from 'crypto';
import pool from '../db.js';
import { buildClinicalTitlePrefix } from './surgeIntelligenceService.js';
import auditService from './auditService.js';

export const employeeService = {
  /**
   * Get all employees with department details and optional filters
   */
  async getAllEmployees(filters = {}) {
    const { department_code, department_id, role, status, search } = filters;
    let sql = `
      SELECT 
        e.id,
        e.employee_code,
        e.first_name,
        e.last_name,
        e.email,
        e.phone,
        e.avatar_url,
        e.dob,
        e.gender,
        e.marital_status,
        e.national_id,
        e.nationality,
        e.personal_email,
        e.personal_phone,
        e.home_phone,
        e.home_address,
        e.district,
        e.city_province,
        e.postal_code,
        e.work_location,
        e.office_location,
        e.department_code,
        d.id AS department_id,
        d.name AS department_name,
        e.role,
        e.specialty,
        e.academic_title,
        e.job_category_code,
        e.professional_scope,
        e.hire_date,
        e.status,
        (
          SELECT ad.degree_level
          FROM Academic_Degrees ad
          WHERE ad.staff_id = e.employee_code
          ORDER BY FIELD(ad.degree_level, 'DOCTORATE', 'SPECIALIST_2', 'SPECIALIST_1', 'MASTER', 'BACHELOR', 'COLLEGE', 'OTHER') ASC
          LIMIT 1
        ) AS highest_degree_level,
        e.created_at,
        e.updated_at
      FROM Employees e
      LEFT JOIN Departments d ON e.department_code = d.department_code
      WHERE 1=1
    `;
    const params = [];

    if (department_code) {
      sql += ` AND e.department_code = ?`;
      params.push(department_code);
    } else if (department_id) {
      sql += ` AND (d.id = ? OR e.department_code = ?)`;
      params.push(department_id, String(department_id));
    }
    if (role) {
      sql += ` AND e.role = ?`;
      params.push(role);
    }
    if (status) {
      sql += ` AND e.status = ?`;
      params.push(status);
    }
    if (search) {
      sql += ` AND (e.first_name LIKE ? OR e.last_name LIKE ? OR e.employee_code LIKE ? OR e.email LIKE ?)`;
      const term = `%${search}%`;
      params.push(term, term, term, term);
    }

    const limitVal = Math.min(Math.max(Number(filters.limit) || 100, 1), 500);
    sql += ` ORDER BY e.id ASC LIMIT ?`;
    params.push(limitVal);
    const [rows] = await pool.query(sql, params);

    return (rows || []).map((row) => ({
      ...row,
      highest_degree_level: row.highest_degree_level || null,
      clinical_title_prefix: buildClinicalTitlePrefix(row.role, row.highest_degree_level || null)
    }));
  },

  /**
   * Get employee by ID, UUID, or employee_code with active medical licenses
   */
  async getEmployeeById(id) {
    const isNumeric = /^\d+$/.test(String(id));
    const whereClause = isNumeric ? 'e.id = ?' : 'e.employee_code = ?';

    const employeeQuery = `
      SELECT 
        e.id,
        e.employee_code,
        e.first_name,
        e.last_name,
        e.email,
        e.phone,
        e.avatar_url,
        e.dob,
        e.gender,
        e.marital_status,
        e.national_id,
        e.nationality,
        e.personal_email,
        e.personal_phone,
        e.home_phone,
        e.home_address,
        e.district,
        e.city_province,
        e.postal_code,
        e.work_location,
        e.office_location,
        e.department_code,
        d.id AS department_id,
        d.name AS department_name,
        e.role,
        e.specialty,
        e.academic_title,
        e.job_category_code,
        e.professional_scope,
        e.hire_date,
        e.status,
        (
          SELECT ad.degree_level
          FROM Academic_Degrees ad
          WHERE ad.staff_id = e.employee_code
          ORDER BY FIELD(ad.degree_level, 'DOCTORATE', 'SPECIALIST_2', 'SPECIALIST_1', 'MASTER', 'BACHELOR', 'COLLEGE', 'OTHER') ASC
          LIMIT 1
        ) AS highest_degree_level,
        e.created_at,
        e.updated_at
      FROM Employees e
      LEFT JOIN Departments d ON e.department_code = d.department_code
      WHERE ${whereClause}
      LIMIT 1
    `;

    const [employeeRows] = await pool.query(employeeQuery, [id]);
    if (employeeRows.length === 0) return null;

    const employee = employeeRows[0];

    const licensesQuery = `
      SELECT 
        id,
        employee_id,
        license_type,
        license_number,
        issuing_authority,
        issue_date,
        expiration_date,
        verification_status,
        document_url,
        notes,
        created_at,
        updated_at
      FROM Medical_Licenses
      WHERE employee_id = ?
        AND expiration_date >= CURDATE()
        AND verification_status != 'REVOKED'
      ORDER BY expiration_date ASC
    `;

    const [licenseRows] = await pool.query(licensesQuery, [employee.id]);

    return {
      ...employee,
      highest_degree_level: employee.highest_degree_level || null,
      clinical_title_prefix: buildClinicalTitlePrefix(employee.role, employee.highest_degree_level || null),
      active_medical_licenses: licenseRows
    };
  },

  /**
   * Create new employee with optional licenses in a transaction
   */
  async createEmployee(data) {
    const {
      employee_code,
      first_name,
      last_name,
      email,
      phone = null,
      department_code = null,
      department_id = null,
      role = 'STAFF',
      specialty = null,
      academic_title = null,
      job_category_code = null,
      professional_scope = null,
      academic_degree = null,
      hire_date = null,
      status = 'ACTIVE',
      medical_licenses = []
    } = data;

    const connection = await pool.getConnection();

    try {
      await connection.beginTransaction();

      // Check duplicates
      const checkSql = `
        SELECT id, employee_code, email 
        FROM Employees 
        WHERE employee_code = ? OR email = ? 
        LIMIT 1
      `;
      const [existing] = await connection.query(checkSql, [employee_code, email]);

      if (existing.length > 0) {
        await connection.rollback();
        const field = existing[0].employee_code === employee_code ? 'employee_code' : 'email';
        const err = new Error(`An employee with this ${field} already exists.`);
        err.statusCode = 409;
        throw err;
      }

      // Check department existence
      let resolvedDeptCode = department_code || null;
      let resolvedDeptId = department_id || null;
      const targetDept = department_code || department_id;

      if (targetDept) {
        const [deptCheck] = await connection.query(
          'SELECT id, department_code FROM Departments WHERE department_code = ? OR id = ? LIMIT 1',
          [targetDept, targetDept]
        );
        if (deptCheck.length === 0) {
          await connection.rollback();
          const err = new Error(`Department with ID or code ${targetDept} does not exist.`);
          err.statusCode = 400;
          throw err;
        }
        resolvedDeptCode = deptCheck[0]?.department_code || (typeof targetDept === 'string' && targetDept.startsWith('DEP-') ? targetDept : 'DEP-CAPCUU');
        resolvedDeptId = deptCheck[0]?.id || (typeof department_id === 'number' ? department_id : 1);
      }

      // Insert employee
      const insertSql = `
        INSERT INTO Employees (
          employee_code, first_name, last_name, email, phone, department_code, role, specialty,
          academic_title, job_category_code, professional_scope, hire_date, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `;

      const [insertResult] = await connection.execute(insertSql, [
        employee_code,
        first_name,
        last_name,
        email,
        phone,
        resolvedDeptCode,
        role,
        specialty,
        academic_title,
        job_category_code,
        professional_scope,
        hire_date,
        status
      ]);

      const newEmployeeId = insertResult.insertId;
      const insertedLicenses = [];

      if (academic_degree?.degree_level && academic_degree.degree_name && academic_degree.institution_name && academic_degree.graduation_year) {
        await connection.execute(
          `INSERT INTO Academic_Degrees (id, staff_id, degree_level, degree_name, institution_name, graduation_year)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [randomUUID(), employee_code, academic_degree.degree_level, academic_degree.degree_name, academic_degree.institution_name, Number(academic_degree.graduation_year)]
        );
      }

      if (Array.isArray(medical_licenses) && medical_licenses.length > 0) {
        const insertLicSql = `
          INSERT INTO Medical_Licenses (
            employee_id, license_type, license_number, issuing_authority, issue_date, expiration_date, verification_status, document_url, notes
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `;

        for (const lic of medical_licenses) {
          if (lic.license_type && lic.license_number && lic.issue_date && lic.expiration_date) {
            const [licResult] = await connection.execute(insertLicSql, [
              newEmployeeId,
              lic.license_type,
              lic.license_number,
              lic.issuing_authority || null,
              lic.issue_date,
              lic.expiration_date,
              lic.verification_status || 'PENDING',
              lic.document_url || null,
              lic.notes || null
            ]);
            insertedLicenses.push({
              id: licResult.insertId,
              employee_id: newEmployeeId,
              ...lic
            });
          }
        }
      }

      await connection.commit();

      return {
        id: newEmployeeId,
        employee_code,
        first_name,
        last_name,
        email,
        phone,
        department_code: resolvedDeptCode,
        department_id: resolvedDeptId,
        role,
        specialty,
        academic_title,
        job_category_code,
        professional_scope,
        hire_date,
        status,
        medical_licenses: insertedLicenses
      };
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  },

  /**
   * Add emergency contact
   */
  async addEmergencyContact(data) {
    const { staff_id, contact_name, relationship, phone_number, priority = 'Primary (Ưu tiên 1)' } = data;
    const contactId = randomUUID();

    const insertSql = `
      INSERT INTO Emergency_Contacts (id, staff_id, contact_name, relationship, phone_number, priority)
      VALUES (?, ?, ?, ?, ?, ?)
    `;

    await pool.execute(insertSql, [
      contactId,
      staff_id,
      contact_name,
      relationship,
      phone_number,
      priority
    ]);

    return {
      id: contactId,
      staff_id,
      contact_name,
      relationship,
      phone_number,
      priority
    };
  },

  /**
   * Get emergency contacts by staff ID
   */
  async getEmergencyContacts(staffId) {
    const sql = `
      SELECT id, staff_id, contact_name, relationship, phone_number, priority, created_at, updated_at
      FROM Emergency_Contacts
      WHERE staff_id = ?
      ORDER BY created_at DESC
    `;
    const [rows] = await pool.query(sql, [staffId]);
    return rows;
  },

  /**
   * Delete an emergency contact
   */
  async deleteEmergencyContact(contactId, staffId) {
    const sql = `DELETE FROM Emergency_Contacts WHERE id = ? AND staff_id = ?`;
    await pool.query(sql, [contactId, staffId]);
    return { success: true, message: 'Emergency contact removed successfully' };
  },

  /**
   * Update self-service profile information for an employee
   * Only allows modifying self-service personal fields. Protects HR enterprise fields.
   */
  async updateProfile(staffId, data) {
    const allowedFields = [
      'avatar_url',
      'marital_status',
      'personal_email',
      'personal_phone',
      'home_phone',
      'home_address',
      'district',
      'city_province',
      'postal_code'
    ];

    const updates = [];
    const params = [];

    for (const field of allowedFields) {
      if (data[field] !== undefined) {
        updates.push(`\`${field}\` = ?`);
        params.push(data[field]);
      }
    }

    if (updates.length > 0) {
      const isNumeric = /^\d+$/.test(String(staffId));
      const whereClause = isNumeric ? 'id = ?' : 'employee_code = ?';
      const sql = `UPDATE Employees SET ${updates.join(', ')} WHERE ${whereClause}`;
      await pool.query(sql, [...params, staffId]);
    }

    return await this.getEmployeeById(staffId);
  },

  /**
   * Update employee avatar
   */
  async updateAvatar(staffId, avatarUrl) {
    const isNumeric = /^\d+$/.test(String(staffId));
    const whereClause = isNumeric ? 'id = ?' : 'employee_code = ?';
    const sql = `UPDATE Employees SET avatar_url = ? WHERE ${whereClause}`;
    await pool.query(sql, [avatarUrl, staffId]);
    return await this.getEmployeeById(staffId);
  },

  /**
   * Upload document
   */
  async uploadDocument(data) {
    const { staff_id, document_name, document_type = 'OTHER', file_url } = data;
    const documentId = randomUUID();

    const insertSql = `
      INSERT INTO Documents (id, staff_id, document_name, document_type, file_url)
      VALUES (?, ?, ?, ?, ?)
    `;

    await pool.execute(insertSql, [
      documentId,
      staff_id,
      document_name,
      document_type,
      file_url
    ]);

    return {
      id: documentId,
      staff_id,
      document_name,
      document_type,
      file_url
    };
  },

  /**
   * Get documents by staff ID
   */
  async getDocuments(staffId) {
    const sql = `
      SELECT id, staff_id, document_name, document_type, file_url, uploaded_at, created_at, updated_at
      FROM Documents
      WHERE staff_id = ?
      ORDER BY uploaded_at DESC
    `;
    const [rows] = await pool.query(sql, [staffId]);
    return rows;
  },

  /**
   * Get all medical licenses with employee and department info
   */
  async getAllLicenses(filters = {}) {
    const { status, employee_id, search } = filters;
    let sql = `
      SELECT 
        l.id,
        l.employee_id,
        e.employee_code AS staff_code,
        CONCAT(e.last_name, ' ', e.first_name) AS staff_name,
        d.name AS department_name,
        e.department_code,
        l.license_type,
        l.license_number,
        l.issuing_authority,
        l.issue_date,
        l.expiration_date,
        DATEDIFF(l.expiration_date, CURDATE()) AS days_until_expiry,
        l.verification_status,
        l.specialty_code,
        l.department_scope_json,
        l.scope_verified,
        l.document_url,
        l.notes,
        l.created_at,
        l.updated_at
      FROM Medical_Licenses l
      JOIN Employees e ON l.employee_id = e.id
      LEFT JOIN Departments d ON e.department_code = d.department_code
      WHERE 1=1
    `;
    const params = [];
    if (status) {
      sql += ` AND l.verification_status = ?`;
      params.push(status);
    }
    if (employee_id) {
      sql += ` AND l.employee_id = ?`;
      params.push(employee_id);
    }
    if (search) {
      sql += ` AND (l.license_number LIKE ? OR l.license_type LIKE ? OR e.first_name LIKE ? OR e.last_name LIKE ? OR e.employee_code LIKE ?)`;
      params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
    }
    sql += ` ORDER BY l.expiration_date ASC`;

    const [rows] = await pool.query(sql, params);
    return rows;
  },

  /**
   * Create new medical license
   */
  async createLicense(data) {
    const {
      employee_id,
      staff_code,
      license_type,
      license_number,
      issuing_authority,
      issue_date,
      expiration_date,
      verification_status = 'VERIFIED',
      specialty_code = null,
      department_scope_json = null,
      scope_verified = false,
      document_url = null,
      notes = null
    } = data;

    let targetEmpId = employee_id;
    if (!targetEmpId && staff_code) {
      const [empRows] = await pool.query('SELECT id FROM Employees WHERE employee_code = ?', [staff_code]);
      if (empRows.length > 0) {
        targetEmpId = empRows[0].id;
      }
    }

    if (!targetEmpId) {
      throw new Error('Employee ID or valid staff_code is required');
    }

    const [result] = await pool.query(
      `INSERT INTO Medical_Licenses (employee_id, license_type, license_number, issuing_authority, issue_date, expiration_date, verification_status, specialty_code, department_scope_json, scope_verified, document_url, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        targetEmpId,
        license_type,
        license_number,
        issuing_authority || null,
        issue_date || new Date().toISOString().slice(0, 10),
        expiration_date,
        verification_status,
        specialty_code,
        department_scope_json ? JSON.stringify(department_scope_json) : null,
        Boolean(scope_verified),
        document_url,
        notes
      ]
    );

    const [created] = await pool.query(
      `SELECT 
        l.*,
        e.employee_code AS staff_code,
        CONCAT(e.last_name, ' ', e.first_name) AS staff_name,
        d.name AS department_name
       FROM Medical_Licenses l
       JOIN Employees e ON l.employee_id = e.id
       LEFT JOIN Departments d ON e.department_code = d.department_code
       WHERE l.id = ?`,
      [result.insertId]
    );

    return created[0];
  },

  /**
   * Update verification status of a medical license
   */
  async updateLicenseStatus(licenseId, status) {
    const validStatuses = ['PENDING', 'VERIFIED', 'EXPIRED', 'REVOKED'];
    if (!validStatuses.includes(status)) {
      const err = new Error(`Invalid status: ${status}. Must be one of: ${validStatuses.join(', ')}`);
      err.statusCode = 400;
      throw err;
    }

    await pool.query(
      'UPDATE Medical_Licenses SET verification_status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
      [status, licenseId]
    );

    const [rows] = await pool.query(`
      SELECT 
        l.*,
        e.employee_code AS staff_code,
        CONCAT(e.last_name, ' ', e.first_name) AS staff_name,
        d.name AS department_name
      FROM Medical_Licenses l
      JOIN Employees e ON l.employee_id = e.id
      LEFT JOIN Departments d ON e.department_code = d.department_code
      WHERE l.id = ?
    `, [licenseId]);

    return rows[0] || null;
  },

  async updateLicenseScope(licenseId, { specialty_code, department_scope_json, verified = false }, actor = {}) {
    if (!specialty_code || !Array.isArray(department_scope_json) || department_scope_json.length === 0 || department_scope_json.some((value) => !String(value || '').trim())) {
      const error = new Error('Cần ghi rõ chuyên khoa/phạm vi giấy phép và ít nhất một khoa/phòng được phép hành nghề.');
      error.statusCode = 400;
      throw error;
    }
    const [beforeRows] = await pool.query('SELECT id, specialty_code, department_scope_json, scope_verified, verification_status FROM Medical_Licenses WHERE id = ? LIMIT 1', [licenseId]);
    if (!beforeRows.length) { const error = new Error('Không tìm thấy giấy phép hành nghề.'); error.statusCode = 404; throw error; }
    await pool.execute(
      `UPDATE Medical_Licenses SET specialty_code = ?, department_scope_json = ?, scope_verified = ?,
         verification_status = CASE WHEN verification_status IN ('PENDING','VERIFIED') THEN IF(? = TRUE, 'VERIFIED', 'PENDING') ELSE verification_status END,
         updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      [String(specialty_code).trim(), JSON.stringify([...new Set(department_scope_json.map((value) => String(value).trim()))]), Boolean(verified), Boolean(verified), licenseId]
    );
    const [rows] = await pool.query(
      `SELECT l.*, e.employee_code AS staff_code, CONCAT(e.last_name, ' ', e.first_name) AS staff_name
       FROM Medical_Licenses l JOIN Employees e ON e.id = l.employee_id WHERE l.id = ?`, [licenseId]
    );
    await auditService.logAudit({ actor_id: actor.employee_code, actor_name: actor.name, action: 'VERIFY_LICENSE_SCOPE', resource_type: 'Medical_Licenses', resource_id: licenseId, old_values: beforeRows[0], new_values: { specialty_code, department_scope_json, scope_verified: Boolean(verified), verification_status: verified ? 'VERIFIED' : 'PENDING' }, ip_address: actor.ip });
    return rows[0];
  },

  /**
   * Full HR Admin update for an employee - unlocks all fields
   */
  async adminUpdateEmployee(id, data) {
    const isNumeric = /^\d+$/.test(String(id));
    const whereClause = isNumeric ? 'id = ?' : 'employee_code = ?';

    const allowedFields = [
      'first_name',
      'last_name',
      'email',
      'phone',
      'avatar_url',
      'dob',
      'gender',
      'marital_status',
      'national_id',
      'nationality',
      'personal_email',
      'personal_phone',
      'home_phone',
      'home_address',
      'district',
      'city_province',
      'postal_code',
      'work_location',
      'office_location',
      'department_code',
      'role',
      'specialty',
      'academic_title',
      'job_category_code',
      'professional_scope',
      'hire_date',
      'status'
    ];

    const updates = [];
    const params = [];

    for (const field of allowedFields) {
      if (data[field] !== undefined) {
        updates.push(`\`${field}\` = ?`);
        params.push(data[field] === '' ? null : data[field]);
      }
    }

    if (updates.length > 0) {
      const sql = `UPDATE Employees SET ${updates.join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE ${whereClause}`;
      await pool.query(sql, [...params, id]);
    }

    return await this.getEmployeeById(id);
  },

  /**
   * Get complete clinical personnel dossier (Bằng cấp, CCHN, CME, Hợp đồng, Bảo hiểm, Khen thưởng/Kỷ luật, KPI, Lương)
   */
  async getEmployeeFullDossier(idOrCode, requester = null) {
    const employee = await this.getEmployeeById(idOrCode);
    if (!employee) return null;

    const staffCode = employee.employee_code;
    const empNumericId = employee.id;

    // 1. Academic Degrees
    const [degrees] = await pool.query(
      `SELECT * FROM Academic_Degrees WHERE staff_id = ? ORDER BY graduation_year DESC`,
      [staffCode]
    );

    // 2. Medical Licenses (CCHN)
    const [licenses] = await pool.query(
      `SELECT *, DATEDIFF(expiration_date, CURDATE()) AS days_until_expiry FROM Medical_Licenses WHERE employee_id = ? ORDER BY expiration_date ASC`,
      [empNumericId]
    );

    // 3. Specialized Certifications & CME
    const [certifications] = await pool.query(
      `SELECT * FROM Specialized_Certifications WHERE staff_id = ? ORDER BY issue_date DESC`,
      [staffCode]
    );

    // 4. Employment Contracts
    const [contracts] = await pool.query(
      `SELECT *, DATEDIFF(end_date, CURDATE()) AS days_until_expiry FROM Employment_Contracts WHERE staff_id = ? ORDER BY start_date DESC`,
      [staffCode]
    );

    // 5. Social Insurances
    const [insurances] = await pool.query(
      `SELECT * FROM Social_Insurances WHERE staff_id = ? LIMIT 1`,
      [staffCode]
    );

    // 6. Commendations & Disciplines
    const [records] = await pool.query(
      `SELECT * FROM Commendations_Disciplines WHERE staff_id = ? ORDER BY decision_date DESC`,
      [staffCode]
    );

    // 7. Monthly KPIs (recent 12 months)
    const [kpis] = await pool.query(
      `SELECT * FROM Monthly_KPIs WHERE staff_id = ? ORDER BY kpi_month DESC LIMIT 12`,
      [staffCode]
    );

    // 8. Pay Rate & Increment Date
    const [payRates] = await pool.query(
      `SELECT * FROM Pay_Rates WHERE staff_id = ? LIMIT 1`,
      [staffCode]
    );

    let payRateData = payRates[0] || null;
    if (payRateData && payRateData.is_salary_increment_hidden) {
      const isManager = requester && (requester.role === 'SUPER_ADMIN' || requester.role === 'HR_MANAGER');
      if (!isManager) {
        payRateData = {
          ...payRateData,
          last_salary_increment_date: null
        };
      }
    }

    return {
      ...employee,
      academic_degrees: degrees || [],
      medical_licenses: licenses || [],
      specialized_certifications: certifications || [],
      employment_contracts: contracts || [],
      social_insurances: insurances[0] || null,
      commendations_disciplines: records || [],
      monthly_kpis: kpis || [],
      pay_rate: payRateData
    };
  },

  /**
   * Add an academic degree for an employee
   */
  async addAcademicDegree(staffId, data) {
    const {
      degree_level = 'BACHELOR',
      degree_name,
      institution_name,
      graduation_year,
      classification = 'Giỏi',
      degree_number = null,
      document_url = null
    } = data;

    if (!degree_name || !institution_name || !graduation_year) {
      throw new Error('Vui lòng cung cấp đầy đủ tên văn bằng, cơ sở đào tạo và năm tốt nghiệp');
    }

    const degreeId = randomUUID();

    await pool.query(
      `INSERT INTO Academic_Degrees (id, staff_id, degree_level, degree_name, institution_name, graduation_year, classification, degree_number, document_url)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [degreeId, staffId, degree_level, degree_name, institution_name, graduation_year, classification, degree_number, document_url]
    );

    const [rows] = await pool.query(`SELECT * FROM Academic_Degrees WHERE id = ?`, [degreeId]);
    return rows[0];
  },

  /**
   * Delete an academic degree
   */
  async deleteAcademicDegree(staffId, degreeId) {
    const [result] = await pool.query(
      `DELETE FROM Academic_Degrees WHERE id = ? AND staff_id = ?`,
      [degreeId, staffId]
    );
    return result.affectedRows > 0;
  },

  /**
   * Add a specialized certification (CME)
   */
  async addSpecializedCertification(staffId, data) {
    const {
      certificate_name,
      issuing_organization,
      issue_date,
      expiration_date = null,
      certificate_code = null,
      cme_hours = 0,
      document_url = null
    } = data;

    if (!certificate_name || !issuing_organization || !issue_date) {
      throw new Error('Vui lòng cung cấp đầy đủ tên chứng chỉ, cơ quan cấp và ngày cấp');
    }

    const certId = randomUUID();

    await pool.query(
      `INSERT INTO Specialized_Certifications (id, staff_id, certificate_name, issuing_organization, issue_date, expiration_date, certificate_code, cme_hours, document_url)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [certId, staffId, certificate_name, issuing_organization, issue_date, expiration_date || null, certificate_code, cme_hours, document_url]
    );

    const [rows] = await pool.query(`SELECT * FROM Specialized_Certifications WHERE id = ?`, [certId]);
    return rows[0];
  },

  /**
   * Delete a specialized certification
   */
  async deleteSpecializedCertification(staffId, certId) {
    const [result] = await pool.query(
      `DELETE FROM Specialized_Certifications WHERE id = ? AND staff_id = ?`,
      [certId, staffId]
    );
    return result.affectedRows > 0;
  }
};

export default employeeService;
