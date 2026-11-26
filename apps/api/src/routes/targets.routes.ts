import { Router } from 'express';
import {
  assignDailyTarget,
  getWorkerDailyTargets,
  getTodayTargetProgress,
} from '../controllers/targets.controller';
import { authenticate, requireRole } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { AssignDailyTargetSchema, UserRole } from '@newswork/shared';

const router = Router();

router.post('/', authenticate, requireRole(UserRole.SUPER_ADMIN, UserRole.MANAGER), validateBody(AssignDailyTargetSchema), assignDailyTarget);
router.get('/worker/:workerId', authenticate, getWorkerDailyTargets);
router.get('/today', authenticate, getTodayTargetProgress);

export default router;
