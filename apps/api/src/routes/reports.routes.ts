import { Router } from 'express';
import { getReports, exportReportCSV } from '../controllers/reports.controller';
import { authenticate, requireRole } from '../middleware/auth';
import { UserRole } from '@newswork/shared';

const router = Router();

router.get('/', authenticate, requireRole(UserRole.SUPER_ADMIN, UserRole.MANAGER), getReports);
router.get('/export', authenticate, requireRole(UserRole.SUPER_ADMIN, UserRole.MANAGER), exportReportCSV);

export default router;
