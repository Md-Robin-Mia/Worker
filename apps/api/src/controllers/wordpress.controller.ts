import { Response } from 'express';
import mongoose from 'mongoose';
import {
  ActivityAction,
  CreateWordPressSiteSchema,
  UpdateWordPressSiteSchema,
  UserRole,
  deduplicateWordPressSitesByUrl,
  getCanonicalWordPressSiteKey,
  maskSecretHint,
  mergeUniqueWordPressCategories,
  normalizeWordPressPostTitle,
  normalizeWordPressSiteUrl,
  parseBulkWordPressSitesText,
  type IWordPressSite,
} from '@newswork/shared';
import { AuthRequest } from '../middleware/auth';
import { WordPressSiteModel, type IWordPressSiteDocument } from '../models/WordPressSite';
import { WordPressBroadcastModel } from '../models/WordPressBroadcast';
import { NewspaperModel } from '../models/Newspaper';
import { UserModel } from '../models/User';
import { logActivity } from '../services/activity.service';
import {
  decryptWordPressSecret,
  encryptWordPressSecret,
  fetchWordPressSiteCategories,
  publishWordPressBroadcast,
  runWithConcurrency,
  testWordPressConnection,
} from '../services/wordpress.service';

const activeBroadcastLocks = new Map<string, Promise<any>>();

function serializeSite(
  site: any,
  newspaperMap: Map<string, string>,
  includeAdminFields: boolean,
): IWordPressSite {
  const linkedId = site.linkedNewspaperId ? String(site.linkedNewspaperId) : null;
  return {
    _id: String(site._id),
    name: site.name,
    siteUrl: site.siteUrl,
    username: includeAdminFields ? site.username : undefined,
    passwordHint: includeAdminFields ? site.passwordHint : undefined,
    hasAppPassword: includeAdminFields ? true : undefined,
    defaultStatus: site.defaultStatus || 'publish',
    linkedNewspaperId: linkedId,
    linkedNewspaperName: linkedId ? newspaperMap.get(linkedId) || null : null,
    active: Boolean(site.active),
    categories: Array.isArray(site.categories) ? site.categories : [],
    lastCheckedAt: site.lastCheckedAt ? new Date(site.lastCheckedAt).toISOString() : null,
    lastStatus: site.lastStatus || 'untested',
    lastError: site.lastError || null,
    createdAt: new Date(site.createdAt).toISOString(),
    updatedAt: new Date(site.updatedAt).toISOString(),
  };
}

