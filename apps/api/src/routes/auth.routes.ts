import { Router } from 'express';
import { login, logout, getMe, updateMyProfile } from '../controllers/auth.controller';
import { authenticate } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { LoginSchema, UpdateProfileSchema } from '@newswork/shared';

const router = Router();

router.post('/login', validateBody(LoginSchema), login);
router.post('/logout', authenticate, logout);
router.get('/me', authenticate, getMe);
router.put('/profile', authenticate, validateBody(UpdateProfileSchema), updateMyProfile);
router.patch('/profile', authenticate, validateBody(UpdateProfileSchema), updateMyProfile);

export default router;
