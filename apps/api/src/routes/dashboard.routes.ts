import { Router } from 'express';
import {
  getAdminDashboardStats,
  getManagerDashboardStats,
  getWorkerDashboardStats,
  getDashboardStats,
} from '../controllers/dashboard.controller';
import { authenticate } from '../middleware/auth';

const router = Router();

router.get('/stats', authenticate, getDashboardStats);
router.get('/admin', authenticate, getAdminDashboardStats);
router.get('/manager', authenticate, getManagerDashboardStats);
router.get('/worker', authenticate, getWorkerDashboardStats);

export default router;
