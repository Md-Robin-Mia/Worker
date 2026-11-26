import { Router } from 'express';
import {
  submitNews,
  submitVideo,
  getNewsSubmissions,
  getVideoSubmissions,
  flagSubmission,
  revokeSubmission,
  unflagSubmission,
  extractUrlMetadata,
} from '../controllers/submissions.controller';
import { authenticate, requireRole } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import {
  SubmitNewsSchema,
  SubmitVideoSchema,
  FlagSubmissionSchema,
  RevokeSubmissionSchema,
  UserRole,
} from '@newswork/shared';

const router = Router();

router.post('/news', authenticate, requireRole(UserRole.WORKER), validateBody(SubmitNewsSchema), submitNews);
router.post('/videos', authenticate, requireRole(UserRole.WORKER), validateBody(SubmitVideoSchema), submitVideo);

router.get('/news', authenticate, getNewsSubmissions);
router.get('/videos', authenticate, getVideoSubmissions);
router.get('/metadata', authenticate, extractUrlMetadata);

router.put(
  '/:type/:id/flag',
  authenticate,
  requireRole(UserRole.SUPER_ADMIN, UserRole.MANAGER),
  validateBody(FlagSubmissionSchema),
  flagSubmission
);

router.put(
  '/:type/:id/revoke',
  authenticate,
  requireRole(UserRole.SUPER_ADMIN, UserRole.MANAGER),
  validateBody(RevokeSubmissionSchema),
  revokeSubmission
);

router.put(
  '/:type/:id/unflag',
  authenticate,
  requireRole(UserRole.SUPER_ADMIN, UserRole.MANAGER),
  unflagSubmission
);

export default router;
