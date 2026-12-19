import { Router } from 'express';
import { payrollReconciliationController } from '../controllers/payrollReconciliationController.js';
import { requireRole } from '../middlewares/authMiddleware.js';
import { ROLE_GROUPS } from '../constants/roles.js';

const router = Router();
const accounting = requireRole(...ROLE_GROUPS.ACCOUNTING, 'SUPER_ADMIN');
const payrollOperators = requireRole(...ROLE_GROUPS.PAYROLL_OPERATORS);
const hrCreators = requireRole(...ROLE_GROUPS.HR_OPERATIONS);

router.get('/mine', payrollReconciliationController.mine);
router.get('/', payrollOperators, payrollReconciliationController.list);
router.post('/', accounting, payrollReconciliationController.create);
router.get('/:id', payrollOperators, payrollReconciliationController.get);
router.patch('/rows/:rowId/accounting-resolution', accounting, payrollReconciliationController.resolveRow);
router.post('/rows/:rowId/employee-decision', payrollReconciliationController.employeeDecision);
router.post('/:batchId/create-run', hrCreators, payrollReconciliationController.createRun);

export default router;
