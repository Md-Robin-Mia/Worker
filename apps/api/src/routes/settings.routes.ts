import { Router } from 'express';
import { getSettings, updateSettings } from '../controllers/settings.controller';
import { authenticate, requireRole } from '../middleware/auth';
import { UserRole } from '@newswork/shared';

const router = Router();

router.get('/', authenticate, getSettings);
router.put('/', authenticate, requireRole(UserRole.SUPER_ADMIN), updateSettings);

export default router;
