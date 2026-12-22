import crypto from 'node:crypto';
import mongoose from 'mongoose';
import {
  ActivityAction,
  FACEBOOK_GRAPH_API_VERSION,
  NotificationType,
  SubmissionStatus,
  UserRole,
  assertSafeExternalVideoUrl,
  buildFacebookVideoUrl,
  extractPermanentPageTokensFromAccounts,
  isFacebookVideoAlreadyDeletedError,
  maskFacebookTokenHint,
  matchFacebookPageRecord,
  matchSubmittedItemsToExistingPages,
  normalizeFacebookPageId,
  normalizeUrl,
  type IFacebookVideoPublishResult,
} from '@newswork/shared';
import { ENV } from '../config/env';
import { FacebookPageModel } from '../models/FacebookPage';
import {
  FacebookPublisherPageModel,
  type IFacebookPublisherPageDocument,
} from '../models/FacebookPublisherPage';
import { VideoSubmissionModel } from '../models/VideoSubmission';
import { logActivity } from './activity.service';
import { notifySuperAdminsAndManagers } from './notification.service';
import { runWithConcurrency } from './wordpress.service';
import {
  downloadSafeExternalVideoBuffer,
  stampWatermarkOnVideoBuffer,
} from '../utils/video-watermark';

const GRAPH_REQUEST_TIMEOUT_MS = 20000;
const GRAPH_VIDEO_TIMEOUT_MS = 300000;
const VIDEO_BROADCAST_CONCURRENCY = 2;

let ephemeralSecretBytes: Buffer | null = null;

function resolveEncryptionKeyBytes(secretOverride?: string): Buffer {
  const configured = (
    secretOverride ||
    process.env.FB_ENCRYPTION_KEY ||
    process.env.WP_ENCRYPTION_KEY ||
    ENV.JWT_SECRET ||
    ''
  ).trim();
  if (configured) {
    return crypto.createHash('sha256').update(configured).digest();
  }
  if (!ephemeralSecretBytes) {
    ephemeralSecretBytes = crypto.randomBytes(32);
  }
  return ephemeralSecretBytes;
}

