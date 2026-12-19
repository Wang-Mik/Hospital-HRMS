import { Router } from 'express';
import payrollController from '../controllers/payrollController.js';
import { requireRole } from '../middlewares/authMiddleware.js';
import { ROLE_GROUPS } from '../constants/roles.js';
import { validateRequest } from '../middlewares/validateRequest.js';
import {
  createPayrollRunSchema,
  updatePayrollRunStatusSchema,
  generatePayrollRunSchema,
  updatePayRateSchema,
  reportPaySlipIssueSchema,
  createPaySlipSchema,
  importPaySlipsSchema,
  paymentElectionSchema,
  resolvePaySlipDisputeSchema,
  recalculatePayrollRunSchema
} from '../validations/payrollValidation.js';

const router = Router();

const payrollOperators = requireRole(...ROLE_GROUPS.PAYROLL_OPERATORS);
const payrollApprovers = requireRole(...ROLE_GROUPS.PAYROLL_APPROVERS);

/**
 * @swagger
 * /api/payroll/runs:
 *   post:
 *     summary: Initiate a payroll run
 *     tags:
 *       - Payroll Runs
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - start_date
 *               - end_date
 *     responses:
 *       201:
 *         description: Payroll run created successfully
 *       400:
 *         description: Missing mandatory dates
 *   get:
 *     summary: List all payroll runs
 *     tags:
 *       - Payroll Runs
 *     responses:
 *       200:
 *         description: Payroll run list retrieved successfully
 */
router.post('/runs', payrollOperators, validateRequest({ body: createPayrollRunSchema }), payrollController.createPayrollRun);
router.post('/run', payrollOperators, validateRequest({ body: createPayrollRunSchema }), payrollController.createPayrollRun);
router.get('/runs', payrollOperators, payrollController.getAllPayrollRuns);
router.patch('/runs/:id/status', payrollApprovers, validateRequest({ body: updatePayrollRunStatusSchema }), payrollController.updatePayrollRunStatus);
router.post('/runs/generate', payrollOperators, validateRequest({ body: generatePayrollRunSchema }), payrollController.generatePayrollRun);

/**
 * @swagger
 * /api/payroll/runs/{id}:
 *   get:
 *     summary: Get payroll run by ID
 *     tags:
 *       - Payroll Runs
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Payroll run details
 *       404:
 *         description: Payroll run not found
 */
router.get('/runs/:id', payrollOperators, payrollController.getPayrollRunById);
router.get('/runs/:id/slips', payrollOperators, payrollController.getPaySlipsByRunId);
router.get('/runs/:id/export-timesheets', payrollOperators, payrollController.exportRunTimesheets);
router.get('/runs/:id/bank-disbursement', payrollOperators, payrollController.getRunBankDisbursement);
router.post('/runs/:id/import-slips', payrollOperators, validateRequest({ body: importPaySlipsSchema }), payrollController.importPaySlipsForRun);
router.post('/runs/:id/recalculate', payrollOperators, validateRequest({ body: recalculatePayrollRunSchema }), payrollController.recalculatePayrollRun);

router.get('/disputes', payrollController.getPaySlipDisputes);
router.patch('/disputes/:id/resolve', payrollOperators, validateRequest({ body: resolvePaySlipDisputeSchema }), payrollController.resolvePaySlipDispute);

/**
 * @swagger
 * /api/payroll/payslips/{staff_id}:
 *   get:
 *     summary: Get pay slips for staff member
 *     tags:
 *       - Pay Slips
 *     parameters:
 *       - in: path
 *         name: staff_id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Pay slip history
 */
router.get('/payslips/:staff_id', payrollController.getPaySlipsByStaffId);
router.post('/payslips/:id/confirm', payrollController.confirmPaySlip);
router.post('/payslips/:id/report-issue', validateRequest({ body: reportPaySlipIssueSchema }), payrollController.reportPaySlipDiscrepancy);
router.get('/staff/:staff_id/payslips', payrollController.getPaySlipsByStaffId);
router.get('/rates', payrollOperators, payrollController.getAllPayRates);
router.get('/rates/:staff_id', payrollController.getPayRateByStaffId);
router.put('/rates/:staff_id', payrollApprovers, validateRequest({ body: updatePayRateSchema }), payrollController.updatePayRate);

/**
 * @swagger
 * /api/payroll/payslips:
 *   post:
 *     summary: Create pay slip record
 *     tags:
 *       - Pay Slips
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - run_id
 *               - staff_id
 *     responses:
 *       201:
 *         description: Pay slip created successfully
 *       400:
 *         description: Missing run_id or staff_id
 */
router.post('/payslips', payrollOperators, validateRequest({ body: createPaySlipSchema }), payrollController.createPaySlip);

/**
 * @swagger
 * /api/payroll/elections:
 *   post:
 *     summary: Add payment election (direct deposit)
 *     tags:
 *       - Payment Elections
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - staff_id
 *               - bank_name
 *               - account_number
 *               - routing_number
 *     responses:
 *       201:
 *         description: Payment election created successfully
 *       400:
 *         description: Missing mandatory bank election fields
 * 
 * /api/payroll/elections/{staff_id}:
 *   get:
 *     summary: Get payment elections for staff member
 *     tags:
 *       - Payment Elections
 *     parameters:
 *       - in: path
 *         name: staff_id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Payment elections list
 */
router.post('/elections', validateRequest({ body: paymentElectionSchema }), payrollController.addPaymentElection);
router.get('/elections/:staff_id', payrollController.getPaymentElectionsByStaffId);

export default router;
