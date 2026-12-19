import reportService from '../services/reportService.js';
import { ROLE_GROUPS, hasAnyRole } from '../constants/roles.js';

export const reportController = {
  async getIndividualReport(req, res) {
    try {
      const { staff_id } = req.params;
      const canViewOthers = hasAnyRole(req.user, [
        ...ROLE_GROUPS.HR_OPERATIONS,
        ...ROLE_GROUPS.PAYROLL_OPERATORS,
        ...ROLE_GROUPS.DEPARTMENT_LEADERS
      ]);
      if (req.user && !canViewOthers && req.user.employee_code !== staff_id) {
        return res.status(403).json({
          success: false,
          message: 'Bạn chỉ có thể xuất báo cáo tổng hợp của chính mình.'
        });
      }
      const data = await reportService.getIndividualReport(staff_id, req.query);
      return res.status(200).json({ success: true, data });
    } catch (error) {
      return res.status(error.statusCode || 500).json({ success: false, message: error.message });
    }
  },

  async getDepartmentReport(req, res) {
    try {
      const deptCode = req.params.dept_code || req.query.department_code || 'ALL';
      const data = await reportService.getDepartmentReport(deptCode, req.query);
      return res.status(200).json({ success: true, data });
    } catch (error) {
      return res.status(error.statusCode || 500).json({ success: false, message: error.message });
    }
  },

  async getDiscrepanciesReport(req, res) {
    try {
      const data = await reportService.getDiscrepanciesReport(req.query);
      return res.status(200).json({ success: true, data });
    } catch (error) {
      return res.status(error.statusCode || 500).json({ success: false, message: error.message });
    }
  },

  async getCommendationsDisciplinesReport(req, res) {
    try {
      const data = await reportService.getCommendationsDisciplinesReport(req.query);
      return res.status(200).json({ success: true, data });
    } catch (error) {
      return res.status(error.statusCode || 500).json({ success: false, message: error.message });
    }
  },

  async getAttendanceDevicesReport(req, res) {
    try {
      const data = await reportService.getAttendanceDevicesReport();
      return res.status(200).json({ success: true, data });
    } catch (error) {
      return res.status(error.statusCode || 500).json({ success: false, message: error.message });
    }
  }
};

export default reportController;
