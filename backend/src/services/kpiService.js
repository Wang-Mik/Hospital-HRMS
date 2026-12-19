import pool from '../db.js';
import { randomUUID } from 'crypto';
import hrRuleService from './hrRuleService.js';
import auditService from './auditService.js';

/**
 * Trọng số 6 nhóm tiêu chí đánh giá KPI phân theo 4 nhóm chức danh
 * Theo Mục VI tài liệu KPI.md: Bác sĩ, Điều dưỡng, Kỹ thuật viên/Dược sĩ, Nhân viên hành chính
 */
const KPI_SCORE_KEYS = ['discipline', 'task_completion', 'work_quality', 'communication', 'competence', 'innovation'];

async function getKpiRuleSet(kpiMonth) {
  const ruleSet = await hrRuleService.getEffective('KPI', `${kpiMonth}-01`);
  if (!ruleSet) {
    const error = new Error(`Chưa có bộ tiêu chí KPI đã được duyệt cho kỳ ${kpiMonth}.`);
    error.statusCode = 409;
    error.code = 'KPI_RULES_NOT_CONFIGURED';
    throw error;
  }
  return ruleSet;
}

function getConfiguredWeights(ruleSet, roleGroup) {
  const weights = ruleSet.rules_json?.weights?.[roleGroup];
  if (!weights || KPI_SCORE_KEYS.some((key) => !Number.isFinite(Number(weights[key])))) {
    const error = new Error(`Chưa cấu hình đủ trọng số KPI cho nhóm ${roleGroup} trong phiên bản ${ruleSet.version_no}.`);
    error.statusCode = 409;
    error.code = 'KPI_ROLE_WEIGHTS_MISSING';
    throw error;
  }
  return weights;
}

function gradeFromScore(score, thresholds) {
  if (score >= Number(thresholds.A)) return 'GRADE_A';
  if (score >= Number(thresholds.B)) return 'GRADE_B';
  if (score >= Number(thresholds.C)) return 'GRADE_C';
  return 'GRADE_D';
}

/**
 * Ánh xạ chức vụ / vai trò của cán bộ y tế vào 1 trong 4 nhóm trọng số KPI
 */
