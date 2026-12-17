import { Router } from 'express';
import {
  assignDailyTarget,
  getWorkerDailyTargets,
  getTodayTargetProgress,
  getCurrentWorkerMissPoster,
  acknowledgeCurrentWorkerMissPoster,
  getTargetMissAlertsSummary,
} from '../controllers/targets.controller';
import { authenticate, requireRole } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { AssignDailyTargetSchema, UserRole } from '@newswork/shared';

const router = Router();

router.post('/', authenticate, requireRole(UserRole.SUPER_ADMIN, UserRole.MANAGER), validateBody(AssignDailyTargetSchema), assignDailyTarget);
router.get('/worker/:workerId', authenticate, getWorkerDailyTargets);
router.get('/today', authenticate, getTodayTargetProgress);
router.get('/miss-poster/current', authenticate, getCurrentWorkerMissPoster);
router.post('/miss-poster/:alertId/acknowledge', authenticate, acknowledgeCurrentWorkerMissPoster);
router.get('/miss-alerts/summary', authenticate, requireRole(UserRole.SUPER_ADMIN, UserRole.MANAGER), getTargetMissAlertsSummary);

export default router;
