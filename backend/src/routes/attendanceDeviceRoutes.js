import { Router } from 'express';
import attendanceDeviceController from '../controllers/attendanceDeviceController.js';

const router = Router();

// Authenticated by the per-device x-device-token in the service, not by a staff JWT.
router.post('/events', attendanceDeviceController.ingest);

export default router;