export function encryptFacebookToken(plaintext: string, secretOverride?: string): string {
  const key = resolveEncryptionKeyBytes(secretOverride);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptFacebookToken(payload: string, secretOverride?: string): string {
  const parts = payload.split(':');
  if (parts.length !== 4 || parts[0] !== 'v1') {
    throw new Error('Unsupported encrypted token format');
  }
  const key = resolveEncryptionKeyBytes(secretOverride);
  const iv = Buffer.from(parts[1], 'base64');
  const tag = Buffer.from(parts[2], 'base64');
  const ciphertext = Buffer.from(parts[3], 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}

function formatGraphError(status: number, bodyText: string): string {
  try {
    const parsed = JSON.parse(bodyText);
    const err = parsed?.error;
    if (err?.message) {
      return `Meta API ${status}${err.code ? ` (code ${err.code})` : ''}: ${String(err.message)}`;
    }
  } catch {
    // Non-JSON response
  }
  return `Facebook Graph API returned HTTP ${status}`;
}

export async function testFacebookPageConnection(params: {
  fbPageId: string;
  accessToken: string;
}): Promise<{
  connected: boolean;
  pageName?: string;
  pageLink?: string;
  followerCount?: number | null;
  error?: string;
}> {
  const cleanId = normalizeFacebookPageId(params.fbPageId);
  const cleanToken = params.accessToken.trim();
  if (!cleanToken) {
    return { connected: false, error: 'Page Access Token is required.' };
  }

  const endpoint = new URL(
    `https://graph.facebook.com/${FACEBOOK_GRAPH_API_VERSION}/${encodeURIComponent(cleanId)}`,
  );
  endpoint.searchParams.set('fields', 'id,name,link,fan_count,followers_count');
  endpoint.searchParams.set('access_token', cleanToken);

  try {
    const res = await fetch(endpoint.href, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(GRAPH_REQUEST_TIMEOUT_MS),
    });
    const text = await res.text();
    if (!res.ok) {
      return { connected: false, error: formatGraphError(res.status, text) };
    }
    const data = JSON.parse(text) as {
      id?: string;
      name?: string;
      link?: string;
      followers_count?: number;
      fan_count?: number;
    };
    return {
      connected: true,
      pageName: data.name,
      pageLink: data.link,
      followerCount:
        typeof data.followers_count === 'number'
          ? data.followers_count
          : typeof data.fan_count === 'number'
            ? data.fan_count
            : null,
    };
  } catch (err: any) {
    return {
      connected: false,
      error: err?.message || 'Unable to reach Meta Graph API',
    };
  }
}

async function fetchVideoPermalink(
  videoId: string,
  accessToken: string,
): Promise<string | null> {
  try {
    const url = new URL(
      `https://graph.facebook.com/${FACEBOOK_GRAPH_API_VERSION}/${encodeURIComponent(videoId)}`,
    );
    url.searchParams.set('fields', 'permalink_url');
    url.searchParams.set('access_token', accessToken);
    const res = await fetch(url.href, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return null;
    const data = (await res.json().catch(() => null)) as { permalink_url?: string } | null;
    return data?.permalink_url || null;
  } catch {
    return null;
  }
}

async function resolveOrCreateFacebookPageRecord(
  pageConfig: IFacebookPublisherPageDocument,
  category: string,
) {
  if (pageConfig.linkedFacebookPageId) {
    const linked = await FacebookPageModel.findById(pageConfig.linkedFacebookPageId);
    if (linked && linked.active) return linked;
  }

  const activePages = await FacebookPageModel.find({ active: true }).select(
    '_id name pageUrl category active',
  );
  const matched = matchFacebookPageRecord(
    pageConfig.fbPageId,
    pageConfig.pageUrl,
    activePages.map((p) => ({
      _id: p._id.toString(),
      name: p.name,
      pageUrl: p.pageUrl,
    })),
    { pageName: pageConfig.name },
  );

  if (matched) {
    const existing = activePages.find((p) => p._id.toString() === matched._id);
    if (existing) {
      if (!pageConfig.linkedFacebookPageId) {
        await FacebookPublisherPageModel.findByIdAndUpdate(pageConfig._id, {
          linkedFacebookPageId: existing._id,
        }).catch(() => null);
      }
      return existing;
    }
  }

  const candidateNames = [
    pageConfig.name.trim(),
    `${pageConfig.name.trim()} (${pageConfig.fbPageId})`,
  ];
  for (const name of candidateNames) {
    const exists = await FacebookPageModel.findOne({ name });
    if (exists) continue;
    const created = await FacebookPageModel.create({
      name,
      pageUrl: pageConfig.pageUrl,
      category: category || pageConfig.category || 'National',
      active: true,
      totalVideosCount: 0,
    });
    await FacebookPublisherPageModel.findByIdAndUpdate(pageConfig._id, {
      linkedFacebookPageId: created._id,
    }).catch(() => null);
    return created;
  }

  const fallback = await FacebookPageModel.findOne({ pageUrl: pageConfig.pageUrl });
  if (fallback) return fallback;

  throw new Error(`Could not resolve or create Facebook page entry for ${pageConfig.name}`);
}

export async function publishVideoToSingleFacebookPage(
  pageConfig: IFacebookPublisherPageDocument,
  payload: {
    title: string;
    description: string;
    videoUrl?: string;
    videoBuffer?: Buffer | Uint8Array;
    videoFileName?: string;
    videoMimeType?: string;
    thumbnailUrl?: string;
    status: 'publish' | 'draft';
  },
): Promise<{
  success: boolean;
  fbVideoId?: string;
  publishedUrl?: string;
  fbStatus?: string;
  error?: string;
}> {
  const cleanId = normalizeFacebookPageId(pageConfig.fbPageId);
  const accessToken = decryptFacebookToken(pageConfig.encryptedAccessToken);
  const safeThumbUrl = payload.thumbnailUrl?.trim()
    ? assertSafeExternalVideoUrl(payload.thumbnailUrl.trim())
    : '';

  const endpoint = `https://graph-video.facebook.com/${FACEBOOK_GRAPH_API_VERSION}/${encodeURIComponent(cleanId)}/videos`;
  let res: Response;

  if (payload.videoBuffer && payload.videoBuffer.byteLength > 0) {
    const form = new FormData();
    form.append('access_token', accessToken);
    form.append('title', payload.title.trim());
    if (payload.description.trim()) {
      form.append('description', payload.description.trim());
    }
    if (payload.status === 'draft') {
      form.append('published', 'false');
      form.append('unpublished_content_type', 'DRAFT');
    } else {
      form.append('published', 'true');
    }
    const copyBytes = new Uint8Array(payload.videoBuffer);
    form.append(
      'source',
      new Blob([copyBytes], { type: payload.videoMimeType || 'video/mp4' }),
      payload.videoFileName || 'video.mp4',
    );
    res = await fetch(endpoint, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(GRAPH_VIDEO_TIMEOUT_MS),
    });
  } else {
    if (!payload.videoUrl?.trim()) {
      return {
        success: false,
        error: 'No video file or URL provided for this Facebook page.',
      };
    }
    const safeVideoUrl = assertSafeExternalVideoUrl(payload.videoUrl);
    const form = new URLSearchParams();
    form.set('access_token', accessToken);
    form.set('file_url', safeVideoUrl);
    form.set('title', payload.title.trim());
    if (payload.description.trim()) {
      form.set('description', payload.description.trim());
    }
    if (safeThumbUrl) {
      form.set('thumb', safeThumbUrl);
    }
    if (payload.status === 'draft') {
      form.set('published', 'false');
      form.set('unpublished_content_type', 'DRAFT');
    } else {
      form.set('published', 'true');
    }

    res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: form.toString(),
      signal: AbortSignal.timeout(GRAPH_VIDEO_TIMEOUT_MS),
    });
  }

  const text = await res.text();
  if (!res.ok) {
    return {
      success: false,
      error: formatGraphError(res.status, text),
    };
  }

  let parsed: { id?: string; post_id?: string } = {};
  try {
    parsed = JSON.parse(text);
  } catch {
    return {
      success: false,
      error: 'Meta Graph API returned a non-JSON response.',
    };
  }

  const fbVideoId = parsed.id ? String(parsed.id) : '';
  if (!fbVideoId) {
    return {
      success: false,
      error: 'Facebook accepted the request without returning a video ID.',
    };
  }

  const permalink = await fetchVideoPermalink(fbVideoId, accessToken);
  const publishedUrl = buildFacebookVideoUrl(cleanId, fbVideoId, permalink);

  return {
    success: true,
    fbVideoId,
    publishedUrl,
    fbStatus: payload.status === 'draft' ? 'draft' : 'publish',
  };
}

