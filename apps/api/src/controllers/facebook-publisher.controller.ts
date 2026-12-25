import { Response } from 'express';
import mongoose from 'mongoose';
import {
  ActivityAction,
  CreateFacebookPublisherPageSchema,
  ExchangePermanentFacebookTokensSchema,
  NotificationType,
  UpdateFacebookPublisherPageSchema,
  UserRole,
  assertSafeExternalVideoUrl,
  canUserEditFacebookVideoBroadcast,
  maskFacebookTokenHint,
  normalizeFacebookPageId,
  normalizeFacebookPageUrl,
  normalizeFacebookPostTitle,
  parseBulkFacebookPagesText,
  parseWatermarkLogoDataUrl,
  summarizeFacebookVideoDeleteOutcome,
  type IFacebookPublisherPage,
} from '@newswork/shared';
import { AuthRequest } from '../middleware/auth';
import { FacebookPageModel } from '../models/FacebookPage';
import {
  FacebookPublisherPageModel,
  type IFacebookPublisherPageDocument,
} from '../models/FacebookPublisherPage';
import { FacebookVideoBroadcastModel } from '../models/FacebookVideoBroadcast';
import { UserModel } from '../models/User';
import { logActivity } from '../services/activity.service';
import { notifySuperAdminsAndManagers } from '../services/notification.service';
import {
  decryptFacebookToken,
  deleteFacebookVideoBroadcastResults,
  encryptFacebookToken,
  exchangeAndSyncPermanentFacebookTokensService,
  finalizeMetaResumableBroadcastService,
  publishFacebookVideoBroadcast,
  startMetaResumableSessionsService,
  syncFacebookPageTokensService,
  testFacebookPageConnection,
  transferMetaResumableChunkService,
  updateFacebookVideoBroadcastResults,
} from '../services/facebook-publisher.service';
import { runWithConcurrency } from '../services/wordpress.service';

const activeVideoBroadcastLocks = new Map<string, Promise<any>>();

function serializePage(
  page: any,
  fbPageMap: Map<string, string>,
  includeAdminFields: boolean,
): IFacebookPublisherPage {
  const linkedId = page.linkedFacebookPageId ? String(page.linkedFacebookPageId) : null;
  return {
    _id: String(page._id),
    name: page.name,
    fbPageId: page.fbPageId,
    pageUrl: page.pageUrl,
    category: page.category || 'National',
    tokenHint: includeAdminFields ? page.tokenHint : undefined,
    hasAccessToken: includeAdminFields ? true : undefined,
    defaultStatus: page.defaultStatus || 'publish',
    linkedFacebookPageId: linkedId,
    linkedFacebookPageName: linkedId ? fbPageMap.get(linkedId) || null : null,
    watermarkLogoDataUrl: page.watermarkLogoDataUrl || null,
    hasWatermarkLogo: Boolean(page.watermarkLogoDataUrl),
    watermarkPosition: page.watermarkPosition || 'top-right',
    watermarkScalePct: typeof page.watermarkScalePct === 'number' ? page.watermarkScalePct : 14,
    watermarkOpacity: typeof page.watermarkOpacity === 'number' ? page.watermarkOpacity : 92,
    active: Boolean(page.active),
    lastCheckedAt: page.lastCheckedAt ? new Date(page.lastCheckedAt).toISOString() : null,
    lastStatus: page.lastStatus || 'untested',
    lastError: page.lastError || null,
    followerCount: typeof page.followerCount === 'number' ? page.followerCount : null,
    createdAt: new Date(page.createdAt).toISOString(),
    updatedAt: new Date(page.updatedAt).toISOString(),
  };
}

