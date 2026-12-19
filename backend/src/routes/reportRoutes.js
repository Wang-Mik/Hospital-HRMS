import { Router } from 'express';
import reportController from '../controllers/reportController.js';
import { verifyToken, requireRole } from '../middlewares/authMiddleware.js';
import { ROLE_GROUPS } from '../constants/roles.js';

const router = Router();
router.use(verifyToken);

const managementRoles = [
  ...new Set([
    ...ROLE_GROUPS.HR_OPERATIONS,
    ...ROLE_GROUPS.PAYROLL_OPERATORS,
    ...ROLE_GROUPS.DEPARTMENT_LEADERS,
    ...ROLE_GROUPS.CLINICAL_QA
  ])
];

router.get('/individual/:staff_id', reportController.getIndividualReport);
router.get('/department/:dept_code', requireRole(...managementRoles), reportController.getDepartmentReport);
router.get('/discrepancies', requireRole(...managementRoles), reportController.getDiscrepanciesReport);
router.get('/commendations-disciplines', requireRole(...managementRoles), reportController.getCommendationsDisciplinesReport);
router.get('/attendance-devices', requireRole(...managementRoles), reportController.getAttendanceDevicesReport);

export default router;
