import { Router } from 'express';
import { getNewspapers, createNewspaper, updateNewspaper, deleteNewspaper } from '../controllers/newspapers.controller';
import { authenticate, requireRole } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { CreateNewspaperSchema, UserRole } from '@newswork/shared';

const router = Router();

router.get('/', authenticate, getNewspapers);
router.post('/', authenticate, requireRole(UserRole.SUPER_ADMIN), validateBody(CreateNewspaperSchema), createNewspaper);
router.put('/:id', authenticate, requireRole(UserRole.SUPER_ADMIN), updateNewspaper);
router.delete('/:id', authenticate, requireRole(UserRole.SUPER_ADMIN), deleteNewspaper);

export default router;
