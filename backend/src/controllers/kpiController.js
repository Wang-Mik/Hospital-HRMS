import kpiService from '../services/kpiService.js';
import { ROLE_GROUPS, hasAnyRole } from '../constants/roles.js';
import pool from '../db.js';

export const kpiController = {
  /**
   * GET /api/kpi
   */
  async getMonthlyKpis(req, res) {
    try {
      const { month, department_code, staff_id, status } = req.query;
      const canReview = hasAnyRole(req.user, ROLE_GROUPS.KPI_EVALUATORS);
      const isDepartmentLeader = hasAnyRole(req.user, ROLE_GROUPS.DEPARTMENT_LEADERS);
      const kpis = await kpiService.getMonthlyKpis({
        month,
        department_code: isDepartmentLeader && req.user?.department_code ? req.user.department_code : department_code,
        staff_id: canReview ? staff_id : req.user?.employee_code,
        status
      });
      return res.status(200).json({
        success: true,
        count: kpis.length,
        data: kpis
      });
    } catch (error) {
      console.error('[kpiController.getMonthlyKpis Error]:', error);
      return res.status(500).json({
        success: false,
        message: error.message || 'Lỗi khi tải danh sách KPI tháng'
      });
    }
  },

  /**
   * GET /api/kpi/my-history
   */
  async getMyKpiHistory(req, res) {
    try {
      const requestedStaffId = req.query.staff_id;
      // If caller is not HR or Admin, they can ONLY view their own KPI history
      let staffId = req.user?.employee_code || 'EMP-DOC-001';
      if (
        requestedStaffId &&
        req.user &&
        hasAnyRole(req.user, ROLE_GROUPS.HR_OPERATIONS)
      ) {
        staffId = requestedStaffId;
      }
      const history = await kpiService.getStaffKpiHistory(staffId);
      return res.status(200).json({
        success: true,
        staff_id: staffId,
        count: history.length,
        data: history
      });
    } catch (error) {
      console.error('[kpiController.getMyKpiHistory Error]:', error);
      return res.status(500).json({
        success: false,
        message: error.message || 'Lỗi khi tải lịch sử KPI cá nhân'
      });
    }
  },

  async getMyKpiProgress(req, res) {
    try {
      const requestedStaffId = req.query.staff_id;
      const staffId = requestedStaffId && hasAnyRole(req.user, ROLE_GROUPS.HR_OPERATIONS)
        ? requestedStaffId
        : req.user?.employee_code;
      if (!staffId) return res.status(400).json({ success: false, message: 'Không xác định được nhân viên.' });
      const data = await kpiService.getStaffKpiProgress(staffId, req.query);
      return res.json({ success: true, staff_id: staffId, score_period: 'MONTH', view_group: req.query.group_by || 'DAY', data });
    } catch (error) {
      return res.status(error.statusCode || 400).json({ success: false, message: error.message });
    }
  },

  async approveKpi(req, res) {
    try {
      const data = await kpiService.approveKpi(req.params.id, { ...(req.user || {}), ip: req.ip });
      return res.json({ success: true, data });
    } catch (error) {
      return res.status(error.statusCode || 500).json({ success: false, message: error.message });
    }
  },

  async createKpiReview(req, res) {
    try {
      const data = await kpiService.submitKpiReview({ ...req.body, staff_id: req.user?.employee_code });
      return res.status(201).json({ success: true, data });
    } catch (error) {
      return res.status(error.statusCode || 400).json({ success: false, message: error.message });
    }
  },

  async decideKpiReview(req, res) {
    try {
      const data = await kpiService.decideKpiReview(req.params.reviewId, req.body, { ...(req.user || {}), ip: req.ip });
      return res.json({ success: true, data });
    } catch (error) {
      return res.status(error.statusCode || 400).json({ success: false, message: error.message });
    }
  },

  async getKpiReviews(req, res) {
    try {
      const isHr = hasAnyRole(req.user, ROLE_GROUPS.HR_OPERATIONS);
      const isDeptLeader = hasAnyRole(req.user, ROLE_GROUPS.DEPARTMENT_LEADERS);
      const staffId = isHr && req.query.staff_id ? req.query.staff_id : (isDeptLeader ? null : req.user?.employee_code);
      const sql = `SELECT r.*, k.kpi_month, k.total_kpi_score, k.status AS kpi_status
                   FROM KPI_Reviews r JOIN Monthly_KPIs k ON k.id = r.kpi_id
                   JOIN Employees e ON e.employee_code = r.staff_id
                   WHERE (? IS NULL OR r.staff_id = ?) ${isDeptLeader && !isHr ? 'AND e.department_code = ?' : ''} ${req.query.kpi_id ? 'AND r.kpi_id = ?' : ''}
                   ORDER BY r.created_at DESC`;
      const params = [staffId, staffId];
      if (isDeptLeader && !isHr) params.push(req.user?.department_code || null);
      if (req.query.kpi_id) params.push(req.query.kpi_id);
      const [data] = await pool.query(sql, params);
      return res.json({ success: true, data });
    } catch (error) {
      return res.status(500).json({ success: false, message: error.message });
    }
  },

  /**
   * POST /api/kpi/auto-compute
   */
  async autoComputeMonthlyKpi(req, res) {
    try {
      let { month, department_code } = req.body || {};
      if (!month || typeof month !== 'string' || month.trim() === '') {
        month = new Date().toISOString().slice(0, 7);
      } else {
        month = month.trim();
      }

      if (department_code === 'ALL') {
        department_code = null;
      }

      if (hasAnyRole(req.user, ROLE_GROUPS.DEPARTMENT_LEADERS)) {
        if (!req.user?.department_code) return res.status(403).json({ success: false, message: 'Tài khoản quản lý khoa chưa được gán khoa.' });
        department_code = req.user.department_code;
      }

      const result = await kpiService.autoComputeMonthlyKpi(month, department_code);
      return res.status(200).json({
        success: true,
        message: `Đã tính toán tự động KPI tháng ${month} cho ${result.computed_count} nhân sự.`,
        data: result
      });
    } catch (error) {
      console.error('[kpiController.autoComputeMonthlyKpi Error]:', error);
      return res.status(400).json({
        success: false,
        message: error.message || 'Lỗi khi tính toán tự động KPI tháng'
      });
    }
  },

  /**
   * POST /api/kpi/evaluate
   */
  async saveKpiEvaluation(req, res) {
    try {
      const evaluated = await kpiService.saveKpiEvaluation(req.body, req.user);
      return res.status(200).json({
        success: true,
        message: `Đã lưu đánh giá và xếp loại KPI cho cán bộ ${req.body.staff_id}.`,
        data: evaluated
      });
    } catch (error) {
      console.error('[kpiController.saveKpiEvaluation Error]:', error);
      return res.status(400).json({
        success: false,
        message: error.message || 'Lỗi khi lưu đánh giá KPI'
      });
    }
  }
};

export default kpiController;