export async function listWordPressSites(req: AuthRequest, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    const activeOnly = req.query.activeOnly === 'true';
    const query = activeOnly ? { active: true } : {};

    const [sites, newspapers] = await Promise.all([
      WordPressSiteModel.find(query).sort({ createdAt: -1 }),
      NewspaperModel.find().select('_id name'),
    ]);

    const newspaperMap = new Map<string, string>(
      newspapers.map((n) => [n._id.toString(), n.name]),
    );
    const includeAdminFields =
      req.user.role === UserRole.SUPER_ADMIN || req.user.role === UserRole.MANAGER;

    res.json({
      success: true,
      data: sites.map((site) => serializeSite(site, newspaperMap, includeAdminFields)),
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}

export async function createWordPressSites(req: AuthRequest, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    const body = req.body || {};
    let candidateSites: Array<{
      name: string;
      siteUrl: string;
      username: string;
      appPassword: string;
      defaultStatus: 'publish' | 'draft';
      linkedNewspaperId?: string | null;
      active: boolean;
    }> = [];

    if (typeof body.bulkText === 'string') {
      const parsedBulk = parseBulkWordPressSitesText(body.bulkText);
      if (parsedBulk.errors.length > 0 && parsedBulk.sites.length === 0) {
        res.status(400).json({
          success: false,
          message: parsedBulk.errors[0].error,
          errors: parsedBulk.errors,
        });
        return;
      }
      candidateSites = parsedBulk.sites.map((s) => ({
        ...s,
        linkedNewspaperId: null,
        active: true,
      }));
    } else if (Array.isArray(body.sites)) {
      for (const rawItem of body.sites) {
        const parsed = CreateWordPressSiteSchema.safeParse(rawItem);
        if (!parsed.success) {
          res.status(400).json({
            success: false,
            message: parsed.error.errors[0]?.message || 'Invalid WordPress site entry',
          });
          return;
        }
        candidateSites.push(parsed.data);
      }
    } else {
      const parsed = CreateWordPressSiteSchema.safeParse(body);
      if (!parsed.success) {
        res.status(400).json({
          success: false,
          message: parsed.error.errors[0]?.message || 'Invalid WordPress site details',
        });
        return;
      }
      candidateSites = [parsed.data];
    }

    if (candidateSites.length === 0) {
      res.status(400).json({ success: false, message: 'Provide at least one WordPress site.' });
      return;
    }

    const created: IWordPressSite[] = [];
    const skipped: Array<{ siteUrl: string; reason: string }> = [];
    const newspapers = await NewspaperModel.find().select('_id name websiteUrl');
    const newspaperMap = new Map<string, string>(
      newspapers.map((n) => [n._id.toString(), n.name]),
    );

    const createdEntries: Array<{ doc: any; appPassword: string }> = [];

    for (const item of candidateSites) {
      let normalizedUrl: string;
      let canonicalKey: string;
      try {
        normalizedUrl = normalizeWordPressSiteUrl(item.siteUrl);
        canonicalKey = getCanonicalWordPressSiteKey(normalizedUrl);
      } catch (err: any) {
        skipped.push({ siteUrl: item.siteUrl, reason: err?.message || 'Invalid URL' });
        continue;
      }

      const existingSites = await WordPressSiteModel.find().select('siteUrl');
      const hasDuplicate = existingSites.some((doc) => {
        try {
          return getCanonicalWordPressSiteKey(doc.siteUrl) === canonicalKey;
        } catch {
          return doc.siteUrl.toLowerCase() === normalizedUrl.toLowerCase();
        }
      });
      if (hasDuplicate) {
        skipped.push({ siteUrl: normalizedUrl, reason: 'WordPress site is already added' });
        continue;
      }

      const linkedId =
        item.linkedNewspaperId && mongoose.Types.ObjectId.isValid(item.linkedNewspaperId)
          ? new mongoose.Types.ObjectId(item.linkedNewspaperId)
          : null;

      const trimmedPassword = item.appPassword.trim();
      const doc = await WordPressSiteModel.create({
        name: item.name.trim(),
        siteUrl: normalizedUrl,
        username: item.username.trim(),
        encryptedAppPassword: encryptWordPressSecret(trimmedPassword),
        passwordHint: maskSecretHint(item.appPassword),
        defaultStatus: item.defaultStatus || 'publish',
        linkedNewspaperId: linkedId,
        active: item.active ?? true,
        categories: [],
        lastStatus: 'untested',
        createdBy: req.user._id,
      });

      createdEntries.push({ doc, appPassword: trimmedPassword });

      await logActivity({
        userId: req.user._id,
        userName: req.user.name,
        userRole: req.user.role,
        action: ActivityAction.CREATE_WORDPRESS_SITE,
        recordId: doc._id.toString(),
        recordType: 'WordPressSite',
        metadata: { name: doc.name, siteUrl: doc.siteUrl },
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });
    }

    // Best-effort auto-sync of connection & WordPress categories on newly added sites
    if (createdEntries.length > 0) {
      await runWithConcurrency(createdEntries, 5, async ({ doc, appPassword }) => {
        try {
          const check = await testWordPressConnection({
            siteUrl: doc.siteUrl,
            username: doc.username,
            appPassword,
          });
          if (check.connected) {
            if (check.resolvedSiteUrl && check.resolvedSiteUrl !== doc.siteUrl) {
              const conflict = await WordPressSiteModel.findOne({
                siteUrl: check.resolvedSiteUrl,
                _id: { $ne: doc._id },
              });
              if (!conflict) {
                doc.siteUrl = check.resolvedSiteUrl;
              }
            }
            doc.categories = check.categories;
            doc.lastStatus = 'connected';
            doc.lastError = null;
          } else {
            doc.lastStatus = 'error';
            doc.lastError = check.error || 'Connection test failed';
          }
          doc.lastCheckedAt = new Date();
          await doc.save();
        } catch {
          // Non-fatal: site remains saved even if unreachable during add
        }
        created.push(serializeSite(doc, newspaperMap, true));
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
          ? `Added WordPress site "${created[0].name}".`
          : `Added ${created.length} WordPress sites${skipped.length > 0 ? ` (${skipped.length} skipped)` : ''}.`,
      data: {
        created,
        skipped,
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}

export async function updateWordPressSite(req: AuthRequest, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const parsed = UpdateWordPressSiteSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.errors[0]?.message || 'Validation failed',
      });
      return;
    }

    const site = await WordPressSiteModel.findById(id).select('+encryptedAppPassword');
    if (!site) {
      res.status(404).json({ success: false, message: 'WordPress site not found' });
      return;
    }

    const updates = parsed.data;
    if (updates.name !== undefined) site.name = updates.name.trim();
    if (updates.siteUrl !== undefined) {
      const normalizedUrl = normalizeWordPressSiteUrl(updates.siteUrl);
      const canonicalKey = getCanonicalWordPressSiteKey(normalizedUrl);
      const otherSites = await WordPressSiteModel.find({ _id: { $ne: site._id } }).select('siteUrl');
      const conflict = otherSites.some((other) => {
        try {
          return getCanonicalWordPressSiteKey(other.siteUrl) === canonicalKey;
        } catch {
          return other.siteUrl.toLowerCase() === normalizedUrl.toLowerCase();
        }
      });
      if (conflict) {
        res.status(400).json({ success: false, message: 'Another WordPress site uses this URL' });
        return;
      }
      site.siteUrl = normalizedUrl;
    }
    if (updates.username !== undefined) site.username = updates.username.trim();
    if (updates.appPassword !== undefined) {
      site.encryptedAppPassword = encryptWordPressSecret(updates.appPassword.trim());
      site.passwordHint = maskSecretHint(updates.appPassword);
    }
    if (updates.defaultStatus !== undefined) site.defaultStatus = updates.defaultStatus;
    if (updates.active !== undefined) site.active = updates.active;
    if (updates.linkedNewspaperId !== undefined) {
      site.linkedNewspaperId =
        updates.linkedNewspaperId && mongoose.Types.ObjectId.isValid(updates.linkedNewspaperId)
          ? new mongoose.Types.ObjectId(updates.linkedNewspaperId)
          : null;
    }

    await site.save();

    await logActivity({
      userId: req.user._id,
      userName: req.user.name,
      userRole: req.user.role,
      action: ActivityAction.UPDATE_WORDPRESS_SITE,
      recordId: site._id.toString(),
      recordType: 'WordPressSite',
      metadata: { name: site.name, siteUrl: site.siteUrl },
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });

    const newspapers = await NewspaperModel.find().select('_id name');
    const newspaperMap = new Map<string, string>(
      newspapers.map((n) => [n._id.toString(), n.name]),
    );

    res.json({
      success: true,
      message: 'WordPress site updated successfully',
      data: serializeSite(site, newspaperMap, true),
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}

export async function deleteWordPressSite(req: AuthRequest, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const deleted = await WordPressSiteModel.findByIdAndDelete(id);
    if (!deleted) {
      res.status(404).json({ success: false, message: 'WordPress site not found' });
      return;
    }

    await logActivity({
      userId: req.user._id,
      userName: req.user.name,
      userRole: req.user.role,
      action: ActivityAction.DELETE_WORDPRESS_SITE,
      recordId: id,
      recordType: 'WordPressSite',
      metadata: { name: deleted.name, siteUrl: deleted.siteUrl },
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });

    res.json({ success: true, message: `Removed "${deleted.name}"` });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}

export async function testWordPressSiteConnection(req: AuthRequest, res: Response): Promise<void> {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const site = await WordPressSiteModel.findById(id).select('+encryptedAppPassword');
    if (!site) {
      res.status(404).json({ success: false, message: 'WordPress site not found' });
      return;
    }

    const appPassword = decryptWordPressSecret(site.encryptedAppPassword);
    const result = await testWordPressConnection({
      siteUrl: site.siteUrl,
      username: site.username,
      appPassword,
    });

    if (result.connected) {
      if (result.resolvedSiteUrl && result.resolvedSiteUrl !== site.siteUrl) {
        const conflict = await WordPressSiteModel.findOne({
          siteUrl: result.resolvedSiteUrl,
          _id: { $ne: site._id },
        });
        if (!conflict) {
          site.siteUrl = result.resolvedSiteUrl;
        }
      }
      site.categories = result.categories;
    }

    site.lastCheckedAt = new Date();
    site.lastStatus = result.connected ? 'connected' : 'error';
    site.lastError = result.connected ? null : result.error || 'Connection test failed';
    await site.save();

    res.json({
      success: result.connected,
      message: result.connected
        ? `Connected as ${result.wpUser?.name || site.username} (${result.categoryCount} categories found)`
        : result.error || 'Connection failed',
      data: {
        connected: result.connected,
        wpUser: result.wpUser,
        categoryCount: result.categoryCount,
        categories: site.categories,
        siteUrl: site.siteUrl,
        lastStatus: site.lastStatus,
        lastCheckedAt: site.lastCheckedAt.toISOString(),
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}

export async function syncAllWordPressCategories(req: AuthRequest, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    const [sites, newspapers] = await Promise.all([
      WordPressSiteModel.find().select('+encryptedAppPassword').sort({ createdAt: -1 }),
      NewspaperModel.find().select('_id name'),
    ]);

    const newspaperMap = new Map<string, string>(
      newspapers.map((n) => [n._id.toString(), n.name]),
    );
    const includeAdminFields =
      req.user.role === UserRole.SUPER_ADMIN || req.user.role === UserRole.MANAGER;

    if (sites.length === 0) {
      res.json({
        success: true,
        message: 'No WordPress websites found to sync.',
        data: {
          sites: [],
          categories: [],
          syncedSiteCount: 0,
          failedSiteCount: 0,
        },
      });
      return;
    }

    let syncedSiteCount = 0;
    let failedSiteCount = 0;

    await runWithConcurrency(sites, 5, async (site) => {
      let appPassword: string | undefined;
      try {
        appPassword = decryptWordPressSecret(site.encryptedAppPassword);
      } catch {
        appPassword = undefined;
      }

      const fetched = await fetchWordPressSiteCategories({
        siteUrl: site.siteUrl,
        username: site.username,
        appPassword,
      });

      if (fetched.success) {
        syncedSiteCount += 1;
        if (fetched.resolvedSiteUrl && fetched.resolvedSiteUrl !== site.siteUrl) {
          const conflict = await WordPressSiteModel.findOne({
            siteUrl: fetched.resolvedSiteUrl,
            _id: { $ne: site._id },
          });
          if (!conflict) {
            site.siteUrl = fetched.resolvedSiteUrl;
          }
        }
        site.categories = fetched.categories;
        site.lastCheckedAt = new Date();
        await site.save();
      } else {
        failedSiteCount += 1;
      }
    });

    const serializedSites = sites.map((site) =>
      serializeSite(site, newspaperMap, includeAdminFields),
    );
    const mergedCategories = mergeUniqueWordPressCategories(
      [],
      serializedSites.map((s) => s.categories),
    );

    res.json({
      success: syncedSiteCount > 0,
      message:
        syncedSiteCount > 0
          ? `Synced ${mergedCategories.length} unique categories from ${syncedSiteCount} WordPress site(s)${failedSiteCount > 0 ? ` (${failedSiteCount} unreachable)` : ''}.`
          : 'Could not sync categories from WordPress sites. Check site URLs and REST API access.',
      data: {
        sites: serializedSites,
        categories: mergedCategories,
        syncedSiteCount,
        failedSiteCount,
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}

export async function publishWordPressPost(req: AuthRequest, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    const {
      title,
      content,
      category,
      tags,
      featuredImageUrl,
      featuredImageData,
      featuredImageName,
      status,
      siteIds,
      autoSubmit,
      creditWorkerId,
      idempotencyKey,
    } = req.body;

    const uniqueSiteIds = Array.from(new Set<string>(siteIds)).filter((id) =>
      mongoose.Types.ObjectId.isValid(id),
    );
    if (uniqueSiteIds.length === 0) {
      res.status(400).json({ success: false, message: 'Select at least one valid WordPress site.' });
      return;
    }

    const cleanIdempotencyKey =
      typeof idempotencyKey === 'string' && idempotencyKey.trim()
        ? idempotencyKey.trim()
        : null;
    const sortedIdsKey = [...uniqueSiteIds].sort().join(',');
    const fingerprintKey = `${req.user._id.toString()}::${normalizeWordPressPostTitle(title)}::${category.trim().toLowerCase()}::${status || 'publish'}::${sortedIdsKey}`;
    const lockKeys = [
      ...(cleanIdempotencyKey ? [`idem:${req.user._id.toString()}:${cleanIdempotencyKey}`] : []),
      `fp:${fingerprintKey}`,
    ];

    for (const key of lockKeys) {
      const existingLock = activeBroadcastLocks.get(key);
      if (existingLock) {
        const sharedBroadcast = await existingLock;
        res.status(200).json({
          success: sharedBroadcast.publishedCount > 0,
          message:
            sharedBroadcast.publishedCount > 0
              ? `Published to ${sharedBroadcast.publishedCount}/${sharedBroadcast.totalSites} WordPress sites${sharedBroadcast.autoSubmit ? ` and auto-submitted ${sharedBroadcast.submittedCount} news links` : ''}.`
              : 'Failed to publish to selected WordPress sites. Check individual site errors below.',
          data: sharedBroadcast,
        });
        return;
      }
    }

    if (cleanIdempotencyKey) {
      const existingByKey = await WordPressBroadcastModel.findOne({
        authorId: req.user._id,
        idempotencyKey: cleanIdempotencyKey,
      }).sort({ createdAt: -1 });
      if (existingByKey) {
        res.status(200).json({
          success: existingByKey.publishedCount > 0,
          message:
            existingByKey.publishedCount > 0
              ? `Already published to ${existingByKey.publishedCount}/${existingByKey.totalSites} WordPress sites (duplicate request prevented).`
              : 'Previous broadcast attempt already recorded.',
          data: existingByKey,
        });
        return;
      }
    }

    const recentWindowStart = new Date(Date.now() - 90 * 1000);
    const recentSameTitle = await WordPressBroadcastModel.findOne({
      authorId: req.user._id,
      status: status || 'publish',
      publishedCount: { $gt: 0 },
      createdAt: { $gte: recentWindowStart },
    }).sort({ createdAt: -1 });
    if (
      recentSameTitle &&
      normalizeWordPressPostTitle(recentSameTitle.title) === normalizeWordPressPostTitle(title)
    ) {
      res.status(200).json({
        success: true,
        message: `Already published "${recentSameTitle.title}" across ${recentSameTitle.publishedCount} WordPress sites (duplicate broadcast prevented).`,
        data: recentSameTitle,
      });
      return;
    }

    const rawSites = (await WordPressSiteModel.find({
      _id: { $in: uniqueSiteIds },
      active: true,
    }).select('+encryptedAppPassword')) as IWordPressSiteDocument[];
    const sites = deduplicateWordPressSitesByUrl(rawSites);

    if (sites.length === 0) {
      res.status(400).json({
        success: false,
        message: 'No active WordPress sites were found among your selection.',
      });
      return;
    }

    // Security check: Workers can only submit credit for themselves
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
      const results = await publishWordPressBroadcast({
        sites,
        title,
        content,
        category,
        tags,
        featuredImageUrl,
        featuredImageData,
        featuredImageName,
        status: status || 'publish',
        autoSubmit: autoSubmit ?? true,
        creditUser,
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });

      const publishedCount = results.filter((r) => r.publishSuccess).length;
      const submittedCount = results.filter((r) => r.submitSuccess).length;
      const failedCount = results.filter((r) => !r.publishSuccess).length;

      const broadcast = await WordPressBroadcastModel.create({
        title: title.trim(),
        category,
        status: status || 'publish',
        autoSubmit: autoSubmit ?? true,
        authorId: req.user!._id,
        authorName: req.user!.name,
        creditWorkerId: creditUser._id,
        creditWorkerName: creditUser.name,
        totalSites: results.length,
        publishedCount,
        submittedCount,
        failedCount,
        idempotencyKey: cleanIdempotencyKey,
        results,
      });

      await logActivity({
        userId: req.user!._id,
        userName: req.user!.name,
        userRole: req.user!.role,
        action: ActivityAction.PUBLISH_WORDPRESS_POST,
        recordId: broadcast._id.toString(),
        recordType: 'WordPressBroadcast',
        metadata: {
          title,
          totalSites: results.length,
          publishedCount,
          submittedCount,
          failedCount,
        },
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });

      return broadcast;
    })().finally(() => {
      for (const key of lockKeys) {
        activeBroadcastLocks.delete(key);
      }
    });

    for (const key of lockKeys) {
      activeBroadcastLocks.set(key, broadcastPromise);
    }

    const broadcast = await broadcastPromise;
    const publishedCount = broadcast.publishedCount;
    const submittedCount = broadcast.submittedCount;

    res.status(201).json({
      success: publishedCount > 0,
      message:
        publishedCount > 0
          ? `Published to ${publishedCount}/${broadcast.totalSites} WordPress sites${autoSubmit ? ` and auto-submitted ${submittedCount} news links` : ''}.`
          : 'Failed to publish to selected WordPress sites. Check individual site errors below.',
      data: broadcast,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}

export async function getWordPressHistory(req: AuthRequest, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    const limitNum = Math.min(50, Math.max(1, parseInt(String(req.query.limit || '20'), 10) || 20));
    const query =
      req.user.role === UserRole.WORKER
        ? { $or: [{ authorId: req.user._id }, { creditWorkerId: req.user._id }] }
        : {};

    const items = await WordPressBroadcastModel.find(query)
      .sort({ createdAt: -1 })
      .limit(limitNum);

    res.json({
      success: true,
      data: items,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}
