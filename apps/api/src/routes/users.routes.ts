import { Router } from 'express';
import {
  getUsers,
  getWorkerProfile,
  createUser,
  updateUser,
  deleteUser,
} from '../controllers/users.controller';
import { authenticate, requireRole } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { CreateUserSchema, UpdateUserSchema, UserRole } from '@newswork/shared';

const router = Router();

router.get('/', authenticate, getUsers);
router.get('/:id/profile', authenticate, getWorkerProfile);
router.post('/', authenticate, requireRole(UserRole.SUPER_ADMIN, UserRole.MANAGER), validateBody(CreateUserSchema), createUser);
router.put('/:id', authenticate, requireRole(UserRole.SUPER_ADMIN, UserRole.MANAGER), validateBody(UpdateUserSchema), updateUser);
router.delete('/:id', authenticate, requireRole(UserRole.SUPER_ADMIN, UserRole.MANAGER), deleteUser);

export default router;
