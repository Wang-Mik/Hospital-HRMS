import { Router } from 'express';
import configController from '../controllers/configController.js';
import { verifyToken, requireRole } from '../middlewares/authMiddleware.js';
import { validateRequest } from '../middlewares/validateRequest.js';
import { ROLE_GROUPS } from '../constants/roles.js';
import {
  updateHospitalPolicySchema,
  upsertPayrollScopeSchema,
  upsertSeniorityTierSchema,
  upsertKpiConfigSchema,
  updateSurgePlaybookSchema
} from '../validations/configValidation.js';

const router = Router();
router.use(verifyToken);

const policyEditors = [...new Set([...ROLE_GROUPS.PAYROLL_OPERATORS, ...ROLE_GROUPS.HR_OPERATIONS])];
const kpiEditors = [...new Set([...ROLE_GROUPS.HR_OPERATIONS, ...ROLE_GROUPS.KPI_EVALUATORS])];

router.get('/all', configController.getAllConfigs);
router.get('/policies', configController.getHospitalPolicy);
router.put('/policies', requireRole(...policyEditors), validateRequest({ body: updateHospitalPolicySchema }), configController.updateHospitalPolicy);

router.get('/payroll/scopes', configController.getPayrollScopes);
router.put('/payroll/scopes', requireRole(...policyEditors), validateRequest({ body: upsertPayrollScopeSchema }), configController.upsertPayrollScope);
router.delete('/payroll/scopes/:id', requireRole(...policyEditors), configController.deletePayrollScope);

router.get('/seniority-tiers', configController.getSeniorityTiers);
router.post('/seniority-tiers', requireRole(...policyEditors), validateRequest({ body: upsertSeniorityTierSchema }), configController.upsertSeniorityTier);
router.put('/seniority-tiers/:id', requireRole(...policyEditors), validateRequest({ body: upsertSeniorityTierSchema }), configController.upsertSeniorityTier);
router.delete('/seniority-tiers/:id', requireRole(...policyEditors), configController.deleteSeniorityTier);

router.get('/kpi', configController.getKpiConfigs);
router.put('/kpi', requireRole(...kpiEditors), validateRequest({ body: upsertKpiConfigSchema }), configController.upsertKpiConfig);
router.delete('/kpi/:id', requireRole(...kpiEditors), configController.deleteKpiConfig);

router.get('/surge-playbooks', configController.getSurgePlaybooks);
router.put('/surge-playbooks/:code', requireRole(...ROLE_GROUPS.ROSTER_APPROVERS), validateRequest({ body: updateSurgePlaybookSchema }), configController.updateSurgePlaybook);

export default router;
