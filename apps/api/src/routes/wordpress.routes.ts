import { Router } from 'express';
import {
  UserRole,
  WordPressBroadcastSchema,
  WordPressBroadcastUpdateSchema,
} from '@newswork/shared';
import { authenticate, requireRole } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import {
  createWordPressSites,
  deleteWordPressBroadcastPost,
  deleteWordPressSite,
  getWordPressBroadcastById,
  getWordPressHistory,
  listWordPressSites,
  publishWordPressPost,
  syncAllWordPressCategories,
  testWordPressSiteConnection,
  updateWordPressBroadcastPost,
  updateWordPressSite,
} from '../controllers/wordpress.controller';

const router = Router();

router.use(authenticate);

router.get('/sites', listWordPressSites);
router.post('/sites', requireRole(UserRole.SUPER_ADMIN, UserRole.MANAGER), createWordPressSites);
router.post('/sites/sync-categories', syncAllWordPressCategories);
router.put('/sites/:id', requireRole(UserRole.SUPER_ADMIN, UserRole.MANAGER), updateWordPressSite);
router.delete('/sites/:id', requireRole(UserRole.SUPER_ADMIN, UserRole.MANAGER), deleteWordPressSite);
router.post('/sites/:id/test', requireRole(UserRole.SUPER_ADMIN, UserRole.MANAGER), testWordPressSiteConnection);
router.post('/publish', validateBody(WordPressBroadcastSchema), publishWordPressPost);
router.get('/history', getWordPressHistory);
router.get('/history/:id', getWordPressBroadcastById);
router.put('/history/:id', validateBody(WordPressBroadcastUpdateSchema), updateWordPressBroadcastPost);
router.patch('/history/:id', validateBody(WordPressBroadcastUpdateSchema), updateWordPressBroadcastPost);
router.delete('/history/:id', deleteWordPressBroadcastPost);

export default router;