export async function autoSubmitPublishedVideo(params: {
  pageConfig: IFacebookPublisherPageDocument;
  title: string;
  publishedUrl: string;
  category: string;
  creditUser: {
    _id: mongoose.Types.ObjectId;
    name: string;
    role: UserRole;
    departmentId?: mongoose.Types.ObjectId | null;
  };
  ipAddress?: string;
  userAgent?: string;
}): Promise<{
  submitSuccess: boolean;
  submissionId?: string;
  linkedFacebookPageId?: string;
  submitMessage: string;
}> {
  const normalizedUrl = normalizeUrl(params.publishedUrl);
  const existing = await VideoSubmissionModel.findOne({ normalizedUrl });
  if (existing) {
    return {
      submitSuccess: true,
      submissionId: existing._id.toString(),
      linkedFacebookPageId: existing.facebookPageId.toString(),
      submitMessage: 'Already recorded in NewsWork videos',
    };
  }

  const fbPage = await resolveOrCreateFacebookPageRecord(params.pageConfig, params.category);

  const submission = await VideoSubmissionModel.create({
    workerId: params.creditUser._id,
    facebookPageId: fbPage._id,
    title: params.title.trim(),
    videoUrl: params.publishedUrl,
    normalizedUrl,
    category: params.category || fbPage.category || 'National',
    uploadedAt: new Date(),
    notes: `Auto-published via Facebook Video Auto-Post (${params.pageConfig.name})`,
    status: SubmissionStatus.AUTO_APPROVED,
    submittedAt: new Date(),
    reviewHistory: [
      {
        status: SubmissionStatus.AUTO_APPROVED,
        changedBy: params.creditUser._id,
        reason: 'Auto-approved from Facebook Video Multi-Page Publisher',
        timestamp: new Date(),
      },
    ],
  });

  await FacebookPageModel.findByIdAndUpdate(fbPage._id, { $inc: { totalVideosCount: 1 } });

  await logActivity({
    userId: params.creditUser._id,
    userName: params.creditUser.name,
    userRole: params.creditUser.role,
    action: ActivityAction.SUBMIT_VIDEO,
    recordId: submission._id.toString(),
    recordType: 'VideoSubmission',
    metadata: {
      title: params.title,
      videoUrl: params.publishedUrl,
      facebookPage: fbPage.name,
      viaFacebookVideoAutoPost: true,
    },
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
  });

  return {
    submitSuccess: true,
    submissionId: submission._id.toString(),
    linkedFacebookPageId: fbPage._id.toString(),
    submitMessage: `Auto-submitted to ${fbPage.name}`,
  };
}

