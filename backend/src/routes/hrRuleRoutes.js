import { Router } from 'express';
import { hrRuleController } from '../controllers/hrRuleController.js';
import { requireRole } from '../middlewares/authMiddleware.js';
import { ROLE_GROUPS } from '../constants/roles.js';

const router = Router();
const hrOperator = requireRole(...ROLE_GROUPS.HR_OPERATIONS);
const ruleApprover = requireRole(...ROLE_GROUPS.HOSPITAL_APPROVERS);

router.get('/:domain/effective', hrOperator, hrRuleController.effective);
router.get('/:domain', hrOperator, hrRuleController.list);
router.post('/:domain', hrOperator, hrRuleController.createDraft);
router.post('/:id/submit', hrOperator, hrRuleController.submit);
router.post('/:id/approve', ruleApprover, hrRuleController.approve);

export default router;
