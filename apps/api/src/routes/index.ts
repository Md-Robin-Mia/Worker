import { Router } from 'express';
import authRoutes from './auth.routes';
import dashboardRoutes from './dashboard.routes';
import usersRoutes from './users.routes';
import departmentsRoutes from './departments.routes';
import newspapersRoutes from './newspapers.routes';
import facebookPagesRoutes from './facebook-pages.routes';
import submissionsRoutes from './submissions.routes';
import targetsRoutes from './targets.routes';
import reportsRoutes from './reports.routes';
import notificationsRoutes from './notifications.routes';
import activityLogsRoutes from './activity-logs.routes';
import settingsRoutes from './settings.routes';
import wordpressRoutes from './wordpress.routes';
import facebookPublisherRoutes from './facebook-publisher.routes';

const router = Router();

router.use('/auth', authRoutes);
router.use('/dashboard', dashboardRoutes);
router.use('/users', usersRoutes);
router.use('/departments', departmentsRoutes);
router.use('/newspapers', newspapersRoutes);
router.use('/facebook-pages', facebookPagesRoutes);
router.use('/submissions', submissionsRoutes);
router.use('/targets', targetsRoutes);
router.use('/reports', reportsRoutes);
router.use('/notifications', notificationsRoutes);
router.use('/activity-logs', activityLogsRoutes);
router.use('/settings', settingsRoutes);
router.use('/wordpress', wordpressRoutes);
router.use('/facebook-publisher', facebookPublisherRoutes);

export default router;