export async function publishFacebookVideoBroadcast(params: {
  pages: IFacebookPublisherPageDocument[];
  title: string;
  description: string;
  category: string;
  videoUrl?: string;
  pageVideoUrls?: Record<string, string>;
  applyPageWatermarks?: boolean;
  thumbnailUrl?: string;
  status: 'publish' | 'draft';
  autoSubmit: boolean;
  creditUser: {
    _id: mongoose.Types.ObjectId;
    name: string;
    role: UserRole;
    departmentId?: mongoose.Types.ObjectId | null;
  };
  ipAddress?: string;
  userAgent?: string;
}): Promise<IFacebookVideoPublishResult[]> {
  const applyWatermarks = params.applyPageWatermarks !== false;
  let sharedSourcePromise: Promise<{ buffer: Buffer; mimeType: string }> | null = null;
  const getSharedSourceBuffer = () => {
    if (!params.videoUrl?.trim()) {
      throw new Error('Master video URL is required when watermarking without a per-page video.');
    }
    if (!sharedSourcePromise) {
      sharedSourcePromise = downloadSafeExternalVideoBuffer(params.videoUrl.trim());
    }
    return sharedSourcePromise;
  };

  const results = await runWithConcurrency(
    params.pages,
    VIDEO_BROADCAST_CONCURRENCY,
    async (pageConfig) => {
      const pageIdStr = pageConfig._id.toString();
      const customPageUrl = params.pageVideoUrls?.[pageIdStr]?.trim() || '';
      const result: IFacebookVideoPublishResult = {
        pageConfigId: pageIdStr,
        pageName: pageConfig.name,
        fbPageId: pageConfig.fbPageId,
        pageUrl: pageConfig.pageUrl,
        publishSuccess: false,
        fbVideoId: null,
        publishedUrl: null,
        fbStatus: null,
        publishError: null,
        logoApplied: false,
        usedCustomPageVideo: Boolean(customPageUrl),
        autoSubmitAttempted: false,
        submitSuccess: false,
        submissionId: null,
        linkedFacebookPageId: pageConfig.linkedFacebookPageId
          ? pageConfig.linkedFacebookPageId.toString()
          : null,
        submitMessage: null,
      };

      try {
        let fbRes;
        if (customPageUrl) {
          fbRes = await publishVideoToSingleFacebookPage(pageConfig, {
            title: params.title,
            description: params.description,
            videoUrl: customPageUrl,
            thumbnailUrl: params.thumbnailUrl,
            status: params.status,
          });
        } else if (applyWatermarks && pageConfig.watermarkLogoDataUrl) {
          const downloaded = await getSharedSourceBuffer();
          const brandedBuffer = await stampWatermarkOnVideoBuffer({
            videoBuffer: downloaded.buffer,
            logoDataUrl: pageConfig.watermarkLogoDataUrl,
            position: pageConfig.watermarkPosition || 'top-right',
            scalePct: pageConfig.watermarkScalePct || 14,
            opacity: pageConfig.watermarkOpacity || 92,
          });
          result.logoApplied = true;
          fbRes = await publishVideoToSingleFacebookPage(pageConfig, {
            title: params.title,
            description: params.description,
            videoBuffer: brandedBuffer,
            videoFileName: `${pageConfig.fbPageId}_branded.mp4`,
            videoMimeType: 'video/mp4',
            status: params.status,
          });
        } else {
          fbRes = await publishVideoToSingleFacebookPage(pageConfig, {
            title: params.title,
            description: params.description,
            videoUrl: params.videoUrl,
            thumbnailUrl: params.thumbnailUrl,
            status: params.status,
          });
        }

        if (!fbRes.success) {
          result.publishError = fbRes.error || 'Failed to publish video to Facebook';
          await FacebookPublisherPageModel.findByIdAndUpdate(pageConfig._id, {
            lastStatus: 'error',
            lastError: result.publishError,
            lastCheckedAt: new Date(),
          }).catch(() => null);
          return result;
        }

        result.publishSuccess = true;
        result.fbVideoId = fbRes.fbVideoId ?? null;
        result.publishedUrl = fbRes.publishedUrl ?? null;
        result.fbStatus = fbRes.fbStatus ?? params.status;

        await FacebookPublisherPageModel.findByIdAndUpdate(pageConfig._id, {
          lastStatus: 'connected',
          lastError: null,
          lastCheckedAt: new Date(),
        }).catch(() => null);

        const shouldAutoSubmit =
          params.autoSubmit &&
          result.publishSuccess &&
          Boolean(result.publishedUrl) &&
          result.fbStatus === 'publish';

        if (shouldAutoSubmit && result.publishedUrl) {
          result.autoSubmitAttempted = true;
          try {
            const sub = await autoSubmitPublishedVideo({
              pageConfig,
              title: params.title,
              publishedUrl: result.publishedUrl,
              category: params.category,
              creditUser: params.creditUser,
              ipAddress: params.ipAddress,
              userAgent: params.userAgent,
            });
            result.submitSuccess = sub.submitSuccess;
            result.submissionId = sub.submissionId ?? null;
            result.linkedFacebookPageId =
              sub.linkedFacebookPageId ?? result.linkedFacebookPageId;
            result.submitMessage = sub.submitMessage;
          } catch (subErr: any) {
            result.submitSuccess = false;
            result.submitMessage =
              subErr?.message || 'Published to Facebook, but auto-submit failed';
          }
        } else if (params.autoSubmit && result.fbStatus !== 'publish') {
          result.submitMessage = 'Saved as draft on Facebook (not auto-submitted until published)';
        }
      } catch (err: any) {
        const message = err?.message || 'Failed to publish video to Facebook page';
        result.publishError = message;
        await FacebookPublisherPageModel.findByIdAndUpdate(pageConfig._id, {
          lastStatus: 'error',
          lastError: message,
          lastCheckedAt: new Date(),
        }).catch(() => null);
      }

      return result;
    },
  );

  const submittedCount = results.filter((r) => r.submitSuccess).length;
  if (submittedCount > 0) {
    await notifySuperAdminsAndManagers({
      title: 'Facebook Video Auto-Post Completed',
      message: `${params.creditUser.name} posted "${params.title}" and auto-submitted ${submittedCount} video link(s).`,
      type: NotificationType.VIDEO_SUBMITTED,
      link: '/submissions/videos',
      departmentId: params.creditUser.departmentId,
    });
  }

  return results;
}

