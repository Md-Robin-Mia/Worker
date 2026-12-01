import { Router } from 'express';
import { getFacebookPages, createFacebookPage, updateFacebookPage } from '../controllers/facebook-pages.controller';
import { authenticate, requireRole } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { CreateFacebookPageSchema, UserRole } from '@newswork/shared';

const router = Router();

router.get('/', authenticate, getFacebookPages);
router.post('/', authenticate, requireRole(UserRole.SUPER_ADMIN), validateBody(CreateFacebookPageSchema), createFacebookPage);
router.put('/:id', authenticate, requireRole(UserRole.SUPER_ADMIN), updateFacebookPage);

export default router;
