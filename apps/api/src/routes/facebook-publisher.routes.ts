import express, { Router } from 'express';
import {
  FacebookVideoBroadcastSchema,
  FacebookVideoBroadcastUpdateSchema,
  UserRole,
} from '@newswork/shared';
import { authenticate, requireRole } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import {
  createFacebookPublisherPages,
  deleteFacebookPublisherPage,
  deleteFacebookVideoBroadcast,
  exchangePermanentFacebookPublisherTokens,
  finishMetaResumableVideoUpload,
  getFacebookVideoHistory,
  listFacebookPublisherPages,
  publishFacebookVideo,
  startMetaResumableVideoUpload,
  syncFacebookPublisherPageTokens,
  testAllFacebookPublisherPages,
  testFacebookPublisherPageConnection,
  transferMetaResumableVideoChunk,
  updateFacebookPublisherPage,
  updateFacebookVideoBroadcast,
} from '../controllers/facebook-publisher.controller';

const router = Router();

router.use(authenticate);

router.get('/pages', listFacebookPublisherPages);
router.post('/pages', requireRole(UserRole.SUPER_ADMIN, UserRole.MANAGER), createFacebookPublisherPages);
router.post('/pages/test-all', requireRole(UserRole.SUPER_ADMIN, UserRole.MANAGER), testAllFacebookPublisherPages);
router.post('/pages/sync-tokens', requireRole(UserRole.SUPER_ADMIN, UserRole.MANAGER), syncFacebookPublisherPageTokens);
router.post('/pages/exchange-permanent-tokens', requireRole(UserRole.SUPER_ADMIN, UserRole.MANAGER), exchangePermanentFacebookPublisherTokens);
router.put('/pages/:id', requireRole(UserRole.SUPER_ADMIN, UserRole.MANAGER), updateFacebookPublisherPage);
router.delete('/pages/:id', requireRole(UserRole.SUPER_ADMIN, UserRole.MANAGER), deleteFacebookPublisherPage);
router.post('/pages/:id/delete', requireRole(UserRole.SUPER_ADMIN, UserRole.MANAGER), deleteFacebookPublisherPage);
router.post('/pages/:id/test', requireRole(UserRole.SUPER_ADMIN, UserRole.MANAGER), testFacebookPublisherPageConnection);
router.post('/publish', validateBody(FacebookVideoBroadcastSchema), publishFacebookVideo);
router.post('/upload/meta-start', startMetaResumableVideoUpload);
router.post(
  '/upload/meta-chunk',
  express.raw({ type: '*/*', limit: '10mb' }),
  transferMetaResumableVideoChunk,
);
router.post('/upload/meta-finish', finishMetaResumableVideoUpload);
router.get('/history', getFacebookVideoHistory);
router.put('/history/:id', validateBody(FacebookVideoBroadcastUpdateSchema), updateFacebookVideoBroadcast);
router.patch('/history/:id', validateBody(FacebookVideoBroadcastUpdateSchema), updateFacebookVideoBroadcast);
router.delete('/history/:id', deleteFacebookVideoBroadcast);
router.post('/history/:id/delete', deleteFacebookVideoBroadcast);

export default router;
