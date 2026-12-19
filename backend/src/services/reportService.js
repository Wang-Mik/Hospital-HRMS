import pool from '../db.js';
import configService, { resolveEmployeeCompensationPolicy, resolveKpiConfig } from './configService.js';

export const reportService = {
  async getIndividualReport(staffId, filters = {}) {
    const { month = null, start_date = null, end_date = null } = filters;

    const [empRows] = await pool.query(
      `SELECT e.*, d.name AS department_name
       FROM Employees e
       LEFT JOIN Departments d ON e.department_code = d.department_code
       WHERE e.employee_code = ? LIMIT 1`,
      [staffId]
    );
    if (!empRows || empRows.length === 0) {
      const err = new Error(`Không tìm thấy nhân sự với mã: ${staffId}`);
      err.statusCode = 404;
      throw err;
    }
    const employee = empRows[0];

    const [
      [licenses],
      [contracts],
      [payRates],
      [payslips],
      [kpis],
      [commendations],
      [attendances],
      [adjustments],
      [disputes],
      [leaves],
      policy,
      scopes,
      tiers,
      kpiConfigs
    ] = await Promise.all([
      pool.query('SELECT *, DATEDIFF(expiration_date, CURDATE()) AS days_until_expiry FROM Medical_Licenses WHERE employee_id = ?', [employee.id]),
      pool.query('SELECT *, DATEDIFF(end_date, CURDATE()) AS days_until_expiry FROM Employment_Contracts WHERE staff_id = ? ORDER BY start_date DESC', [staffId]),
      pool.query('SELECT * FROM Pay_Rates WHERE staff_id = ? LIMIT 1', [staffId]),
      pool.query(
        `SELECT ps.*, pr.start_date AS run_start_date, pr.end_date AS run_end_date, pr.status AS run_status
         FROM Pay_Slips ps
         LEFT JOIN Payroll_Runs pr ON ps.run_id = pr.id
         WHERE ps.staff_id = ?
         ORDER BY ps.created_at DESC`,
        [staffId]
      ),
      pool.query('SELECT * FROM Monthly_KPIs WHERE staff_id = ? ORDER BY kpi_month DESC', [staffId]),
      pool.query('SELECT * FROM Commendations_Disciplines WHERE staff_id = ? ORDER BY decision_date DESC', [staffId]),
      pool.query(
        `SELECT * FROM Attendances
         WHERE staff_id = ?
           ${month ? "AND DATE_FORMAT(clock_in_time, '%Y-%m') = ?" : ''}
           ${start_date && end_date ? 'AND clock_in_time BETWEEN ? AND ?' : ''}
         ORDER BY clock_in_time DESC LIMIT 100`,
        month ? [staffId, month] : start_date && end_date ? [staffId, `${start_date} 00:00:00`, `${end_date} 23:59:59`] : [staffId]
      ),
      pool.query('SELECT * FROM Attendance_Adjustments WHERE staff_id = ? ORDER BY created_at DESC LIMIT 50', [staffId]),
      pool.query('SELECT * FROM PaySlip_Disputes WHERE staff_id = ? ORDER BY created_at DESC LIMIT 50', [staffId]),
      pool.query('SELECT * FROM Leave_Requests WHERE staff_id = ? ORDER BY start_date DESC LIMIT 50', [staffId]),
      configService.getHospitalPolicy(),
      configService.getPayrollScopeOverrides(),
      configService.getSeniorityTiers(),
      configService.getKpiConfigs()
    ]);

    const effectivePolicy = resolveEmployeeCompensationPolicy({
      emp: employee,
      payRate: payRates[0] || null,
      policy,
      scopeOverrides: scopes,
      seniorityTiers: tiers
    });
    const effectiveKpi = resolveKpiConfig({
      departmentCode: employee.department_code,
      role: employee.role,
      kpiConfigs
    });

    return {
      generated_at: new Date().toISOString(),
      employee,
      effective_compensation_policy: effectivePolicy,
      effective_kpi_config: effectiveKpi,
      summary: {
        total_licenses: licenses.length,
        total_contracts: contracts.length,
        total_attendances: attendances.length,
        late_count: attendances.filter((a) => a.attendance_status === 'LATE').length,
        total_adjustments: adjustments.length,
        total_disputes: disputes.length,
        commendation_count: commendations.filter((c) => c.record_type === 'COMMENDATION').length,
        discipline_count: commendations.filter((c) => c.record_type === 'DISCIPLINE').length,
        latest_kpi_score: kpis[0]?.total_kpi_score ?? null,
        latest_net_pay: payslips[0]?.net_pay ?? null
      },
      licenses,
      contracts,
      payslips,
      kpis,
      commendations,
      attendances,
      adjustments,
      disputes,
      leaves
    };
  },

  async getDepartmentReport(departmentCode = 'ALL', filters = {}) {
    const { month = null } = filters;
    const isAll = !departmentCode || departmentCode === 'ALL';
    const deptFilterSql = isAll ? '' : 'WHERE e.department_code = ?';
    const deptParams = isAll ? [] : [departmentCode];

    const [departments] = await pool.query(
      isAll ? 'SELECT * FROM Departments ORDER BY department_code ASC' : 'SELECT * FROM Departments WHERE department_code = ?',
      deptParams
    );

    const [staffMetrics] = await pool.query(
      `SELECT
        e.employee_code,
        CONCAT(e.last_name, ' ', e.first_name) AS full_name,
        e.role,
        e.department_code,
        d.name AS department_name,
        e.hire_date,
        e.status,
        COALESCE(att.total_checkins, 0) AS total_checkins,
        COALESCE(att.late_count, 0) AS late_count,
        COALESCE(att.total_overtime_minutes, 0) AS total_overtime_minutes,
        COALESCE(sh.total_shifts, 0) AS total_shifts,
        COALESCE(sh.night_shifts, 0) AS night_shifts,
        COALESCE(lv.approved_leave_days, 0) AS approved_leave_days,
        kpi.total_kpi_score AS latest_kpi_score,
        kpi.kpi_grade AS latest_kpi_grade,
        COALESCE(ps.total_net_pay, 0) AS total_net_pay,
        COALESCE(cd.commendation_count, 0) AS commendation_count,
        COALESCE(cd.discipline_count, 0) AS discipline_count
      FROM Employees e
      LEFT JOIN Departments d ON e.department_code = d.department_code
      LEFT JOIN (
        SELECT staff_id,
          COUNT(*) AS total_checkins,
          SUM(CASE WHEN attendance_status = 'LATE' THEN 1 ELSE 0 END) AS late_count,
          SUM(COALESCE(overtime_minutes, 0)) AS total_overtime_minutes
        FROM Attendances
        ${month ? "WHERE DATE_FORMAT(clock_in_time, '%Y-%m') = ?" : ''}
        GROUP BY staff_id
      ) att ON e.employee_code = att.staff_id
      LEFT JOIN (
        SELECT staff_id,
          COUNT(*) AS total_shifts,
          SUM(CASE WHEN shift_type = 'NIGHT' THEN 1 ELSE 0 END) AS night_shifts
        FROM Shifts
        WHERE status != 'CANCELLED' ${month ? "AND DATE_FORMAT(start_time, '%Y-%m') = ?" : ''}
        GROUP BY staff_id
      ) sh ON e.employee_code = sh.staff_id
      LEFT JOIN (
        SELECT staff_id, SUM(days_requested) AS approved_leave_days
        FROM Leave_Requests
        WHERE status = 'APPROVED' ${month ? "AND DATE_FORMAT(start_date, '%Y-%m') = ?" : ''}
        GROUP BY staff_id
      ) lv ON e.employee_code = lv.staff_id
      LEFT JOIN (
        SELECT k1.staff_id, k1.total_kpi_score, k1.kpi_grade
        FROM Monthly_KPIs k1
        INNER JOIN (
          SELECT staff_id, MAX(kpi_month) AS max_m
          FROM Monthly_KPIs
          ${month ? 'WHERE kpi_month = ?' : ''}
          GROUP BY staff_id
        ) km ON k1.staff_id = km.staff_id AND k1.kpi_month = km.max_m
      ) kpi ON e.employee_code = kpi.staff_id
      LEFT JOIN (
        SELECT staff_id, SUM(net_pay) AS total_net_pay
        FROM Pay_Slips
        WHERE status != 'CANCELLED'
        GROUP BY staff_id
      ) ps ON e.employee_code = ps.staff_id
      LEFT JOIN (
        SELECT staff_id,
          SUM(CASE WHEN record_type = 'COMMENDATION' THEN 1 ELSE 0 END) AS commendation_count,
          SUM(CASE WHEN record_type = 'DISCIPLINE' THEN 1 ELSE 0 END) AS discipline_count
        FROM Commendations_Disciplines
        GROUP BY staff_id
      ) cd ON e.employee_code = cd.staff_id
      ${deptFilterSql}
      ORDER BY e.department_code ASC, e.employee_code ASC`,
      [...(month ? [month, month, month, month] : []), ...deptParams]
    );

    const kpiScores = staffMetrics.filter((s) => s.latest_kpi_score !== null).map((s) => Number(s.latest_kpi_score));
    const avgKpi = kpiScores.length > 0 ? Number((kpiScores.reduce((a, b) => a + b, 0) / kpiScores.length).toFixed(2)) : 0;

    return {
      generated_at: new Date().toISOString(),
      department_code: departmentCode || 'ALL',
      month: month || 'ALL',
      departments,
      summary: {
        staff_count: staffMetrics.length,
        total_checkins: staffMetrics.reduce((s, r) => s + Number(r.total_checkins || 0), 0),
        total_late_count: staffMetrics.reduce((s, r) => s + Number(r.late_count || 0), 0),
        total_shifts: staffMetrics.reduce((s, r) => s + Number(r.total_shifts || 0), 0),
        avg_kpi_score: avgKpi,
        total_net_pay: staffMetrics.reduce((s, r) => s + Number(r.total_net_pay || 0), 0),
        total_commendations: staffMetrics.reduce((s, r) => s + Number(r.commendation_count || 0), 0),
        total_disciplines: staffMetrics.reduce((s, r) => s + Number(r.discipline_count || 0), 0)
      },
      rows: staffMetrics
    };
  },

  async getDiscrepanciesReport(filters = {}) {
    const { department_code = 'ALL', status = 'ALL' } = filters;
    const hasDept = department_code && department_code !== 'ALL';

    const [
      [payslipDisputes],
      [attendanceAdjustments],
      [lateAttendances],
      [kpiIncidents]
    ] = await Promise.all([
      pool.query(
        `SELECT pd.*, CONCAT(e.last_name, ' ', e.first_name) AS staff_name, e.department_code
         FROM PaySlip_Disputes pd
         JOIN Employees e ON pd.staff_id = e.employee_code
         WHERE 1=1 ${hasDept ? 'AND e.department_code = ?' : ''} ${status !== 'ALL' ? 'AND pd.status = ?' : ''}
         ORDER BY pd.created_at DESC LIMIT 200`,
        [...(hasDept ? [department_code] : []), ...(status !== 'ALL' ? [status] : [])]
      ),
      pool.query(
        `SELECT aa.*, CONCAT(e.last_name, ' ', e.first_name) AS staff_name, e.department_code
         FROM Attendance_Adjustments aa
         JOIN Employees e ON aa.staff_id = e.employee_code
         WHERE 1=1 ${hasDept ? 'AND e.department_code = ?' : ''} ${status !== 'ALL' ? 'AND aa.status = ?' : ''}
         ORDER BY aa.created_at DESC LIMIT 200`,
        [...(hasDept ? [department_code] : []), ...(status !== 'ALL' ? [status] : [])]
      ),
      pool.query(
        `SELECT a.id, a.staff_id, CONCAT(e.last_name, ' ', e.first_name) AS staff_name, e.department_code,
                a.clock_in_time, a.clock_out_time, a.attendance_status, a.device_code, a.device_location, a.overrun_approval_status
         FROM Attendances a
         JOIN Employees e ON a.staff_id = e.employee_code
         WHERE (a.attendance_status IN ('LATE', 'EARLY_DEPARTURE', 'ABSENT') OR a.overrun_approval_status = 'PENDING_APPROVAL')
           ${hasDept ? 'AND e.department_code = ?' : ''}
         ORDER BY a.clock_in_time DESC LIMIT 200`,
        hasDept ? [department_code] : []
      ),
      pool.query(
        `SELECT k.id, k.staff_id, CONCAT(e.last_name, ' ', e.first_name) AS staff_name, e.department_code,
                k.kpi_month, k.incident_cause, k.incident_penalty_points, k.incident_notes, k.is_stale, k.stale_reason
         FROM Monthly_KPIs k
         JOIN Employees e ON k.staff_id = e.employee_code
         WHERE (k.incident_cause != 'NONE' OR k.is_stale = TRUE)
           ${hasDept ? 'AND e.department_code = ?' : ''}
         ORDER BY k.updated_at DESC LIMIT 200`,
        hasDept ? [department_code] : []
      )
    ]);

    return {
      generated_at: new Date().toISOString(),
      summary: {
        payslip_disputes: payslipDisputes.length,
        attendance_adjustments: attendanceAdjustments.length,
        attendance_anomalies: lateAttendances.length,
        kpi_incidents_or_stale: kpiIncidents.length
      },
      payslip_disputes: payslipDisputes,
      attendance_adjustments: attendanceAdjustments,
      attendance_anomalies: lateAttendances,
      kpi_incidents: kpiIncidents
    };
  },

  async getCommendationsDisciplinesReport(filters = {}) {
    const { department_code = 'ALL', record_type = 'ALL' } = filters;
    const params = [];
    let sql = `
      SELECT cd.*, CONCAT(e.last_name, ' ', e.first_name) AS staff_name, e.role, e.department_code, d.name AS department_name
      FROM Commendations_Disciplines cd
      JOIN Employees e ON cd.staff_id = e.employee_code
      LEFT JOIN Departments d ON e.department_code = d.department_code
      WHERE 1=1
    `;
    if (department_code && department_code !== 'ALL') {
      sql += ' AND e.department_code = ?';
      params.push(department_code);
    }
    if (record_type && record_type !== 'ALL') {
      sql += ' AND cd.record_type = ?';
      params.push(record_type);
    }
    sql += ' ORDER BY cd.decision_date DESC';
    const [rows] = await pool.query(sql, params);

    return {
      generated_at: new Date().toISOString(),
      summary: {
        total: rows.length,
        commendation_count: rows.filter((r) => r.record_type === 'COMMENDATION').length,
        discipline_count: rows.filter((r) => r.record_type === 'DISCIPLINE').length,
        total_reward_amount: rows
          .filter((r) => r.record_type === 'COMMENDATION')
          .reduce((s, r) => s + Number(r.reward_or_fine_amount || 0), 0),
        total_fine_amount: rows
          .filter((r) => r.record_type === 'DISCIPLINE')
          .reduce((s, r) => s + Number(r.reward_or_fine_amount || 0), 0)
      },
      rows
    };
  },

  async getAttendanceDevicesReport() {
    const [devices] = await pool.query(
      `SELECT ad.*,
              d.name AS department_name,
              COALESCE(stats.checkin_count, 0) AS checkin_count,
              COALESCE(stats.late_count, 0) AS late_count,
              stats.last_checkin_at
       FROM Attendance_Devices ad
       LEFT JOIN Departments d ON ad.department_code = d.department_code
       LEFT JOIN (
         SELECT device_code,
                COUNT(*) AS checkin_count,
                SUM(CASE WHEN attendance_status = 'LATE' THEN 1 ELSE 0 END) AS late_count,
                MAX(clock_in_time) AS last_checkin_at
         FROM Attendances
         WHERE device_code IS NOT NULL
         GROUP BY device_code
       ) stats ON ad.device_code = stats.device_code
       ORDER BY ad.device_code ASC`
    );
    return {
      generated_at: new Date().toISOString(),
      summary: {
        total_devices: devices.length,
        active_devices: devices.filter((d) => Boolean(d.is_active)).length,
        total_device_checkins: devices.reduce((s, d) => s + Number(d.checkin_count || 0), 0)
      },
      rows: devices
    };
  }
};

export default reportService;
