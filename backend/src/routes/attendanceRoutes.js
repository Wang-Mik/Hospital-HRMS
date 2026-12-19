import { Router } from 'express';
import { attendanceController } from '../controllers/attendanceController.js';
import { validateRequest } from '../middlewares/validateRequest.js';
import { requireRole } from '../middlewares/authMiddleware.js';
import { ROLE_GROUPS } from '../constants/roles.js';
import {
  clockInSchema,
  clockOutSchema,
  createDeviceSchema,
  submitAdjustmentSchema,
  reviewAdjustmentSchema
} from '../validations/attendanceValidation.js';

const router = Router();

/**
 * @swagger
 * /api/attendance/clock-in:
 *   post:
 *     summary: Clock in staff member
 *     tags:
 *       - Attendance
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - staff_id
 *             properties:
 *               staff_id:
 *                 type: string
 *                 example: EMP-DOC-001
 *               shift_id:
 *                 type: string
 *               clock_in_method:
 *                 type: string
 *                 default: KIOSK_TERMINAL
 *     responses:
 *       201:
 *         description: Clock-in recorded successfully
 *       400:
 *         description: Validation error
 *       403:
 *         description: Staff member not assigned to shift
 *       404:
 *         description: Shift not found
 *       409:
 *         description: Active clock-in session exists
 */
router.post('/clock-in', validateRequest({ body: clockInSchema }), attendanceController.clockIn);

/**
 * @swagger
 * /api/attendance/{id}/clock-out:
 *   post:
 *     summary: Clock out staff member
 *     tags:
 *       - Attendance
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Clock-out recorded successfully
 *       400:
 *         description: Already clocked out
 *       404:
 *         description: Attendance record not found
 */
router.post('/:id/clock-out', validateRequest({ body: clockOutSchema }), attendanceController.clockOut);

/**
 * @swagger
 * /api/attendance:
 *   get:
 *     summary: List attendance records
 *     tags:
 *       - Attendance
 *     responses:
 *       200:
 *         description: List of attendance records
 */
router.get('/', attendanceController.getAllAttendances);

// Simulated Attendance Devices Registry (ID + Location)
const deviceManagers = requireRole(...ROLE_GROUPS.HR_OPERATIONS);
const adjustmentApprovers = requireRole(...ROLE_GROUPS.HR_OPERATIONS, ...ROLE_GROUPS.DEPARTMENT_LEADERS);

router.get('/devices', attendanceController.getDevices);
router.post('/devices', deviceManagers, validateRequest({ body: createDeviceSchema }), attendanceController.createDevice);
router.put('/devices/:id', deviceManagers, attendanceController.updateDevice);
router.delete('/devices/:id', deviceManagers, attendanceController.deleteDevice);

// Attendance Adjustment Request -> Approve/Feedback -> Sync
router.get('/adjustments', attendanceController.getAdjustments);
router.post('/adjustments', validateRequest({ body: submitAdjustmentSchema }), attendanceController.submitAdjustment);
router.patch('/adjustments/:id/review', adjustmentApprovers, validateRequest({ body: reviewAdjustmentSchema }), attendanceController.reviewAdjustment);

/**
 * @swagger
 * /api/attendance/{id}:
 *   get:
 *     summary: Get attendance record by ID
 *     tags:
 *       - Attendance
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Attendance record details
 *       404:
 *         description: Attendance record not found
 */
router.get('/:id', attendanceController.getAttendanceById);

export default router;
