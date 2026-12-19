import { Router } from 'express';
import { hrController } from '../controllers/hrController.js';
import { verifyToken, requireRole } from '../middlewares/authMiddleware.js';
import { ROLE_GROUPS } from '../constants/roles.js';
import hrRuleRoutes from './hrRuleRoutes.js';

const router = Router();

const hrManagementRoles = ROLE_GROUPS.HR_OPERATIONS;
const hrApproverRoles = ROLE_GROUPS.HOSPITAL_APPROVERS;

router.use('/config', hrRuleRoutes);

router.get('/contracts', verifyToken, requireRole(...hrManagementRoles), hrController.getContracts);
router.post('/contracts', verifyToken, requireRole(...hrManagementRoles), hrController.saveContract);

router.get('/insurances', verifyToken, requireRole(...hrManagementRoles), hrController.getInsurances);
router.put('/insurances/:staff_id', verifyToken, requireRole(...hrManagementRoles), hrController.updateInsurance);

router.get('/rewards-disciplines', verifyToken, requireRole(...hrManagementRoles), hrController.getCommendationsDisciplines);
router.post('/rewards-disciplines', verifyToken, requireRole(...hrApproverRoles), hrController.createCommendationDiscipline);
router.get('/rewards-disciplines/nominations', verifyToken, requireRole(...hrManagementRoles, ...ROLE_GROUPS.DEPARTMENT_LEADERS, ...hrApproverRoles), hrController.listRecognitionNominations);
router.post('/rewards-disciplines/nominations', verifyToken, requireRole(...hrManagementRoles, ...ROLE_GROUPS.DEPARTMENT_LEADERS), hrController.createRecognitionNomination);
router.patch('/rewards-disciplines/nominations/:id', verifyToken, requireRole(...hrManagementRoles, ...hrApproverRoles), hrController.decideRecognitionNomination);

router.patch('/salary-increment/:staff_id', verifyToken, requireRole(...hrApproverRoles), hrController.updateSalaryIncrement);

export default router;
