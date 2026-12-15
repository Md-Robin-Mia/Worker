import { Router } from 'express';
import { UserRole, WordPressBroadcastSchema } from '@newswork/shared';
import { authenticate, requireRole } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import {
  createWordPressSites,
  deleteWordPressSite,
  getWordPressHistory,
  listWordPressSites,
  publishWordPressPost,
  syncAllWordPressCategories,
  testWordPressSiteConnection,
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

export default router;
