import attendanceService from '../services/attendanceService.js';
import { ROLE_GROUPS, hasAnyRole } from '../constants/roles.js';

const ATTENDANCE_PROXY_ROLES = [
  ...ROLE_GROUPS.HR_OPERATIONS,
  ...ROLE_GROUPS.DEPARTMENT_LEADERS
];

export const attendanceController = {
  /**
   * POST /api/attendance/clock-in
   */
  async clockIn(req, res) {
    const {
      staff_id,
      shift_id = null,
      clock_in_method = 'KIOSK_TERMINAL',
      clock_in_time = null
    } = req.body;

    if (!staff_id) {
      return res.status(400).json({
        success: false,
        message: 'staff_id is mandatory for clock-in.'
      });
    }

    if (
      req.user &&
      !hasAnyRole(req.user, ATTENDANCE_PROXY_ROLES) &&
      req.user.employee_code !== staff_id
    ) {
      return res.status(403).json({
        success: false,
        message: 'Quyền truy cập bị từ chối: Bạn chỉ có thể chấm công vào ca cho chính mình.'
      });
    }

    const validMethods = ['BIOMETRIC', 'RFID_CARD', 'MOBILE_GEOFENCE', 'KIOSK_TERMINAL', 'MANUAL_OVERRIDE'];
    if (!validMethods.includes(clock_in_method)) {
      return res.status(400).json({
        success: false,
        message: `Invalid clock_in_method. Must be one of: ${validMethods.join(', ')}`
      });
    }

    try {
      const data = await attendanceService.clockIn({
        staff_id,
        shift_id,
        clock_in_method,
        clock_in_time,
        device_id: req.body.device_id || null,
        device_code: req.body.device_code || null,
        device_location: req.body.device_location || null
      });

      return res.status(201).json({
        success: true,
        message: 'Clock-in recorded successfully',
        data
      });
    } catch (error) {
      if (error.statusCode) {
        const resp = {
          success: false,
          message: error.message
        };
        if (error.active_attendance) {
          resp.active_attendance = error.active_attendance;
        }
        return res.status(error.statusCode).json(resp);
      }
      console.error('[attendanceController.clockIn Error]:', error);
      return res.status(500).json({
        success: false,
        message: 'Failed to record clock-in',
        error: error.message
      });
    }
  },

  /**
   * POST /api/attendance/:id/clock-out
   */
  async clockOut(req, res) {
    const { id } = req.params;
    const { clock_out_time = null, handover_notes = null } = req.body;

    try {
      const data = await attendanceService.clockOut(id, {
        clock_out_time,
        handover_notes,
        actor: req.user || null
      });
      return res.status(200).json({
        success: true,
        message: 'Clock-out recorded successfully',
        data
      });
    } catch (error) {
      if (error.statusCode) {
        return res.status(error.statusCode).json({
          success: false,
          message: error.message
        });
      }
      console.error('[attendanceController.clockOut Error]:', error);
      return res.status(500).json({
        success: false,
        message: 'Failed to record clock-out',
        error: error.message
      });
    }
  },

  /**
   * GET /api/attendance
   */
  async getAllAttendances(req, res) {
    try {
      const { staff_id, shift_id, status, date } = req.query;
      const rows = await attendanceService.getAllAttendances({ staff_id, shift_id, status, date });

      return res.status(200).json({
        success: true,
        count: rows.length,
        data: rows
      });
    } catch (error) {
      console.error('[attendanceController.getAllAttendances Error]:', error);
      return res.status(500).json({
        success: false,
        message: 'Failed to retrieve attendance records',
        error: error.message
      });
    }
  },

  /**
   * GET /api/attendance/:id
   */
  async getAttendanceById(req, res) {
    const { id } = req.params;
    try {
      const record = await attendanceService.getAttendanceById(id);
      if (!record) {
        return res.status(404).json({
          success: false,
          message: `Attendance record not found with ID: ${id}`
        });
      }

      return res.status(200).json({
        success: true,
        data: record
      });
    } catch (error) {
      console.error('[attendanceController.getAttendanceById Error]:', error);
      return res.status(500).json({
        success: false,
        message: 'Failed to retrieve attendance record',
        error: error.message
      });
    }
  },

  async getDevices(req, res) {
    try {
      const activeOnly = req.query.active_only === 'true';
      const data = await attendanceService.getDevices({ active_only: activeOnly });
      return res.status(200).json({ success: true, count: data.length, data });
    } catch (error) {
      return res.status(500).json({ success: false, message: error.message });
    }
  },

  async createDevice(req, res) {
    try {
      const actor = { ...(req.user || {}), ip: req.ip };
      const data = await attendanceService.createDevice(req.body, actor);
      return res.status(201).json({ success: true, message: 'Đã thêm thiết bị chấm công giả lập.', data });
    } catch (error) {
      return res.status(error.statusCode || 400).json({ success: false, message: error.message });
    }
  },

  async updateDevice(req, res) {
    try {
      const actor = { ...(req.user || {}), ip: req.ip };
      const data = await attendanceService.updateDevice(req.params.id, req.body, actor);
      return res.status(200).json({ success: true, message: 'Đã cập nhật thông tin thiết bị chấm công.', data });
    } catch (error) {
      return res.status(error.statusCode || 400).json({ success: false, message: error.message });
    }
  },

  async deleteDevice(req, res) {
    try {
      const actor = { ...(req.user || {}), ip: req.ip };
      const data = await attendanceService.deleteDevice(req.params.id, actor);
      return res.status(200).json({ success: true, message: 'Đã xóa thiết bị chấm công.', data });
    } catch (error) {
      return res.status(error.statusCode || 400).json({ success: false, message: error.message });
    }
  },

  async submitAdjustment(req, res) {
    try {
      const actor = { ...(req.user || {}), ip: req.ip };
      const targetStaffId = req.body.staff_id || req.user?.employee_code;
      if (req.user && !hasAnyRole(req.user, ATTENDANCE_PROXY_ROLES) && targetStaffId !== req.user.employee_code) {
        return res.status(403).json({
          success: false,
          message: 'Bạn chỉ có thể gửi yêu cầu sửa công cho chính mình.'
        });
      }
      const data = await attendanceService.submitAdjustment({ ...req.body, staff_id: targetStaffId }, actor);
      return res.status(201).json({ success: true, message: 'Đã gửi yêu cầu sửa công chờ phê duyệt.', data });
    } catch (error) {
      return res.status(error.statusCode || 400).json({ success: false, message: error.message });
    }
  },

  async getAdjustments(req, res) {
    try {
      const query = { ...req.query };
      if (req.user && !hasAnyRole(req.user, ATTENDANCE_PROXY_ROLES)) {
        query.staff_id = req.user.employee_code;
      }
      const data = await attendanceService.getAdjustments(query);
      return res.status(200).json({ success: true, count: data.length, data });
    } catch (error) {
      return res.status(500).json({ success: false, message: error.message });
    }
  },

  async reviewAdjustment(req, res) {
    try {
      const actor = { ...(req.user || {}), ip: req.ip };
      const data = await attendanceService.reviewAdjustment(req.params.id, req.body, actor);
      return res.status(200).json({
        success: true,
        message: 'Đã xử lý yêu cầu sửa công và đồng bộ dữ liệu liên quan.',
        data
      });
    } catch (error) {
      return res.status(error.statusCode || 400).json({ success: false, message: error.message });
    }
  }
};

export default attendanceController;
