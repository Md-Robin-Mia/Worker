import { Router } from 'express';
import { getActivityLogs } from '../controllers/activity-logs.controller';
import { authenticate, requireRole } from '../middleware/auth';
import { UserRole } from '@newswork/shared';

const router = Router();

router.get('/', authenticate, requireRole(UserRole.SUPER_ADMIN, UserRole.MANAGER), getActivityLogs);

export default router;
