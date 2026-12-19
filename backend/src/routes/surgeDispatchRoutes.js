import { Router } from 'express';
import { surgeDispatchController } from '../controllers/surgeDispatchController.js';
import { verifyToken, requireClinicalDispatcher } from '../middlewares/authMiddleware.js';
import { validateRequest } from '../middlewares/validateRequest.js';
import {
  createDispatchSchema,
  logCallSchema,
  resolveDispatchSchema,
  selfRespondSchema,
  escalateDispatchSchema
} from '../validations/surgeDispatchValidation.js';

const router = Router();

// Command SLA Analytics & Historical Compliance
router.get(
  '/analytics',
  verifyToken,
  requireClinicalDispatcher,
  surgeDispatchController.getAnalytics
);

// Candidate recommendation query (with 5 Hard Gates, Donor Impact Guard, Team Builder & Benchmark)
router.get(
  '/candidates/:departmentCode',
  verifyToken,
  requireClinicalDispatcher,
  surgeDispatchController.getCandidates
);

// Create surge dispatch session
router.post(
  '/',
  verifyToken,
  requireClinicalDispatcher,
  validateRequest({ body: createDispatchSchema }),
  surgeDispatchController.createDispatch
);

// Get active surge dispatches
router.get(
  '/active',
  verifyToken,
  surgeDispatchController.getActiveDispatches
);

// Two-Way Responder Self-Acknowledge / Auto-Failover (Breakthrough C - own dispatch only)
router.post(
  '/:id/self-respond',
  verifyToken,
  validateRequest({ body: selfRespondSchema }),
  surgeDispatchController.selfRespond
);

// One-Click Cross-Department Escalation (Level 1 -> Level 2 / Code Red)
router.post(
  '/:id/escalate',
  verifyToken,
  requireClinicalDispatcher,
  validateRequest({ body: escalateDispatchSchema }),
  surgeDispatchController.escalateDispatch
);

// Dispatcher logs call result
router.post(
  '/:id/log-call',
  verifyToken,
  requireClinicalDispatcher,
  validateRequest({ body: logCallSchema }),
  surgeDispatchController.logCallResult
);

// Resolve surge dispatch session
router.post(
  '/:id/resolve',
  verifyToken,
  requireClinicalDispatcher,
  validateRequest({ body: resolveDispatchSchema }),
  surgeDispatchController.resolveDispatch
);

export default router;