export async function updateSingleFacebookVideoMetadata(
  pageConfig: IFacebookPublisherPageDocument,
  existingResult: IFacebookVideoPublishResult,
  payload: {
    title: string;
    description: string;
  },
): Promise<{ success: boolean; error?: string }> {
  const fbVideoId = existingResult.fbVideoId ? String(existingResult.fbVideoId).trim() : '';
  if (!/^\d{5,30}$/.test(fbVideoId)) {
    return {
      success: false,
      error: 'Missing valid Facebook video ID to update.',
    };
  }

  const accessToken = decryptFacebookToken(pageConfig.encryptedAccessToken);
  const endpoint = `https://graph.facebook.com/${FACEBOOK_GRAPH_API_VERSION}/${encodeURIComponent(fbVideoId)}`;
  const form = new URLSearchParams();
  form.set('access_token', accessToken);
  form.set('title', payload.title.trim());
  form.set('description', payload.description.trim());

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    },
    body: form.toString(),
    signal: AbortSignal.timeout(GRAPH_REQUEST_TIMEOUT_MS),
  });

  const text = await res.text();
  if (!res.ok) {
    return { success: false, error: formatGraphError(res.status, text) };
  }

  return { success: true };
}

export async function updateFacebookVideoBroadcastResults(params: {
  results: IFacebookVideoPublishResult[];
  title: string;
  description: string;
  category: string;
}): Promise<{
  results: IFacebookVideoPublishResult[];
  updatedCount: number;
  failedCount: number;
}> {
  const pageConfigIds = Array.from(
    new Set(
      params.results
        .map((r) => r.pageConfigId)
        .filter((id) => mongoose.Types.ObjectId.isValid(id)),
    ),
  );
  const pageDocs = (await FacebookPublisherPageModel.find({
    _id: { $in: pageConfigIds },
  }).select('+encryptedAccessToken')) as IFacebookPublisherPageDocument[];
  const pageMap = new Map(pageDocs.map((p) => [p._id.toString(), p]));

  let updatedCount = 0;
  let failedCount = 0;

  const updatedResults = await runWithConcurrency(
    params.results,
    VIDEO_BROADCAST_CONCURRENCY,
    async (existing) => {
      if (!existing.publishSuccess && !existing.fbVideoId) {
        return existing;
      }
      const pageConfig = pageMap.get(existing.pageConfigId);
      if (!pageConfig) {
        failedCount += 1;
        return {
          ...existing,
          publishError: 'Facebook page is no longer configured (skipped update).',
        };
      }
      try {
        const res = await updateSingleFacebookVideoMetadata(pageConfig, existing, {
          title: params.title,
          description: params.description,
        });
        if (res.success) {
          updatedCount += 1;
          if (existing.submissionId && mongoose.Types.ObjectId.isValid(existing.submissionId)) {
            await VideoSubmissionModel.findByIdAndUpdate(existing.submissionId, {
              $set: { title: params.title.trim(), category: params.category },
            }).catch(() => null);
          }
          return {
            ...existing,
            publishError: null,
            submitMessage: existing.submitSuccess
              ? 'Updated on Facebook & synced'
              : existing.submitMessage,
          };
        }
        failedCount += 1;
        return {
          ...existing,
          publishError: res.error || 'Could not update video metadata on Facebook',
        };
      } catch (err: any) {
        failedCount += 1;
        return {
          ...existing,
          publishError: err?.message || 'Unexpected error updating video metadata',
        };
      }
    },
  );

  return { results: updatedResults, updatedCount, failedCount };
}