export function getRoleWeightGroup(role, jobCategoryCode = '') {
  const r = (role || '').toUpperCase();
  if (String(jobCategoryCode || '').toUpperCase() === 'ORDERLY') return 'ORDERLY';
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

export const kpiService = {
  /**
   * Get monthly KPI list with filters
   */
  async getMonthlyKpis(filters = {}) {
    const { month, department_code, staff_id, status } = filters;
    let sql = `
      SELECT 
        k.*,
        e.first_name,
        e.last_name,
        e.role,
        e.specialty,
        e.department_code,
        d.name as department_name
      FROM Monthly_KPIs k
      JOIN Employees e ON k.staff_id = e.employee_code
      LEFT JOIN Departments d ON e.department_code = d.department_code
      WHERE 1=1
    `;
    const params = [];

    if (month) {
      sql += ` AND k.kpi_month = ?`;
      params.push(month);
    }
    if (department_code && department_code !== 'ALL') {
      sql += ` AND e.department_code = ?`;
      params.push(department_code);
    }
    if (staff_id) {
      sql += ` AND k.staff_id = ?`;
      params.push(staff_id);
    }
    if (status) {
      sql += ` AND k.status = ?`;
      params.push(status);
    }

    sql += ` ORDER BY k.total_kpi_score DESC, e.last_name ASC`;
    const [rows] = await pool.query(sql, params);
    return rows;
  },

  /**
   * Get KPI history for an individual staff member
   */
  async getStaffKpiHistory(staffId) {
    const [rows] = await pool.query(
      `SELECT * FROM Monthly_KPIs WHERE staff_id = ? ORDER BY kpi_month DESC`,
      [staffId]
    );
    return rows;
  },

  async getStaffKpiProgress(staffId, { start_date, end_date, group_by = 'DAY' } = {}) {
    if (!['DAY', 'WEEK'].includes(group_by)) throw new Error('group_by chỉ nhận DAY hoặc WEEK; điểm KPI vẫn được chốt theo tháng.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(start_date || '') || !/^\d{4}-\d{2}-\d{2}$/.test(end_date || '') || start_date > end_date) {
      throw new Error('Cần khoảng ngày hợp lệ theo dạng YYYY-MM-DD.');
    }
    const periodExpr = group_by === 'DAY'
      ? "DATE_FORMAT(DATE(a.clock_in_time), '%Y-%m-%d')"
      : "DATE_FORMAT(DATE_SUB(DATE(a.clock_in_time), INTERVAL WEEKDAY(a.clock_in_time) DAY), '%Y-%m-%d')";
    const [rows] = await pool.query(
      `SELECT ${periodExpr} AS period_start, COUNT(*) AS attendance_count,
              SUM(CASE WHEN a.attendance_status = 'LATE' THEN 1 ELSE 0 END) AS late_count,
              ROUND(SUM(TIMESTAMPDIFF(MINUTE, a.clock_in_time, COALESCE(a.clock_out_time, a.clock_in_time))) / 60, 1) AS worked_hours,
              COUNT(DISTINCT h.id) AS completed_handovers
       FROM Attendances a LEFT JOIN Shift_Handovers h ON h.outgoing_shift_id = a.shift_id AND h.status = 'COMPLETED'
       WHERE a.staff_id = ? AND DATE(a.clock_in_time) BETWEEN ? AND ?
       GROUP BY period_start ORDER BY period_start ASC`,
      [staffId, start_date, end_date]
    );
    return rows;
  },

  async approveKpi(id, actor = {}) {
    const [rows] = await pool.query('SELECT * FROM Monthly_KPIs WHERE id = ? LIMIT 1', [id]);
    const kpi = rows[0];
    if (!kpi) { const error = new Error('Không tìm thấy kỳ KPI.'); error.statusCode = 404; throw error; }
    if (kpi.status !== 'SUBMITTED') { const error = new Error('Chỉ KPI đã được người đánh giá gửi mới được phê duyệt.'); error.statusCode = 409; throw error; }
    if (kpi.evaluated_by && kpi.evaluated_by === actor.employee_code) { const error = new Error('Người đánh giá không được tự phê duyệt KPI của mình.'); error.statusCode = 403; throw error; }
    const [reviews] = await pool.query("SELECT id FROM KPI_Reviews WHERE kpi_id = ? AND status IN ('OPEN','UNDER_REVIEW') LIMIT 1", [id]);
    if (reviews.length) { const error = new Error('Chưa thể phê duyệt khi còn yêu cầu giải trình KPI đang mở.'); error.statusCode = 409; throw error; }
    const [result] = await pool.execute(
      "UPDATE Monthly_KPIs SET status = 'APPROVED', approved_by = ?, approved_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'SUBMITTED'",
      [actor.employee_code, id]
    );
    if (!result.affectedRows) { const error = new Error('KPI đã được xử lý bởi người khác.'); error.statusCode = 409; throw error; }
    await auditService.logAudit({ actor_id: actor.employee_code, actor_name: actor.name, action: 'APPROVE_MONTHLY_KPI', resource_type: 'Monthly_KPIs', resource_id: id, old_values: { status: kpi.status }, new_values: { status: 'APPROVED', staff_id: kpi.staff_id, kpi_month: kpi.kpi_month, total_kpi_score: kpi.total_kpi_score }, ip_address: actor.ip });
    const [updated] = await pool.query('SELECT * FROM Monthly_KPIs WHERE id = ? LIMIT 1', [id]);
    return updated[0];
  },

  async submitKpiReview({ kpi_id, staff_id, employee_statement, evidence_json = null }) {
    if (!kpi_id || !staff_id || !String(employee_statement || '').trim()) throw new Error('Cần kỳ KPI, mã nhân viên và nội dung giải trình.');
    const [kpis] = await pool.query('SELECT k.id, k.staff_id, k.status, e.department_code FROM Monthly_KPIs k JOIN Employees e ON e.employee_code = k.staff_id WHERE k.id = ? LIMIT 1', [kpi_id]);
    if (!kpis.length || kpis[0].staff_id !== staff_id) { const error = new Error('Không tìm thấy KPI của nhân viên này.'); error.statusCode = 404; throw error; }
    if (actor.department_code && ['DEPARTMENT_HEAD', 'CHIEF_NURSE'].includes(actor.role) && actor.department_code !== kpis[0].department_code) { const error = new Error('Chỉ được chấm KPI nhân viên trong khoa phụ trách.'); error.statusCode = 403; throw error; }
    const [active] = await pool.query("SELECT id FROM KPI_Reviews WHERE kpi_id = ? AND status IN ('OPEN', 'UNDER_REVIEW') LIMIT 1", [kpi_id]);
    if (active.length) { const error = new Error('Đã có yêu cầu rà soát KPI đang mở cho kỳ này.'); error.statusCode = 409; throw error; }
    const id = randomUUID();
    await pool.execute(
      `INSERT INTO KPI_Reviews (id, kpi_id, staff_id, employee_statement, evidence_json)
       VALUES (?, ?, ?, ?, ?)`,
      [id, kpi_id, staff_id, String(employee_statement).trim(), evidence_json ? JSON.stringify(evidence_json) : null]
    );
    return { id, kpi_id, status: 'OPEN' };
  },

  async decideKpiReview(id, { status, reviewer_response }, actor = {}) {
    if (!['ACCEPTED', 'REJECTED'].includes(status) || !String(reviewer_response || '').trim()) throw new Error('Cần kết luận và căn cứ phản hồi cho yêu cầu rà soát.');
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const [reviews] = await connection.query(
        `SELECT r.*, e.department_code, k.evaluated_by FROM KPI_Reviews r
         JOIN Employees e ON e.employee_code = r.staff_id
         JOIN Monthly_KPIs k ON k.id = r.kpi_id WHERE r.id = ? FOR UPDATE`, [id]
      );
      const review = reviews[0];
      if (!review) { const error = new Error('Không tìm thấy yêu cầu rà soát KPI.'); error.statusCode = 404; throw error; }
      if (!['OPEN', 'UNDER_REVIEW'].includes(review.status)) { const error = new Error('Yêu cầu rà soát này đã được xử lý.'); error.statusCode = 409; throw error; }
      if (actor.department_code && ['DEPARTMENT_HEAD', 'CHIEF_NURSE'].includes(actor.role) && actor.department_code !== review.department_code) { const error = new Error('Chỉ được xử lý yêu cầu KPI thuộc khoa phụ trách.'); error.statusCode = 403; throw error; }
      if (review.evaluated_by && review.evaluated_by === actor.employee_code) { const error = new Error('Người đánh giá KPI không được tự kết luận yêu cầu rà soát của kỳ đó.'); error.statusCode = 403; throw error; }
      await connection.execute(
        'UPDATE KPI_Reviews SET status = ?, reviewer_id = ?, reviewer_response = ?, reviewed_at = CURRENT_TIMESTAMP WHERE id = ?',
        [status, actor.employee_code, String(reviewer_response).trim(), id]
      );
      if (status === 'ACCEPTED') {
        await connection.execute("UPDATE Monthly_KPIs SET status = 'DRAFT', is_stale = TRUE, stale_reason = 'Yêu cầu rà soát được chấp nhận; cần người đánh giá gửi lại' WHERE id = ? AND staff_id = ?", [review.kpi_id, review.staff_id]);
      }
      await connection.commit();
      await auditService.logAudit({ actor_id: actor.employee_code, actor_name: actor.name, action: 'DECIDE_KPI_REVIEW', resource_type: 'KPI_Reviews', resource_id: id, old_values: { status: review.status }, new_values: { status, reviewer_response }, ip_address: actor.ip });
      return { id, status };
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  },

  /**
   * Auto-calculate monthly KPI metrics from live shifts, attendance, and handovers
   * Phù hợp quy trình tự động theo Mục II và Mục IV tài liệu KPI.md
   */
  async autoComputeMonthlyKpi(kpiMonth, departmentCode = null) {
    if (!kpiMonth || !/^\d{4}-\d{2}$/.test(kpiMonth)) {
      throw new Error('Định dạng tháng KPI không hợp lệ (yêu cầu format YYYY-MM).');
    }

    const ruleSet = await getKpiRuleSet(kpiMonth);
    const metrics = ruleSet.rules_json.metrics;
    const monthStartYmd = `${kpiMonth}-01`;
    const monthEndYmd = new Date(Date.UTC(Number(kpiMonth.slice(0, 4)), Number(kpiMonth.slice(5, 7)), 0)).toISOString().slice(0, 10);
    let empSql = `
      SELECT
        e.employee_code, e.first_name, e.last_name, e.role, e.job_category_code, e.department_code,
        (SELECT COALESCE(SUM(
          CASE
            WHEN lr.days_requested IS NOT NULL THEN lr.days_requested
            ELSE DATEDIFF(LEAST(lr.end_date, ?), GREATEST(lr.start_date, ?)) + 1
          END
        ), 0)
         FROM Leave_Requests lr
         WHERE lr.staff_id = e.employee_code
           AND lr.status = 'APPROVED'
           AND lr.start_date <= ?
           AND lr.end_date >= ?) AS approved_leave_days
      FROM Employees e
      WHERE e.status = 'ACTIVE'
    `;
    const empParams = [monthEndYmd, monthStartYmd, monthEndYmd, monthStartYmd];
    if (departmentCode && departmentCode !== 'ALL') {
      empSql += ` AND e.department_code = ?`;
      empParams.push(departmentCode);
    }
    const [employees] = await pool.query(empSql, empParams);

    const results = [];

    for (const emp of employees) {
      const staffId = emp.employee_code;
      const roleGroup = getRoleWeightGroup(emp.role, emp.job_category_code);
      const weights = getConfiguredWeights(ruleSet, roleGroup);

      // 1. Chấm công & Kỷ luật lao động (Nhóm 1)
      const [attRows] = await pool.query(
        `SELECT 
          COUNT(*) as total_attendance,
          SUM(CASE WHEN attendance_status = 'LATE' THEN 1 ELSE 0 END) as late_count,
          SUM(TIMESTAMPDIFF(MINUTE, clock_in_time, COALESCE(clock_out_time, DATE_ADD(clock_in_time, INTERVAL 8 HOUR)))) as total_minutes
         FROM Attendances
         WHERE staff_id = ? AND DATE_FORMAT(clock_in_time, '%Y-%m') = ?`,
        [staffId, kpiMonth]
      );

      const actualShifts = attRows[0]?.total_attendance || 0;
      const lateCount = attRows[0]?.late_count || 0;
      const actualHours = Math.round(((attRows[0]?.total_minutes || 0) / 60) * 10) / 10;
      const onTimeRate = actualShifts > 0
        ? Math.max(0, Math.min(100, Math.round(((actualShifts - lateCount) / actualShifts) * 1000) / 10))
        : 0.0;

      // Nhóm 1: Điểm chấp hành kỷ luật lao động (Thang 100)
      const scoreDiscipline = onTimeRate;

      // 2. Ca trực & Bàn giao ca lâm sàng (Nhóm 2 & Nhóm 3)
      const [shiftRows] = await pool.query(
        `SELECT id, requires_handover FROM Shifts 
         WHERE staff_id = ? AND DATE_FORMAT(start_time, '%Y-%m') = ? AND status != 'CANCELLED'`,
        [staffId, kpiMonth]
      );

      const handoverRequiredShifts = shiftRows.filter(s => s.requires_handover).length;
      let handoverCompleted = 0;
      if (handoverRequiredShifts > 0) {
        const shiftIds = shiftRows.filter(s => s.requires_handover).map(s => s.id);
        if (shiftIds.length > 0) {
          const [hoRows] = await pool.query(
            `SELECT COUNT(DISTINCT outgoing_shift_id) as completed_count FROM Shift_Handovers 
             WHERE outgoing_shift_id IN (?) AND status = 'COMPLETED'`,
            [shiftIds]
          );
          handoverCompleted = hoRows[0]?.completed_count || 0;
        }
      }
      const handoverRate = handoverRequiredShifts > 0
        ? Math.max(0, Math.min(100, Math.round((handoverCompleted / handoverRequiredShifts) * 1000) / 10))
        : 0.0;

      // Nhóm 2: Hoàn thành nhiệm vụ (prorate định mức theo ngày phép APPROVED)
      const approvedLeaveDays = Math.max(0, Number(emp.approved_leave_days || 0));
      const proratedTargetShifts = Math.max(0, Math.round(Number(metrics.monthly_target_shifts) - approvedLeaveDays));
      const proratedTargetHours = Math.max(0, Number((proratedTargetShifts * Number(metrics.hours_per_shift)).toFixed(1)));
      const scheduledShiftCount = shiftRows.length;
      const thresholdShifts = proratedTargetShifts * Number(metrics.task_completion_ratio);
      const scoreTaskCompletion =
        proratedTargetShifts === 0
          ? Number(metrics.score_if_scheduled_target_met)
          : Math.max(
              Number(metrics.minimum_task_score),
              Math.min(
                100,
                Math.round(
                  ((scheduledShiftCount >= thresholdShifts ? Number(metrics.score_if_scheduled_target_met) : Number(metrics.score_if_scheduled_target_missed)) +
                    (actualShifts >= thresholdShifts ? Number(metrics.attendance_bonus) : 0)) *
                    10
                ) / 10
              )
            );

      // 3. Đọc dữ liệu cũ nếu đã từng đánh giá để bảo tồn điểm nhận xét con người
      const [existing] = await pool.query(
        `SELECT * FROM Monthly_KPIs WHERE staff_id = ? AND kpi_month = ? LIMIT 1`,
        [staffId, kpiMonth]
      );

      if (existing[0]?.status === 'APPROVED') {
        results.push({ staff_id: staffId, kpi_month: kpiMonth, status: 'APPROVED', skipped: true, reason: 'KPI đã duyệt được khóa; không tự tính lại.' });
        continue;
      }

      const scoreWorkQuality = Number(existing[0]?.score_work_quality ?? existing[0]?.clinical_performance_score ?? 0);
      const scoreCommunication = Number(existing[0]?.score_communication ?? existing[0]?.patient_satisfaction_score ?? 0);
      const scoreCompetence = Number(existing[0]?.score_competence ?? 0);
      const scoreInnovation = Number(existing[0]?.score_innovation ?? 0);

      const incidentCause = existing[0]?.incident_cause ?? 'NONE';
      const incidentPenalty = existing[0]?.incident_penalty_points ?? (existing[0]?.disciplinary_penalty_points ?? 0.0);

      // Điểm trừ sự cố chỉ áp dụng khi nguyên nhân là lỗi cá nhân (Mục V KPI.md)
      const effectivePenalty = incidentCause === 'INDIVIDUAL_ERROR' ? Math.min(Number(metrics.incident_penalty_cap), Math.max(0, Number(incidentPenalty))) : 0.0;

      // Tính tổng điểm theo bảng trọng số chức danh
      const rawScore =
        scoreDiscipline * weights.discipline +
        scoreTaskCompletion * weights.task_completion +
        scoreWorkQuality * weights.work_quality +
        scoreCommunication * weights.communication +
        scoreCompetence * weights.competence +
        scoreInnovation * weights.innovation;

      const totalScore = Math.max(0, Math.min(100, Math.round((rawScore - effectivePenalty) * 10) / 10));

      const grade = gradeFromScore(totalScore, metrics.grade_thresholds);

      const kpiId = existing[0]?.id || randomUUID();

      await pool.query(
        `INSERT INTO Monthly_KPIs (
          id, staff_id, kpi_month, target_shifts, actual_shifts, target_hours, actual_hours,
          on_time_attendance_rate, handover_compliance_rate,
          score_discipline, score_task_completion, score_work_quality,
          score_communication, score_competence, score_innovation,
          clinical_performance_score, patient_satisfaction_score,
          incident_cause, incident_penalty_points, disciplinary_penalty_points,
          total_kpi_score, kpi_grade, status, is_stale, stale_reason, rule_version_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'DRAFT', FALSE, NULL, ?)
        ON DUPLICATE KEY UPDATE
          target_shifts = VALUES(target_shifts),
          target_hours = VALUES(target_hours),
          actual_shifts = VALUES(actual_shifts),
          actual_hours = VALUES(actual_hours),
          on_time_attendance_rate = VALUES(on_time_attendance_rate),
          handover_compliance_rate = VALUES(handover_compliance_rate),
          score_discipline = VALUES(score_discipline),
          score_task_completion = VALUES(score_task_completion),
          score_work_quality = VALUES(score_work_quality),
          score_communication = VALUES(score_communication),
          score_competence = VALUES(score_competence),
          score_innovation = VALUES(score_innovation),
          clinical_performance_score = VALUES(clinical_performance_score),
          patient_satisfaction_score = VALUES(patient_satisfaction_score),
          total_kpi_score = VALUES(total_kpi_score),
          kpi_grade = VALUES(kpi_grade),
          status = 'DRAFT',
          rule_version_id = VALUES(rule_version_id),
          is_stale = FALSE,
          stale_reason = NULL`,
        [
          kpiId,
          staffId,
          kpiMonth,
          proratedTargetShifts,
          actualShifts,
          proratedTargetHours,
          actualHours,
          onTimeRate,
          handoverRate,
          scoreDiscipline,
          scoreTaskCompletion,
          scoreWorkQuality,
          scoreCommunication,
          scoreCompetence,
          scoreInnovation,
          scoreWorkQuality,
          scoreCommunication,
          incidentCause,
          incidentPenalty,
          effectivePenalty,
          totalScore,
          grade,
          ruleSet.id
        ]
      );

      results.push({
        staff_id: staffId,
        staff_name: `${emp.last_name} ${emp.first_name}`.trim(),
        role: emp.role,
        role_group: roleGroup,
        kpi_month: kpiMonth,
        actual_shifts: actualShifts,
        actual_hours: actualHours,
        on_time_attendance_rate: onTimeRate,
        handover_compliance_rate: handoverRate,
        score_discipline: scoreDiscipline,
        score_task_completion: scoreTaskCompletion,
        score_work_quality: scoreWorkQuality,
        score_communication: scoreCommunication,
        score_competence: scoreCompetence,
        score_innovation: scoreInnovation,
        incident_cause: incidentCause,
        incident_penalty_points: effectivePenalty,
        total_kpi_score: totalScore,
        kpi_grade: grade
        ,status: 'DRAFT', rule_version_id: ruleSet.id
      });
    }

    return {
      kpi_month: kpiMonth,
      computed_count: results.length,
      data: results
    };
  },

  /**
   * Save manager evaluation for an employee's monthly KPI
   * Hỗ trợ đầy đủ 6 nhóm tiêu chí và quy định sự cố y khoa theo KPI.md
   */
  async saveKpiEvaluation(payload, actor = {}) {
    const {
      staff_id,
      actual_shifts,
      actual_hours,
      on_time_attendance_rate,
      handover_compliance_rate,
      score_discipline,
      score_task_completion,
      score_work_quality,
      score_communication,
      score_competence,
      score_innovation,
      clinical_performance_score,
      patient_satisfaction_score,
      incident_cause = 'NONE',
      incident_penalty_points = 0.0,
      incident_notes = null,
      disciplinary_penalty_points = 0.0,
      evaluation_notes = null
    } = payload;
    const kpi_month = payload.kpi_month || payload.month;

    if (!staff_id || !kpi_month) {
      throw new Error('staff_id và kpi_month là bắt buộc.');
    }

    const ruleSet = await getKpiRuleSet(kpi_month);
    const metrics = ruleSet.rules_json.metrics;
    const [employeeRows] = await pool.query('SELECT role, job_category_code, department_code FROM Employees WHERE employee_code = ? LIMIT 1', [staff_id]);
    if (!employeeRows.length) {
      const error = new Error(`Không tìm thấy nhân viên ${staff_id}.`);
      error.statusCode = 404;
      throw error;
    }
    const employeeRole = employeeRows[0].role;
    if (actor.department_code && ['DEPARTMENT_HEAD', 'CHIEF_NURSE'].includes(actor.role) && actor.department_code !== employeeRows[0].department_code) {
      const error = new Error('Chỉ được chấm KPI nhân viên trong khoa phụ trách.'); error.statusCode = 403; throw error;
    }
    const roleGroup = getRoleWeightGroup(employeeRole, employeeRows[0].job_category_code);
    const weights = getConfiguredWeights(ruleSet, roleGroup);

    const [existing] = await pool.query(
      `SELECT k.*, e.role AS employee_role FROM Monthly_KPIs k JOIN Employees e ON e.employee_code = k.staff_id WHERE k.staff_id = ? AND k.kpi_month = ? LIMIT 1`,
      [staff_id, kpi_month]
    );

    if (existing[0]?.status === 'APPROVED') {
      const error = new Error('KPI đã duyệt được khóa. Hãy gửi yêu cầu rà soát nếu cần điều chỉnh.');
      error.statusCode = 409;
      error.code = 'KPI_ALREADY_APPROVED';
      throw error;
    }

    if (
      existing.length > 0 &&
      (existing[0].is_stale || existing[0].status === 'REVIEW_STALE') &&
      !payload.force_recompute &&
      actual_shifts === undefined &&
      actual_hours === undefined
    ) {
      const err = new Error(
        `KPI tháng ${kpi_month} của ${staff_id} đang bị đánh dấu cần rà soát lại (REVIEW_STALE: ${existing[0].stale_reason || 'Có thay đổi ca trực / nghỉ phép'}). Vui lòng chạy Auto-Compute lại trước khi duyệt.`
      );
      err.statusCode = 409;
      err.code = 'KPI_REVIEW_STALE';
      throw err;
    }

    const finalActualShifts = actual_shifts !== undefined ? Number(actual_shifts) : Number(existing[0]?.actual_shifts || 0);
    const finalActualHours = actual_hours !== undefined ? Number(actual_hours) : Number(existing[0]?.actual_hours || 0);
    const finalOnTimeRate = on_time_attendance_rate !== undefined ? Number(on_time_attendance_rate) : Number(existing[0]?.on_time_attendance_rate || 0);
    const finalHandoverRate = handover_compliance_rate !== undefined ? Number(handover_compliance_rate) : Number(existing[0]?.handover_compliance_rate || 0);

    // Điểm 6 nhóm tiêu chí (ưu tiên trường mới, fallback trường tương đương hoặc mặc định)
    const finalScoreDiscipline = score_discipline !== undefined ? Number(score_discipline) : (existing[0]?.score_discipline ?? finalOnTimeRate);
    const finalScoreTaskCompletion = score_task_completion !== undefined ? Number(score_task_completion) : Number(existing[0]?.score_task_completion || 0);
    const finalScoreWorkQuality = score_work_quality !== undefined
      ? Number(score_work_quality)
      : (clinical_performance_score !== undefined ? Number(clinical_performance_score) : Number(existing[0]?.score_work_quality ?? existing[0]?.clinical_performance_score ?? 0));
    const finalScoreCommunication = score_communication !== undefined
      ? Number(score_communication)
      : (patient_satisfaction_score !== undefined ? Number(patient_satisfaction_score) : Number(existing[0]?.score_communication ?? existing[0]?.patient_satisfaction_score ?? 0));
    const finalScoreCompetence = score_competence !== undefined ? Number(score_competence) : Number(existing[0]?.score_competence || 0);
    const finalScoreInnovation = score_innovation !== undefined ? Number(score_innovation) : Number(existing[0]?.score_innovation || 0);

    if (!existing.length && KPI_SCORE_KEYS.some((key) => payload[`score_${key}`] === undefined || payload[`score_${key}`] === null || payload[`score_${key}`] === '')) {
      const error = new Error('Cần nhập đủ 6 tiêu chí có đánh giá con người trước khi gửi KPI để duyệt.');
      error.statusCode = 400;
      throw error;
    }

    // Xử lý sự cố y khoa & sai sót chuyên môn (Mục V KPI.md)
    const finalIncidentCause = incident_cause || existing[0]?.incident_cause || 'NONE';
    const penaltyCandidate = Number(incident_penalty_points ?? disciplinary_penalty_points ?? existing[0]?.incident_penalty_points ?? 0.0);
    const effectivePenalty = finalIncidentCause === 'INDIVIDUAL_ERROR' ? Math.min(Number(metrics.incident_penalty_cap), Math.max(0, penaltyCandidate)) : 0.0;
    const finalIncidentNotes = incident_notes || existing[0]?.incident_notes || null;

    // Tổng hợp điểm theo trọng số chức danh
    const rawScore =
      finalScoreDiscipline * weights.discipline +
      finalScoreTaskCompletion * weights.task_completion +
      finalScoreWorkQuality * weights.work_quality +
      finalScoreCommunication * weights.communication +
      finalScoreCompetence * weights.competence +
      finalScoreInnovation * weights.innovation;

    const totalScore = Math.max(0, Math.min(100, Math.round((rawScore - effectivePenalty) * 10) / 10));

    const grade = gradeFromScore(totalScore, metrics.grade_thresholds);

    const kpiId = existing[0]?.id || randomUUID();

    await pool.query(
      `INSERT INTO Monthly_KPIs (
        id, staff_id, kpi_month, target_shifts, actual_shifts, target_hours, actual_hours,
        on_time_attendance_rate, handover_compliance_rate,
        score_discipline, score_task_completion, score_work_quality,
        score_communication, score_competence, score_innovation,
        clinical_performance_score, patient_satisfaction_score,
        incident_cause, incident_penalty_points, incident_notes, disciplinary_penalty_points,
        total_kpi_score, kpi_grade,
        evaluation_notes, evaluated_by, status, rule_version_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SUBMITTED', ?)
      ON DUPLICATE KEY UPDATE
        actual_shifts = VALUES(actual_shifts),
        actual_hours = VALUES(actual_hours),
        on_time_attendance_rate = VALUES(on_time_attendance_rate),
        handover_compliance_rate = VALUES(handover_compliance_rate),
        score_discipline = VALUES(score_discipline),
        score_task_completion = VALUES(score_task_completion),
        score_work_quality = VALUES(score_work_quality),
        score_communication = VALUES(score_communication),
        score_competence = VALUES(score_competence),
        score_innovation = VALUES(score_innovation),
        clinical_performance_score = VALUES(clinical_performance_score),
        patient_satisfaction_score = VALUES(patient_satisfaction_score),
        incident_cause = VALUES(incident_cause),
        incident_penalty_points = VALUES(incident_penalty_points),
        incident_notes = VALUES(incident_notes),
        disciplinary_penalty_points = VALUES(disciplinary_penalty_points),
        total_kpi_score = VALUES(total_kpi_score),
        kpi_grade = VALUES(kpi_grade),
        evaluation_notes = VALUES(evaluation_notes),
        evaluated_by = VALUES(evaluated_by),
        status = 'SUBMITTED',
        rule_version_id = VALUES(rule_version_id),
        is_stale = FALSE,
        stale_reason = NULL`,
      [
        kpiId,
        staff_id,
        kpi_month,
        Number(metrics.monthly_target_shifts),
        finalActualShifts,
        Number(metrics.monthly_target_shifts) * Number(metrics.hours_per_shift),
        finalActualHours,
        finalOnTimeRate,
        finalHandoverRate,
        finalScoreDiscipline,
        finalScoreTaskCompletion,
        finalScoreWorkQuality,
        finalScoreCommunication,
        finalScoreCompetence,
        finalScoreInnovation,
        finalScoreWorkQuality,
        finalScoreCommunication,
        finalIncidentCause,
        penaltyCandidate,
        finalIncidentNotes,
        effectivePenalty,
        totalScore,
        grade,
        evaluation_notes,
        actor.employee_code || null,
        ruleSet.id
      ]
    );

    const [updated] = await pool.query(
      `SELECT k.*, e.first_name, e.last_name, e.role, e.department_code, d.name as department_name 
       FROM Monthly_KPIs k 
       JOIN Employees e ON k.staff_id = e.employee_code 
       LEFT JOIN Departments d ON e.department_code = d.department_code 
       WHERE k.id = ?`,
      [kpiId]
    );
    return updated[0];
  }
};

export default kpiService;
