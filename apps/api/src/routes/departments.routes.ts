import { Router } from 'express';
import { getDepartments, createDepartment, updateDepartment } from '../controllers/departments.controller';
import { authenticate, requireRole } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { CreateDepartmentSchema, UserRole } from '@newswork/shared';

const router = Router();

router.get('/', authenticate, getDepartments);
router.post('/', authenticate, requireRole(UserRole.SUPER_ADMIN), validateBody(CreateDepartmentSchema), createDepartment);
router.put('/:id', authenticate, requireRole(UserRole.SUPER_ADMIN), updateDepartment);

export default router;