export async function deleteSingleFacebookVideo(
  pageConfig: IFacebookPublisherPageDocument,
  existingResult: IFacebookVideoPublishResult,
): Promise<{
  outcome: 'deleted' | 'already_missing' | 'failed';
  error?: string;
}> {
  const fbVideoId = existingResult.fbVideoId ? String(existingResult.fbVideoId).trim() : '';
  if (!/^\d{5,30}$/.test(fbVideoId)) {
    return { outcome: 'already_missing' };
  }

  const accessToken = decryptFacebookToken(pageConfig.encryptedAccessToken);
  const endpoint = new URL(
    `https://graph.facebook.com/${FACEBOOK_GRAPH_API_VERSION}/${encodeURIComponent(fbVideoId)}`,
  );
  endpoint.searchParams.set('access_token', accessToken);

  const res = await fetch(endpoint.href, {
    method: 'DELETE',
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(GRAPH_REQUEST_TIMEOUT_MS),
  });

  const text = await res.text();
  if (!res.ok) {
    const formatted = formatGraphError(res.status, text);
    if (isFacebookVideoAlreadyDeletedError(res.status, formatted)) {
      return { outcome: 'already_missing' };
    }
    return { outcome: 'failed', error: formatted };
  }

  return { outcome: 'deleted' };
}

export async function deleteFacebookVideoBroadcastResults(params: {
  results: IFacebookVideoPublishResult[];
}): Promise<{
  remainingResults: IFacebookVideoPublishResult[];
  deletedCount: number;
  alreadyMissingCount: number;
  failedCount: number;
}> {
  const pageConfigIds = Array.from(
    new Set(
      params.results
        .map((r) => r.pageConfigId)
        .filter((id) => mongoose.Types.ObjectId.isValid(id)),
    ),
  );
  const pageDocs = (await FacebookPublisherPageModel.find({
    _id: { $in: pageConfigIds },
  }).select('+encryptedAccessToken')) as IFacebookPublisherPageDocument[];
  const pageMap = new Map(pageDocs.map((p) => [p._id.toString(), p]));

  let deletedCount = 0;
  let alreadyMissingCount = 0;
  let failedCount = 0;

  const processed = await runWithConcurrency(
    params.results,
    VIDEO_BROADCAST_CONCURRENCY,
    async (existing) => {
      if (!existing.publishSuccess && !existing.fbVideoId) {
        return { keep: false, item: existing };
      }

      const pageConfig = pageMap.get(existing.pageConfigId);
      if (!pageConfig) {
        alreadyMissingCount += 1;
        return { keep: false, item: existing };
      }

      let outcome: { outcome: 'deleted' | 'already_missing' | 'failed'; error?: string };
      try {
        outcome = await deleteSingleFacebookVideo(pageConfig, existing);
      } catch (err: any) {
        outcome = {
          outcome: 'failed',
          error: err?.message || 'Unexpected error deleting Facebook video',
        };
      }

      if (outcome.outcome === 'failed') {
        failedCount += 1;
        return {
          keep: true,
          item: {
            ...existing,
            publishError: outcome.error || 'Could not delete video from Facebook',
          },
        };
      }

      if (outcome.outcome === 'deleted') {
        deletedCount += 1;
      } else {
        alreadyMissingCount += 1;
      }

      if (existing.submissionId && mongoose.Types.ObjectId.isValid(existing.submissionId)) {
        const deletedSub = await VideoSubmissionModel.findByIdAndDelete(
          existing.submissionId,
        ).catch(() => null);
        if (deletedSub?.facebookPageId) {
          await FacebookPageModel.findOneAndUpdate(
            { _id: deletedSub.facebookPageId, totalVideosCount: { $gt: 0 } },
            { $inc: { totalVideosCount: -1 } },
          ).catch(() => null);
        }
      }

      return { keep: false, item: existing };
    },
  );

  const remainingResults = processed.filter((entry) => entry.keep).map((entry) => entry.item);
  return { remainingResults, deletedCount, alreadyMissingCount, failedCount };
}