export async function listFacebookPublisherPages(req: AuthRequest, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    const activeOnly = req.query.activeOnly === 'true';
    const query = activeOnly ? { active: true } : {};

    const [pages, fbPages] = await Promise.all([
      FacebookPublisherPageModel.find(query).sort({ createdAt: -1 }),
      FacebookPageModel.find().select('_id name'),
    ]);
    const fbPageMap = new Map<string, string>(fbPages.map((p) => [p._id.toString(), p.name]));
    const includeAdminFields =
      req.user.role === UserRole.SUPER_ADMIN || req.user.role === UserRole.MANAGER;

    res.json({
      success: true,
      data: pages.map((page) => serializePage(page, fbPageMap, includeAdminFields)),
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}

export async function createFacebookPublisherPages(
  req: AuthRequest,
  res: Response,
): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    const body = req.body || {};
    let candidatePages: Array<{
      name: string;
      fbPageId: string;
      pageUrl?: string;
      accessToken: string;
      category: string;
      defaultStatus: 'publish' | 'draft';
      linkedFacebookPageId?: string | null;
      active: boolean;
    }> = [];

    if (typeof body.bulkText === 'string') {
      const parsedBulk = parseBulkFacebookPagesText(body.bulkText, body.defaultCategory || 'National');
      if (parsedBulk.errors.length > 0 && parsedBulk.pages.length === 0) {
        res.status(400).json({
          success: false,
          message: parsedBulk.errors[0].error,
          errors: parsedBulk.errors,
        });
        return;
      }
      candidatePages = parsedBulk.pages.map((p) => ({
        ...p,
        linkedFacebookPageId: null,
        active: true,
      }));
    } else {
      const parsed = CreateFacebookPublisherPageSchema.safeParse(body);
      if (!parsed.success) {
        res.status(400).json({
          success: false,
          message: parsed.error.errors[0]?.message || 'Invalid Facebook Page details',
        });
        return;
      }
      candidatePages = [parsed.data];
    }

    if (candidatePages.length === 0) {
      res.status(400).json({ success: false, message: 'Provide at least one Facebook Page.' });
      return;
    }

    const fbPages = await FacebookPageModel.find().select('_id name');
    const fbPageMap = new Map<string, string>(fbPages.map((p) => [p._id.toString(), p.name]));

    const created: IFacebookPublisherPage[] = [];
    const skipped: Array<{ fbPageId: string; reason: string }> = [];
    const createdDocs: Array<{ doc: IFacebookPublisherPageDocument; accessToken: string }> = [];

    for (const item of candidatePages) {
      let fbPageId: string;
      let pageUrl: string;
      try {
        fbPageId = normalizeFacebookPageId(item.fbPageId);
        pageUrl = normalizeFacebookPageUrl(item.pageUrl || '', fbPageId);
      } catch (err: any) {
        skipped.push({ fbPageId: item.fbPageId, reason: err?.message || 'Invalid Page ID or URL' });
        continue;
      }

      const duplicate = await FacebookPublisherPageModel.findOne({ fbPageId }).select('_id');
      if (duplicate) {
        skipped.push({ fbPageId, reason: 'This Facebook Page is already connected' });
        continue;
      }

      const linkedId =
        item.linkedFacebookPageId && mongoose.Types.ObjectId.isValid(item.linkedFacebookPageId)
          ? new mongoose.Types.ObjectId(item.linkedFacebookPageId)
          : null;

      let normalizedLogo: string | null = null;
      const itemLogo = (item as any).watermarkLogoDataUrl;
      if (typeof itemLogo === 'string' && itemLogo.trim()) {
        try {
          normalizedLogo = parseWatermarkLogoDataUrl(itemLogo).normalizedDataUrl;
        } catch (err: any) {
          res.status(400).json({ success: false, message: err?.message || 'Invalid watermark logo image' });
          return;
        }
      }

      const cleanToken = item.accessToken.trim();
      const doc = (await FacebookPublisherPageModel.create({
        name: item.name.trim(),
        fbPageId,
        pageUrl,
        category: item.category || 'National',
        encryptedAccessToken: encryptFacebookToken(cleanToken),
        tokenHint: maskFacebookTokenHint(cleanToken),
        defaultStatus: item.defaultStatus || 'publish',
        linkedFacebookPageId: linkedId,
        watermarkLogoDataUrl: normalizedLogo,
        watermarkPosition: (item as any).watermarkPosition || 'top-right',
        watermarkScalePct: (item as any).watermarkScalePct ?? 14,
        watermarkOpacity: (item as any).watermarkOpacity ?? 92,
        active: item.active ?? true,
        lastStatus: 'untested',
        createdBy: req.user._id,
      })) as IFacebookPublisherPageDocument;

      createdDocs.push({ doc, accessToken: cleanToken });

      await logActivity({
        userId: req.user._id,
        userName: req.user.name,
        userRole: req.user.role,
        action: ActivityAction.CREATE_FACEBOOK_PUBLISHER_PAGE,
        recordId: doc._id.toString(),
        recordType: 'FacebookPublisherPage',
        metadata: { name: doc.name, fbPageId: doc.fbPageId },
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });
    }

    if (createdDocs.length > 0) {
      await runWithConcurrency(createdDocs, 3, async ({ doc, accessToken }) => {
        const check = await testFacebookPageConnection({ fbPageId: doc.fbPageId, accessToken });
        doc.lastCheckedAt = new Date();
        if (check.connected) {
          doc.lastStatus = 'connected';
          doc.lastError = null;
          if (typeof check.followerCount === 'number') doc.followerCount = check.followerCount;
        } else {
          doc.lastStatus = 'error';
          doc.lastError = check.error || 'Token check failed';
        }
        await doc.save().catch(() => null);
        created.push(serializePage(doc, fbPageMap, true));
      });
    }

    if (created.length === 0 && skipped.length > 0) {
      res.status(400).json({
        success: false,
        message: skipped[0].reason,
        data: { created, skipped },
      });
      return;
    }

    res.status(201).json({
      success: true,
      message:
        created.length === 1
          ? `Connected Facebook page "${created[0].name}".`
          : `Connected ${created.length} Facebook pages${skipped.length > 0 ? ` (${skipped.length} skipped)` : ''}.`,
      data: { created, skipped },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}

export async function updateFacebookPublisherPage(
  req: AuthRequest,
  res: Response,
): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const parsed = UpdateFacebookPublisherPageSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.errors[0]?.message || 'Validation failed',
      });
      return;
    }

    const page = await FacebookPublisherPageModel.findById(id).select('+encryptedAccessToken');
    if (!page) {
      res.status(404).json({ success: false, message: 'Facebook page configuration not found' });
      return;
    }

    const updates = parsed.data;
    if (updates.name !== undefined) page.name = updates.name.trim();
    if (updates.fbPageId !== undefined) {
      const normalizedId = normalizeFacebookPageId(updates.fbPageId);
      const conflict = await FacebookPublisherPageModel.findOne({
        fbPageId: normalizedId,
        _id: { $ne: page._id },
      });
      if (conflict) {
        res.status(400).json({ success: false, message: 'Another connected page uses this Page ID' });
        return;
      }
      page.fbPageId = normalizedId;
    }
    if (updates.pageUrl !== undefined) {
      page.pageUrl = normalizeFacebookPageUrl(updates.pageUrl, page.fbPageId);
    }
    if (updates.category !== undefined) page.category = updates.category.trim();
    if (updates.accessToken !== undefined) {
      const cleanToken = updates.accessToken.trim();
      page.encryptedAccessToken = encryptFacebookToken(cleanToken);
      page.tokenHint = maskFacebookTokenHint(cleanToken);
    }
    if (updates.defaultStatus !== undefined) page.defaultStatus = updates.defaultStatus;
    if (updates.active !== undefined) page.active = updates.active;
    if (updates.linkedFacebookPageId !== undefined) {
      page.linkedFacebookPageId =
        updates.linkedFacebookPageId && mongoose.Types.ObjectId.isValid(updates.linkedFacebookPageId)
          ? new mongoose.Types.ObjectId(updates.linkedFacebookPageId)
          : null;
    }
    if (updates.watermarkLogoDataUrl !== undefined) {
      if (updates.watermarkLogoDataUrl && updates.watermarkLogoDataUrl.trim()) {
        try {
          page.watermarkLogoDataUrl = parseWatermarkLogoDataUrl(
            updates.watermarkLogoDataUrl,
          ).normalizedDataUrl;
        } catch (err: any) {
          res.status(400).json({ success: false, message: err?.message || 'Invalid watermark logo image' });
          return;
        }
      } else {
        page.watermarkLogoDataUrl = null;
      }
    }
    if (updates.watermarkPosition !== undefined) {
      page.watermarkPosition = updates.watermarkPosition;
    }
    if (updates.watermarkScalePct !== undefined) {
      page.watermarkScalePct = updates.watermarkScalePct;
    }
    if (updates.watermarkOpacity !== undefined) {
      page.watermarkOpacity = updates.watermarkOpacity;
    }

    await page.save();

    await logActivity({
      userId: req.user._id,
      userName: req.user.name,
      userRole: req.user.role,
      action: ActivityAction.UPDATE_FACEBOOK_PUBLISHER_PAGE,
      recordId: page._id.toString(),
      recordType: 'FacebookPublisherPage',
      metadata: { name: page.name, fbPageId: page.fbPageId },
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });

    const fbPages = await FacebookPageModel.find().select('_id name');
    const fbPageMap = new Map<string, string>(fbPages.map((p) => [p._id.toString(), p.name]));

    res.json({
      success: true,
      message: 'Facebook page updated successfully',
      data: serializePage(page, fbPageMap, true),
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}

export async function testFacebookPublisherPageConnection(
  req: AuthRequest,
  res: Response,
): Promise<void> {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const page = await FacebookPublisherPageModel.findById(id).select('+encryptedAccessToken');
    if (!page) {
      res.status(404).json({ success: false, message: 'Facebook page configuration not found' });
      return;
    }

    const accessToken = decryptFacebookToken(page.encryptedAccessToken);
    const result = await testFacebookPageConnection({
      fbPageId: page.fbPageId,
      accessToken,
    });

    page.lastCheckedAt = new Date();
    page.lastStatus = result.connected ? 'connected' : 'error';
    page.lastError = result.connected ? null : result.error || 'Connection test failed';
    if (result.connected && typeof result.followerCount === 'number') {
      page.followerCount = result.followerCount;
    }
    await page.save();

    res.json({
      success: result.connected,
      message: result.connected
        ? `Connected to ${result.pageName || page.name}${typeof result.followerCount === 'number' ? ` (${result.followerCount.toLocaleString()} followers)` : ''}`
        : result.error || 'Connection failed',
      data: {
        connected: result.connected,
        pageName: result.pageName,
        followerCount: result.followerCount ?? null,
        lastStatus: page.lastStatus,
        lastCheckedAt: page.lastCheckedAt.toISOString(),
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}

export async function testAllFacebookPublisherPages(
  req: AuthRequest,
  res: Response,
): Promise<void> {
  try {
    const [pages, fbPages] = await Promise.all([
      FacebookPublisherPageModel.find().select('+encryptedAccessToken').sort({ createdAt: -1 }),
      FacebookPageModel.find().select('_id name'),
    ]);
    const fbPageMap = new Map<string, string>(fbPages.map((p) => [p._id.toString(), p.name]));

    let connectedCount = 0;
    let failedCount = 0;

    await runWithConcurrency(pages, 3, async (page) => {
      try {
        const accessToken = decryptFacebookToken(page.encryptedAccessToken);
        const result = await testFacebookPageConnection({
          fbPageId: page.fbPageId,
          accessToken,
        });
        page.lastCheckedAt = new Date();
        page.lastStatus = result.connected ? 'connected' : 'error';
        page.lastError = result.connected ? null : result.error || 'Connection test failed';
        if (result.connected && typeof result.followerCount === 'number') {
          page.followerCount = result.followerCount;
        }
        await page.save();
        if (result.connected) connectedCount += 1;
        else failedCount += 1;
      } catch (err: any) {
        page.lastCheckedAt = new Date();
        page.lastStatus = 'error';
        page.lastError = err?.message || 'Connection test failed';
        await page.save().catch(() => null);
        failedCount += 1;
      }
    });

    res.json({
      success: failedCount === 0 && pages.length > 0,
      message:
        pages.length === 0
          ? 'No connected Facebook pages to test.'
          : `Verified ${connectedCount} of ${pages.length} Facebook page(s)${failedCount > 0 ? ` (${failedCount} need attention)` : ''}.`,
      data: {
        connectedCount,
        failedCount,
        pages: pages.map((page) => serializePage(page, fbPageMap, true)),
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}

export async function deleteFacebookPublisherPage(
  req: AuthRequest,
  res: Response,
): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const deleted = await FacebookPublisherPageModel.findByIdAndDelete(id);
    if (!deleted) {
      res.status(404).json({ success: false, message: 'Facebook page not found' });
      return;
    }

    await logActivity({
      userId: req.user._id,
      userName: req.user.name,
      userRole: req.user.role,
      action: ActivityAction.DELETE_FACEBOOK_PUBLISHER_PAGE,
      recordId: id,
      recordType: 'FacebookPublisherPage',
      metadata: { name: deleted.name, fbPageId: deleted.fbPageId },
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });

    res.json({ success: true, message: `Removed "${deleted.name}"` });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}

export async function publishFacebookVideo(req: AuthRequest, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    const {
      title,
      description,
      category,
      videoUrl,
      pageVideoUrls,
      applyPageWatermarks,
      thumbnailUrl,
      status,
      pageConfigIds,
      autoSubmit,
      creditWorkerId,
      idempotencyKey,
    } = req.body;

    const uniquePageIds = Array.from(new Set<string>(pageConfigIds)).filter((id) =>
      mongoose.Types.ObjectId.isValid(id),
    );
    if (uniquePageIds.length === 0) {
      res.status(400).json({ success: false, message: 'Select at least one valid Facebook page.' });
      return;
    }

    const sanitizedPageVideoUrls: Record<string, string> = {};
    if (pageVideoUrls && typeof pageVideoUrls === 'object') {
      for (const [k, raw] of Object.entries(pageVideoUrls)) {
        if (typeof raw === 'string' && raw.trim()) {
          try {
            sanitizedPageVideoUrls[k] = assertSafeExternalVideoUrl(raw.trim());
          } catch (err: any) {
            res.status(400).json({ success: false, message: err?.message || 'Invalid page video URL' });
            return;
          }
        }
      }
    }

    const hasMasterUrl = Boolean(videoUrl && String(videoUrl).trim());
    const allHaveOverrides = uniquePageIds.every((id) => Boolean(sanitizedPageVideoUrls[id]));
    if (!hasMasterUrl && !allHaveOverrides) {
      res.status(400).json({
        success: false,
        message: 'Provide a master video URL or a custom video URL for every selected Facebook page.',
      });
      return;
    }

    const cleanIdem =
      typeof idempotencyKey === 'string' && idempotencyKey.trim() ? idempotencyKey.trim() : null;
    const lockKey = cleanIdem
      ? `idem:${req.user._id.toString()}:${cleanIdem}`
      : `fp:${req.user._id.toString()}::${normalizeFacebookPostTitle(title)}::${[...uniquePageIds].sort().join(',')}`;

    const existingLock = activeVideoBroadcastLocks.get(lockKey);
    if (existingLock) {
      const shared = await existingLock;
      res.status(200).json({
        success: shared.publishedCount > 0,
        message: `Published to ${shared.publishedCount}/${shared.totalPages} Facebook page(s) (duplicate prevented).`,
        data: shared,
      });
      return;
    }

    if (cleanIdem) {
      const existingByKey = await FacebookVideoBroadcastModel.findOne({
        authorId: req.user._id,
        idempotencyKey: cleanIdem,
      });
      if (existingByKey) {
        res.status(200).json({
          success: existingByKey.publishedCount > 0,
          message: 'Already published this video (duplicate request prevented).',
          data: existingByKey,
        });
        return;
      }
    }

    const pages = (await FacebookPublisherPageModel.find({
      _id: { $in: uniquePageIds },
      active: true,
    }).select('+encryptedAccessToken')) as IFacebookPublisherPageDocument[];

    if (pages.length === 0) {
      res.status(400).json({
        success: false,
        message: 'No active Facebook pages matched your selection.',
      });
      return;
    }

    let creditUser = {
      _id: req.user._id,
      name: req.user.name,
      role: req.user.role,
      departmentId: req.user.departmentId,
    };

    if (
      req.user.role !== UserRole.WORKER &&
      creditWorkerId &&
      mongoose.Types.ObjectId.isValid(creditWorkerId)
    ) {
      const targetWorker = await UserModel.findById(creditWorkerId);
      if (targetWorker && targetWorker.active) {
        creditUser = {
          _id: targetWorker._id,
          name: targetWorker.name,
          role: targetWorker.role,
          departmentId: targetWorker.departmentId,
        };
      }
    }

    const broadcastPromise = (async () => {
      const results = await publishFacebookVideoBroadcast({
        pages,
        title,
        description: description || '',
        category,
        videoUrl: hasMasterUrl ? String(videoUrl).trim() : undefined,
        pageVideoUrls: sanitizedPageVideoUrls,
        applyPageWatermarks: applyPageWatermarks !== false,
        thumbnailUrl: thumbnailUrl ? String(thumbnailUrl).trim() : undefined,
        status: status || 'publish',
        autoSubmit: autoSubmit ?? true,
        creditUser,
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });

      const publishedCount = results.filter((r) => r.publishSuccess).length;
      const submittedCount = results.filter((r) => r.submitSuccess).length;
      const failedCount = results.filter((r) => !r.publishSuccess).length;

      const broadcast = await FacebookVideoBroadcastModel.create({
        title: title.trim(),
        description: description || '',
        category,
        videoSourceType: Object.keys(sanitizedPageVideoUrls).length > 0 && !hasMasterUrl ? 'per-page' : 'url',
        videoUrl: hasMasterUrl ? String(videoUrl).trim() : null,
        thumbnailUrl: thumbnailUrl?.trim() || null,
        applyPageWatermarks: applyPageWatermarks !== false,
        status: status || 'publish',
        autoSubmit: autoSubmit ?? true,
        authorId: req.user!._id,
        authorName: req.user!.name,
        creditWorkerId: creditUser._id,
        creditWorkerName: creditUser.name,
        totalPages: results.length,
        publishedCount,
        submittedCount,
        failedCount,
        idempotencyKey: cleanIdem,
        results,
      });

      await logActivity({
        userId: req.user!._id,
        userName: req.user!.name,
        userRole: req.user!.role,
        action: ActivityAction.PUBLISH_FACEBOOK_VIDEO,
        recordId: broadcast._id.toString(),
        recordType: 'FacebookVideoBroadcast',
        metadata: {
          title,
          totalPages: results.length,
          publishedCount,
          submittedCount,
          failedCount,
        },
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });

      return broadcast;
    })().finally(() => {
      activeVideoBroadcastLocks.delete(lockKey);
    });

    activeVideoBroadcastLocks.set(lockKey, broadcastPromise);
    const broadcast = await broadcastPromise;

    res.status(201).json({
      success: broadcast.publishedCount > 0,
      message:
        broadcast.publishedCount > 0
          ? `Published video to ${broadcast.publishedCount}/${broadcast.totalPages} Facebook page(s)${autoSubmit ? ` and auto-submitted ${broadcast.submittedCount} video link(s)` : ''}.`
          : 'Failed to publish video to selected Facebook pages. Check individual page errors below.',
      data: broadcast,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}

export async function getFacebookVideoHistory(req: AuthRequest, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    const limitNum = Math.min(100, Math.max(1, parseInt(String(req.query.limit || '50'), 10) || 50));
    const query =
      req.user.role === UserRole.WORKER
        ? { $or: [{ authorId: req.user._id }, { creditWorkerId: req.user._id }] }
        : {};

    const [items, statsAgg] = await Promise.all([
      FacebookVideoBroadcastModel.find(query)
        .sort({ createdAt: -1 })
        .limit(limitNum),
      FacebookVideoBroadcastModel.aggregate([
        { $match: query },
        {
          $group: {
            _id: null,
            totalBroadcasts: { $sum: 1 },
            totalSubmittedVideos: { $sum: { $ifNull: ['$submittedCount', 0] } },
            totalPublishedVideos: { $sum: { $ifNull: ['$publishedCount', 0] } },
          },
        },
      ]),
    ]);

    const agg = statsAgg[0];
    res.json({
      success: true,
      data: items,
      stats: {
        totalBroadcasts: Number(agg?.totalBroadcasts || items.length),
        totalSubmittedVideos: Number(
          agg?.totalSubmittedVideos ??
            items.reduce((sum, item) => sum + (item.submittedCount || 0), 0),
        ),
        totalPublishedVideos: Number(
          agg?.totalPublishedVideos ??
            items.reduce((sum, item) => sum + (item.publishedCount || 0), 0),
        ),
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}

export async function updateFacebookVideoBroadcast(
  req: AuthRequest,
  res: Response,
): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      res.status(400).json({ success: false, message: 'Invalid broadcast ID' });
      return;
    }

    const broadcast = await FacebookVideoBroadcastModel.findById(id);
    if (!broadcast) {
      res.status(404).json({ success: false, message: 'Video broadcast not found' });
      return;
    }

    if (
      !canUserEditFacebookVideoBroadcast(
        { id: req.user._id.toString(), role: req.user.role },
        {
          authorId: broadcast.authorId?.toString(),
          creditWorkerId: broadcast.creditWorkerId?.toString() || null,
        },
      )
    ) {
      res.status(403).json({
        success: false,
        message: 'Forbidden: You can only edit videos you published.',
      });
      return;
    }

    const { title, description, category } = req.body;
    const outcome = await updateFacebookVideoBroadcastResults({
      results: broadcast.results,
      title,
      description: description || '',
      category,
    });

    if (outcome.updatedCount > 0) {
      broadcast.title = title.trim();
      broadcast.description = description || '';
      broadcast.category = category;
      broadcast.results = outcome.results;
      broadcast.lastEditedByName = req.user.name;
      broadcast.editCount = (broadcast.editCount || 0) + 1;
      await broadcast.save();
    } else {
      broadcast.results = outcome.results;
    }

    res.status(outcome.updatedCount > 0 ? 200 : 400).json({
      success: outcome.updatedCount > 0,
      message:
        outcome.updatedCount > 0
          ? `Updated video title & caption on ${outcome.updatedCount} Facebook page(s)${outcome.failedCount > 0 ? ` (${outcome.failedCount} failed)` : ''}.`
          : 'Could not update video metadata on Facebook.',
      data: broadcast,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}

export async function deleteFacebookVideoBroadcast(
  req: AuthRequest,
  res: Response,
): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      res.status(400).json({ success: false, message: 'Invalid broadcast ID' });
      return;
    }

    const broadcast = await FacebookVideoBroadcastModel.findById(id);
    if (!broadcast) {
      res.status(404).json({ success: false, message: 'Video broadcast not found' });
      return;
    }

    if (
      !canUserEditFacebookVideoBroadcast(
        { id: req.user._id.toString(), role: req.user.role },
        {
          authorId: broadcast.authorId?.toString(),
          creditWorkerId: broadcast.creditWorkerId?.toString() || null,
        },
      )
    ) {
      res.status(403).json({
        success: false,
        message: 'Forbidden: You can only delete videos you published.',
      });
      return;
    }

    const outcome = await deleteFacebookVideoBroadcastResults({ results: broadcast.results });
    const summary = summarizeFacebookVideoDeleteOutcome({
      deletedCount: outcome.deletedCount,
      alreadyMissingCount: outcome.alreadyMissingCount,
      failedCount: outcome.failedCount,
    });

    if (summary.removedBroadcast) {
      await FacebookVideoBroadcastModel.findByIdAndDelete(broadcast._id);
    } else {
      broadcast.results = outcome.remainingResults;
      broadcast.totalPages = outcome.remainingResults.length;
      broadcast.publishedCount = outcome.remainingResults.filter((r) => r.publishSuccess).length;
      broadcast.submittedCount = outcome.remainingResults.filter((r) => r.submitSuccess).length;
      broadcast.failedCount = outcome.remainingResults.filter((r) => !r.publishSuccess).length;
      await broadcast.save();
    }

    await logActivity({
      userId: req.user._id,
      userName: req.user.name,
      userRole: req.user.role,
      action: ActivityAction.DELETE_FACEBOOK_VIDEO,
      recordId: id,
      recordType: 'FacebookVideoBroadcast',
      metadata: {
        title: broadcast.title,
        deletedCount: outcome.deletedCount,
        alreadyMissingCount: outcome.alreadyMissingCount,
        failedCount: outcome.failedCount,
        removedBroadcast: summary.removedBroadcast,
      },
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });

    res.status(summary.removedBroadcast || outcome.deletedCount + outcome.alreadyMissingCount > 0 ? 200 : 400).json({
      success: summary.removedBroadcast || outcome.deletedCount + outcome.alreadyMissingCount > 0,
      message: summary.message,
      data: {
        deletedId: id,
        removedBroadcast: summary.removedBroadcast,
        deletedCount: summary.deletedCount,
        alreadyMissingCount: summary.alreadyMissingCount,
        failedCount: summary.failedCount,
        broadcast: summary.removedBroadcast ? null : broadcast,
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}

export async function syncFacebookPublisherPageTokens(
  req: AuthRequest,
  res: Response,
): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    const body = req.body || {};
    let items: Array<{ pageId?: string; fbPageId?: string; name?: string; accessToken: string }> = [];

    if (typeof body.bulkText === 'string' && body.bulkText.trim()) {
      const parsedBulk = parseBulkFacebookPagesText(body.bulkText);
      if (parsedBulk.errors.length > 0 && parsedBulk.pages.length === 0) {
        res.status(400).json({
          success: false,
          message: parsedBulk.errors[0].error,
          errors: parsedBulk.errors,
        });
        return;
      }
      items = parsedBulk.pages.map((p) => ({
        fbPageId: p.fbPageId,
        name: p.name,
        accessToken: p.accessToken,
      }));
    } else if (Array.isArray(body.items)) {
      items = body.items
        .filter((item: any) => item && typeof item.accessToken === 'string' && item.accessToken.trim().length > 0)
        .map((item: any) => ({
          pageId: item.pageId ? String(item.pageId).trim() : undefined,
          fbPageId: item.fbPageId ? String(item.fbPageId).trim() : undefined,
          accessToken: String(item.accessToken).trim(),
        }));
    }

    if (items.length === 0) {
      res.status(400).json({
        success: false,
        message: 'Paste at least one Page Access Token to sync.',
      });
      return;
    }

    const outcome = await syncFacebookPageTokensService(items);

    if (outcome.syncedCount > 0) {
      await logActivity({
        userId: req.user._id,
        userName: req.user.name,
        userRole: req.user.role,
        action: ActivityAction.UPDATE_FACEBOOK_PUBLISHER_PAGE,
        recordId: 'batch-token-sync',
        recordType: 'FacebookPublisherPage',
        metadata: {
          syncedCount: outcome.syncedCount,
          failedCount: outcome.failedCount,
        },
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });
    }

    res.status(outcome.syncedCount > 0 ? 200 : 400).json({
      success: outcome.syncedCount > 0,
      message: outcome.message,
      data: {
        syncedCount: outcome.syncedCount,
        failedCount: outcome.failedCount,
        results: outcome.results,
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}

export async function exchangePermanentFacebookPublisherTokens(
  req: AuthRequest,
  res: Response,
): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    const parsed = ExchangePermanentFacebookTokensSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message:
          parsed.error.errors[0]?.message ||
          'App ID, App Secret, and User Access Token are required.',
      });
      return;
    }

    const outcome = await exchangeAndSyncPermanentFacebookTokensService(parsed.data);

    if (outcome.success && (outcome.data?.syncedCount || 0) > 0) {
      await logActivity({
        userId: req.user._id,
        userName: req.user.name,
        userRole: req.user.role,
        action: ActivityAction.UPDATE_FACEBOOK_PUBLISHER_PAGE,
        recordId: 'permanent-token-exchange',
        recordType: 'FacebookPublisherPage',
        metadata: {
          syncedCount: outcome.data?.syncedCount || 0,
          failedCount: outcome.data?.failedCount || 0,
        },
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });
    }

    res.status(outcome.statusCode).json({
      success: outcome.success,
      message: outcome.message,
      data: outcome.data,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}

export async function startMetaResumableVideoUpload(
  req: AuthRequest,
  res: Response,
): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    const pageConfigIds = Array.isArray(req.body?.pageConfigIds)
      ? req.body.pageConfigIds.map((v: any) => String(v))
      : [];
    const files = Array.isArray(req.body?.files) ? req.body.files : [];

    const outcome = await startMetaResumableSessionsService({ pageConfigIds, files });
    res.status(outcome.statusCode).json({
      success: outcome.success,
      message: outcome.message,
      data: outcome.data,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}

export async function transferMetaResumableVideoChunk(
  req: AuthRequest,
  res: Response,
): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    const offsetHeader = String(req.headers['x-meta-offset'] || '').trim();
    const targetsHeader = String(req.headers['x-meta-targets'] || '').trim();
    const offset = Number(offsetHeader);

    let targets: any[] = [];
    try {
      targets = JSON.parse(decodeURIComponent(targetsHeader));
    } catch {
      res.status(400).json({ success: false, message: 'Invalid x-meta-targets header.' });
      return;
    }

    const chunkBytes = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    const outcome = await transferMetaResumableChunkService({
      targets,
      offset,
      chunkBytes,
    });

    res.status(outcome.statusCode).json({
      success: outcome.success,
      message: outcome.message,
      data: outcome.data,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}

export async function finishMetaResumableVideoUpload(
  req: AuthRequest,
  res: Response,
): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    const {
      title,
      description = '',
      category = 'National',
      status = 'publish',
      pageConfigIds = [],
      autoSubmit = true,
      creditWorkerId,
      idempotencyKey,
      sourceMode = 'upload',
      pageVideoUrls = {},
      metaReadyTargets = [],
      metaFailedTargets = [],
    } = req.body || {};

    if (!title || String(title).trim().length < 3) {
      res.status(400).json({ success: false, message: 'Video title must be at least 3 characters.' });
      return;
    }

    const cleanIdem =
      typeof idempotencyKey === 'string' && idempotencyKey.trim().length >= 8
        ? idempotencyKey.trim()
        : undefined;

    if (cleanIdem) {
      const existing = await FacebookVideoBroadcastModel.findOne({ idempotencyKey: cleanIdem });
      if (existing) {
        res.json({
          success: existing.publishedCount > 0,
          message: `Broadcast already processed (${existing.publishedCount} of ${existing.totalPages} published).`,
          data: existing,
        });
        return;
      }
    }

    let creditUser = {
      _id: req.user._id,
      name: req.user.name,
      role: req.user.role,
      departmentId: req.user.departmentId || null,
    };
    if (
      creditWorkerId &&
      mongoose.Types.ObjectId.isValid(String(creditWorkerId)) &&
      (req.user.role === UserRole.SUPER_ADMIN || req.user.role === UserRole.MANAGER)
    ) {
      const worker = await UserModel.findById(String(creditWorkerId)).select('_id name role departmentId');
      if (worker) {
        creditUser = {
          _id: worker._id,
          name: worker.name,
          role: worker.role,
          departmentId: worker.departmentId || null,
        };
      }
    }

    const results = await finalizeMetaResumableBroadcastService({
      pageConfigIds: Array.isArray(pageConfigIds) ? pageConfigIds.map(String) : [],
      pageVideoUrls:
        pageVideoUrls && typeof pageVideoUrls === 'object' ? pageVideoUrls : {},
      readyTargets: Array.isArray(metaReadyTargets) ? metaReadyTargets : [],
      failedTargets: Array.isArray(metaFailedTargets) ? metaFailedTargets : [],
      title: String(title).trim(),
      description: String(description || ''),
      category: String(category || 'National'),
      status: status === 'draft' ? 'draft' : 'publish',
      autoSubmit: autoSubmit !== false,
      sourceMode: sourceMode === 'per-page' ? 'per-page' : 'upload',
      creditUser,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });

    const publishedCount = results.filter((r) => r.publishSuccess).length;
    const submittedCount = results.filter((r) => r.submitSuccess).length;
    const failedCount = results.filter((r) => !r.publishSuccess).length;

    const broadcast = await FacebookVideoBroadcastModel.create({
      title: String(title).trim(),
      description: String(description || ''),
      category: String(category || 'National'),
      videoSourceType: sourceMode === 'per-page' ? 'per-page' : 'upload',
      videoUrl: null,
      thumbnailUrl: null,
      applyPageWatermarks: false,
      status: status === 'draft' ? 'draft' : 'publish',
      autoSubmit: autoSubmit !== false,
      authorId: req.user._id,
      authorName: req.user.name,
      creditWorkerId: creditUser._id,
      creditWorkerName: creditUser.name,
      totalPages: results.length,
      publishedCount,
      submittedCount,
      failedCount,
      idempotencyKey: cleanIdem,
      results,
    });

    await logActivity({
      userId: req.user._id,
      userName: req.user.name,
      userRole: req.user.role,
      action: ActivityAction.PUBLISH_FACEBOOK_VIDEO,
      recordId: broadcast._id.toString(),
      recordType: 'FacebookVideoBroadcast',
      metadata: {
        title: String(title).trim(),
        totalPages: results.length,
        publishedCount,
        submittedCount,
        failedCount,
        sourceMode,
      },
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });

    if (publishedCount > 0) {
      await notifySuperAdminsAndManagers({
        title: submittedCount > 0 ? 'Facebook Video Auto-Post Completed' : 'New Facebook Video Uploaded',
        message:
          submittedCount > 0
            ? `${creditUser.name} uploaded "${String(title).trim()}" to ${publishedCount} page(s) and auto-submitted ${submittedCount} video link(s).`
            : `${creditUser.name} uploaded "${String(title).trim()}" to ${publishedCount} Facebook page(s).`,
        type: NotificationType.VIDEO_SUBMITTED,
        link: '/submissions/videos',
        departmentId: creditUser.departmentId,
      });
    }

    res.status(publishedCount > 0 ? 200 : 400).json({
      success: publishedCount > 0,
      message:
        publishedCount > 0
          ? `Published to ${publishedCount} of ${results.length} Facebook page(s)${submittedCount > 0 ? ` · ${submittedCount} auto-submitted` : ''}.`
          : results.find((r) => !r.publishSuccess)?.publishError || 'Failed to publish video to Facebook.',
      data: broadcast,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}
