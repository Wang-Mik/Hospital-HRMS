import { Router } from 'express';
import { shiftController } from '../controllers/shiftController.js';
import { verifyToken, requireRole } from '../middlewares/authMiddleware.js';
import { ROLE_GROUPS } from '../constants/roles.js';
import { validateRequest } from '../middlewares/validateRequest.js';
import {
  scheduleShiftSchema,
  updateShiftSchema,
  recordOverrunSchema,
  approveOverrunSchema
} from '../validations/shiftValidation.js';

const router = Router();

/**
 * @swagger
 * /api/shifts:
 *   post:
 *     summary: Schedule a new shift
 *     tags:
 *       - Shifts
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - staff_id
 *               - department_id
 *               - start_time
 *               - end_time
 *             properties:
 *               staff_id:
 *                 type: string
 *                 example: EMP-DOC-001
 *               department_id:
 *                 type: integer
 *                 example: 1
 *               start_time:
 *                 type: string
 *                 format: date-time
 *                 example: "2026-08-20 07:00:00"
 *               end_time:
 *                 type: string
 *                 format: date-time
 *                 example: "2026-08-20 15:30:00"
 *     responses:
 *       201:
 *         description: Shift scheduled successfully
 *       400:
 *         description: Validation error
 *       409:
 *         description: Shift conflict
 *   get:
 *     summary: List all shifts
 *     tags:
 *       - Shifts
 *     parameters:
 *       - in: query
 *         name: staff_id
 *         schema:
 *           type: string
 *       - in: query
 *         name: department_id
 *         schema:
 *           type: integer
 *       - in: query
 *         name: status
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Shift list retrieved successfully
 */
router.post('/auto-rotate', verifyToken, requireRole(...ROLE_GROUPS.ROSTER_ADMIN_OPERATORS), shiftController.autoRotateTeams);
router.post('/validate-draft', verifyToken, requireRole(...ROLE_GROUPS.ROSTER_ADMIN_OPERATORS), shiftController.validateDraftRoster);
router.get('/benchmark/scenarios', verifyToken, requireRole(...ROLE_GROUPS.ROSTER_ADMIN_OPERATORS), shiftController.getScenarioBenchmarks);
router.post('/batch', verifyToken, requireRole(...ROLE_GROUPS.ROSTER_ADMIN_OPERATORS), shiftController.batchScheduleShifts);
router.get('/departments/:code/delegate', verifyToken, shiftController.getDepartmentRosterDelegate);
router.post('/departments/:code/delegate', verifyToken, requireRole(...ROLE_GROUPS.ROSTER_APPROVERS), shiftController.setDepartmentRosterDelegate);
router.post('/approve-batch', verifyToken, requireRole(...ROLE_GROUPS.ROSTER_APPROVERS), shiftController.approveDepartmentShifts);
router.get('/fill-gap/candidates', verifyToken, requireRole(...ROLE_GROUPS.ROSTER_APPROVERS), shiftController.getFillGapCandidates);
router.post('/fill-gap/dispatch', verifyToken, requireRole(...ROLE_GROUPS.ROSTER_APPROVERS), shiftController.dispatchSurgeCover);
router.get('/overrun/pending', verifyToken, requireRole(...ROLE_GROUPS.ROSTER_APPROVERS), shiftController.getPendingOverrunShifts);
router.post('/:id/overrun/approve', verifyToken, requireRole(...ROLE_GROUPS.ROSTER_APPROVERS), validateRequest({ body: approveOverrunSchema }), shiftController.approveShiftOverrun);
router.post('/:id/overrun', verifyToken, requireRole(...ROLE_GROUPS.CLINICAL_STAFF), validateRequest({ body: recordOverrunSchema }), shiftController.recordShiftOverrun);
router.post('/', verifyToken, validateRequest({ body: scheduleShiftSchema }), shiftController.scheduleShift);
router.get('/', verifyToken, shiftController.getAllShifts);

/**
 * @swagger
 * /api/shifts/{id}:
 *   get:
 *     summary: Get shift by ID
 *     tags:
 *       - Shifts
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Shift record retrieved
 *       404:
 *         description: Shift not found
 */
router.get('/:id', verifyToken, shiftController.getShiftById);
router.patch('/:id', verifyToken, requireRole(...ROLE_GROUPS.ROSTER_APPROVERS), validateRequest({ body: updateShiftSchema }), shiftController.updateShift);
router.delete('/:id', verifyToken, requireRole(...ROLE_GROUPS.ROSTER_APPROVERS), shiftController.deleteShift);

export default router;