export interface SyncPageTokenInputItem {
  pageId?: string;
  fbPageId?: string;
  name?: string;
  accessToken: string;
}

export interface SyncPageTokenResultRow {
  pageId: string;
  pageName: string;
  fbPageId: string;
  success: boolean;
  error?: string;
}

export async function syncFacebookPageTokensService(
  items: SyncPageTokenInputItem[],
): Promise<{
  syncedCount: number;
  failedCount: number;
  results: SyncPageTokenResultRow[];
  message: string;
}> {
  const cleanInputs = items
    .map((item) => ({ ...item, accessToken: String(item.accessToken || '').trim() }))
    .filter((item) => item.accessToken.length > 0);

  if (cleanInputs.length === 0) {
    return {
      syncedCount: 0,
      failedCount: 0,
      results: [],
      message: 'Paste at least one Page Access Token to sync.',
    };
  }

  const existingDocs = await FacebookPublisherPageModel.find().select('+encryptedAccessToken');
  const existingList = existingDocs.map((doc) => ({
    _id: doc._id.toString(),
    fbPageId: doc.fbPageId,
    name: doc.name,
  }));
  const docById = new Map(existingDocs.map((doc) => [doc._id.toString(), doc]));

  const { matchedExisting, unmatched } = matchSubmittedItemsToExistingPages(
    cleanInputs,
    existingList,
  );
  const results: SyncPageTokenResultRow[] = [];

  await runWithConcurrency(matchedExisting, 3, async (match) => {
    const cleanToken = match.item.accessToken;
    if (cleanToken.length < 10) {
      results.push({
        pageId: match.pageId,
        pageName: match.pageName,
        fbPageId: match.fbPageId,
        success: false,
        error: 'Page Access Token appears too short.',
      });
      return;
    }

    const check = await testFacebookPageConnection({
      fbPageId: match.fbPageId,
      accessToken: cleanToken,
    });

    if (!check.connected) {
      results.push({
        pageId: match.pageId,
        pageName: match.pageName,
        fbPageId: match.fbPageId,
        success: false,
        error: check.error || 'Meta Graph API rejected this token.',
      });
      return;
    }

    const doc = docById.get(match.pageId);
    if (!doc) {
      results.push({
        pageId: match.pageId,
        pageName: match.pageName,
        fbPageId: match.fbPageId,
        success: false,
        error: 'Connected page record not found.',
      });
      return;
    }

    doc.encryptedAccessToken = encryptFacebookToken(cleanToken);
    doc.tokenHint = maskFacebookTokenHint(cleanToken);
    doc.lastStatus = 'connected';
    doc.lastError = null;
    doc.lastCheckedAt = new Date();
    if (typeof check.followerCount === 'number') {
      doc.followerCount = check.followerCount;
    }
    await doc.save();

    results.push({
      pageId: match.pageId,
      pageName: match.pageName,
      fbPageId: match.fbPageId,
      success: true,
    });
  });

  for (const item of unmatched) {
    results.push({
      pageId: item.pageId || '',
      pageName: item.name || item.fbPageId || 'Unknown Page',
      fbPageId: item.fbPageId || '',
      success: false,
      error: 'No matching connected Facebook Page found for this entry.',
    });
  }

  const syncedCount = results.filter((r) => r.success).length;
  const failedCount = results.filter((r) => !r.success).length;
  const firstError = results.find((r) => !r.success)?.error;

  const message =
    syncedCount > 0
      ? `Synced & verified Access Token${syncedCount === 1 ? '' : 's'} for ${syncedCount} Facebook page(s)${failedCount > 0 ? ` (${failedCount} failed: ${firstError})` : ''}.`
      : firstError || 'Could not verify any of the submitted Page Access Tokens.';

  return { syncedCount, failedCount, results, message };
}

/**
 * Exchanges a short-lived User Access Token + Meta App ID/Secret for a Long-Lived
 * User Token, then queries `/me/accounts` for Permanent Page Access Tokens and
 * persists matched tokens encrypted in MongoDB. App Secret & User Token stay in memory only.
 */
export async function exchangeAndSyncPermanentFacebookTokensService(params: {
  appId: string;
  appSecret: string;
  userAccessToken: string;
}): Promise<{
  statusCode: number;
  success: boolean;
  message: string;
  data?: {
    syncedCount: number;
    failedCount: number;
    results: SyncPageTokenResultRow[];
    unmatchedAccounts?: Array<{ fbPageId: string; name: string }>;
  };
}> {
  const exchangeBody = new URLSearchParams({
    grant_type: 'fb_exchange_token',
    client_id: params.appId,
    client_secret: params.appSecret,
    fb_exchange_token: params.userAccessToken,
  });

  let longLivedUserToken = '';
  try {
    const exchangeRes = await fetch(
      `https://graph.facebook.com/${FACEBOOK_GRAPH_API_VERSION}/oauth/access_token`,
      {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: exchangeBody.toString(),
        signal: AbortSignal.timeout(GRAPH_REQUEST_TIMEOUT_MS),
      },
    );
    const exchangeText = await exchangeRes.text();
    if (!exchangeRes.ok) {
      return {
        statusCode: 400,
        success: false,
        message: `${formatGraphError(exchangeRes.status, exchangeText)} — Check that App ID, App Secret, and User Access Token belong to the same Meta App.`,
      };
    }
    const exchangeJson = JSON.parse(exchangeText) as { access_token?: string };
    longLivedUserToken = String(exchangeJson?.access_token || '').trim();
  } catch (err: any) {
    return {
      statusCode: 502,
      success: false,
      message: err?.message || 'Unable to contact Meta Graph API for token exchange.',
    };
  }

  if (!longLivedUserToken) {
    return {
      statusCode: 400,
      success: false,
      message: 'Meta Graph API did not return a long-lived user access token.',
    };
  }

  const accountEntries: Array<{ id?: string; name?: string; access_token?: string }> = [];
  let nextUrl: string | null =
    `https://graph.facebook.com/${FACEBOOK_GRAPH_API_VERSION}/me/accounts?fields=id,name,access_token&limit=200`;

  try {
    let pageHops = 0;
    while (nextUrl && pageHops < 4) {
      pageHops += 1;
      const accRes = await fetch(nextUrl, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${longLivedUserToken}`,
        },
        signal: AbortSignal.timeout(GRAPH_REQUEST_TIMEOUT_MS),
      });
      const accText = await accRes.text();
      if (!accRes.ok) {
        return {
          statusCode: 400,
          success: false,
          message: `${formatGraphError(accRes.status, accText)} — Ensure the token includes pages_show_list permission.`,
        };
      }
      const accJson = JSON.parse(accText) as {
        data?: Array<{ id?: string; name?: string; access_token?: string }>;
        paging?: { next?: string };
      };
      if (Array.isArray(accJson?.data)) {
        accountEntries.push(...accJson.data);
      }
      nextUrl =
        typeof accJson?.paging?.next === 'string' &&
        accJson.paging.next.startsWith('https://graph.facebook.com/')
          ? accJson.paging.next
          : null;
    }
  } catch (err: any) {
    return {
      statusCode: 502,
      success: false,
      message: err?.message || 'Unable to fetch Facebook Pages from Meta /me/accounts.',
    };
  }

  if (accountEntries.length === 0) {
    return {
      statusCode: 400,
      success: false,
      message:
        'Meta returned 0 Facebook Pages for this User Token. Make sure pages_show_list and pages_manage_posts are selected in Graph API Explorer.',
    };
  }

  const existingDocs = await FacebookPublisherPageModel.find().select('_id fbPageId name');
  const existingList = existingDocs.map((doc) => ({
    _id: doc._id.toString(),
    fbPageId: doc.fbPageId,
    name: doc.name,
  }));

  const { matchedItems, unmatchedAccounts } = extractPermanentPageTokensFromAccounts(
    accountEntries,
    existingList,
  );

  if (matchedItems.length === 0) {
    const sampleReturned = accountEntries
      .slice(0, 4)
      .map((a) => `${a.name || 'Page'} (${a.id || '?'})`)
      .join(', ');
    return {
      statusCode: 400,
      success: false,
      message: `Meta returned ${accountEntries.length} page(s) [${sampleReturned}], but none matched your connected Page IDs.`,
      data: {
        syncedCount: 0,
        failedCount: 0,
        results: [],
        unmatchedAccounts,
      },
    };
  }

  const outcome = await syncFacebookPageTokensService(matchedItems);
  const missingConnectedCount = Math.max(0, existingList.length - matchedItems.length);
  const fullMessage =
    outcome.syncedCount > 0
      ? `Activated permanent Page Access Tokens for ${outcome.syncedCount} page(s)${missingConnectedCount > 0 ? ` (${missingConnectedCount} page(s) not under this Facebook account)` : ''}.`
      : outcome.message;

  return {
    statusCode: outcome.syncedCount > 0 ? 200 : 400,
    success: outcome.syncedCount > 0,
    message: fullMessage,
    data: {
      syncedCount: outcome.syncedCount,
      failedCount: outcome.failedCount,
      results: outcome.results,
      unmatchedAccounts,
    },
  };
}
