import crypto from 'node:crypto';
import mongoose from 'mongoose';
import {
  ActivityAction,
  FACEBOOK_GRAPH_API_VERSION,
  MAX_FACEBOOK_VIDEO_UPLOAD_BYTES,
  NotificationType,
  SubmissionStatus,
  UserRole,
  assertSafeExternalVideoUrl,
  buildFacebookVideoUrl,
  extractPermanentPageTokensFromAccounts,
  fetchMetaGraphWithRetry,
  inspectMetaVideoStatusResponse,
  isAllowedFacebookVideoFile,
  isFacebookVideoAlreadyDeletedError,
  isRetryableMetaGraphError,
  maskFacebookTokenHint,
  matchFacebookPageRecord,
  matchSubmittedItemsToExistingPages,
  normalizeFacebookPageId,
  normalizeUrl,
  type IFacebookVideoPublishResult,
  type MetaVideoStatusApiResponse,
  type MetaVideoStatusCheckResult,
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
const VIDEO_BROADCAST_CONCURRENCY = 3;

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
  if (status === 503 || status === 502 || status === 504) {
    return `Facebook server temporarily unavailable (HTTP ${status}) — Meta’s video server was busy. Please retry this failed page.`;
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

async function fetchVideoStatusAndPermalink(
  videoId: string,
  accessToken: string,
  options?: { expectPublished?: boolean; maxPolls?: number; delayMs?: number },
): Promise<MetaVideoStatusCheckResult> {
  const expectPublished = options?.expectPublished !== false;
  const maxPolls = options?.maxPolls ?? 3;
  const delayMs = options?.delayMs ?? 2500;
  let lastResult: MetaVideoStatusCheckResult = {
    state: 'unknown',
    permalinkUrl: null,
    error: null,
    videoStatus: null,
  };

  for (let attempt = 0; attempt < maxPolls; attempt += 1) {
    if (attempt > 0) {
      await new Promise((r) => setTimeout(r, delayMs));
    }
    try {
      const url = new URL(
        `https://graph.facebook.com/${FACEBOOK_GRAPH_API_VERSION}/${encodeURIComponent(videoId)}`,
      );
      url.searchParams.set('fields', 'permalink_url,published,status');
      url.searchParams.set('access_token', accessToken);
      const res = await fetch(url.href, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) break;
      const data = (await res.json().catch(() => null)) as MetaVideoStatusApiResponse | null;
      lastResult = inspectMetaVideoStatusResponse(data, expectPublished);
      if (
        lastResult.state === 'ready' ||
        lastResult.state === 'error' ||
        lastResult.state === 'unpublished' ||
        lastResult.state === 'unknown'
      ) {
        return lastResult;
      }
    } catch {
      break;
    }
  }
  return lastResult;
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
  let text: string;

  if (payload.videoBuffer && payload.videoBuffer.byteLength > 0) {
    const copyBytes = new Uint8Array(payload.videoBuffer);
    const sharedSourceBlob = new Blob([copyBytes], { type: payload.videoMimeType || 'video/mp4' });
    const fileName = payload.videoFileName || 'video.mp4';
    const outcome = await fetchMetaGraphWithRetry(
      () => {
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
        form.append('source', sharedSourceBlob, fileName);
        return fetch(endpoint, {
          method: 'POST',
          body: form,
          signal: AbortSignal.timeout(GRAPH_VIDEO_TIMEOUT_MS),
        });
      },
      { maxRetries: 2 },
    );
    res = outcome.res;
    text = outcome.text;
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

    const encodedBody = form.toString();
    const outcome = await fetchMetaGraphWithRetry(
      () =>
        fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            Accept: 'application/json',
          },
          body: encodedBody,
          signal: AbortSignal.timeout(GRAPH_VIDEO_TIMEOUT_MS),
        }),
      { maxRetries: 3 },
    );
    res = outcome.res;
    text = outcome.text;
  }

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

  const statusCheck = await fetchVideoStatusAndPermalink(fbVideoId, accessToken, {
    expectPublished: payload.status === 'publish',
    maxPolls: 2,
    delayMs: 2000,
  });
  if (statusCheck.state === 'error' || statusCheck.state === 'unpublished') {
    return {
      success: false,
      fbVideoId,
      error: statusCheck.error || 'Facebook rejected or hid this video after upload.',
    };
  }
  const publishedUrl = buildFacebookVideoUrl(cleanId, fbVideoId, statusCheck.permalinkUrl);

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

  const publishedCount = results.filter((r) => r.publishSuccess).length;
  const submittedCount = results.filter((r) => r.submitSuccess).length;
  if (publishedCount > 0) {
    await notifySuperAdminsAndManagers({
      title: submittedCount > 0 ? 'Facebook Video Auto-Post Completed' : 'New Facebook Video Uploaded',
      message:
        submittedCount > 0
          ? `${params.creditUser.name} posted "${params.title}" to ${publishedCount} page(s) and auto-submitted ${submittedCount} video link(s).`
          : `${params.creditUser.name} uploaded "${params.title}" to ${publishedCount} Facebook page(s).`,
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

export const MAX_API_META_CHUNK_BYTES = 8 * 1024 * 1024;

export interface ApiMetaResumableTargetSession {
  field: string;
  pageConfigId: string;
  pageName: string;
  fbPageId: string;
  pageUrl: string;
  linkedFacebookPageId: string | null;
  uploadSessionId: string;
  videoId: string;
  fileName: string;
  fileSize: number;
  startOffset: number;
  endOffset: number;
}

export interface ApiMetaResumableFailedTarget {
  pageConfigId: string;
  pageName: string;
  fbPageId: string;
  pageUrl: string;
  linkedFacebookPageId: string | null;
  error: string;
}

export async function startMetaResumableSessionsService(params: {
  pageConfigIds: string[];
  files: Array<{ field: string; name?: string; mime?: string; size: number }>;
}): Promise<{
  statusCode: number;
  success: boolean;
  message?: string;
  data?: {
    readyTargets: ApiMetaResumableTargetSession[];
    failedTargets: ApiMetaResumableFailedTarget[];
    maxChunkBytes: number;
  };
}> {
  const uniqueIds = Array.from(new Set(params.pageConfigIds)).filter((id) =>
    mongoose.Types.ObjectId.isValid(id),
  );
  if (uniqueIds.length === 0) {
    return { statusCode: 400, success: false, message: 'Select at least one valid Facebook page.' };
  }

  const fileByField = new Map<string, { field: string; name: string; mime: string; size: number }>();
  for (const f of params.files) {
    const field = String(f.field || '').trim();
    if (!field || (field !== 'master' && !field.startsWith('page:'))) {
      return { statusCode: 400, success: false, message: 'Invalid upload file field identifier.' };
    }
    const name = String(f.name || 'video.mp4').trim();
    const mime = String(f.mime || 'video/mp4').split(';')[0].trim().toLowerCase() || 'video/mp4';
    const size = Number(f.size);
    if (!isAllowedFacebookVideoFile(mime, name)) {
      return {
        statusCode: 400,
        success: false,
        message: `Unsupported video format for "${name}". Upload MP4, MOV, WebM, AVI, or 3GP.`,
      };
    }
    if (!Number.isInteger(size) || size <= 0 || size > MAX_FACEBOOK_VIDEO_UPLOAD_BYTES) {
      return { statusCode: 400, success: false, message: `"${name}" must be 10 GB or smaller.` };
    }
    fileByField.set(field, { field, name, mime, size });
  }

  const targetPages = await FacebookPublisherPageModel.find({
    _id: { $in: uniqueIds },
    active: true,
  }).select('+encryptedAccessToken');

  if (targetPages.length === 0) {
    return {
      statusCode: 400,
      success: false,
      message: 'No active Facebook pages matched your selection.',
    };
  }

  const masterFile = fileByField.get('master') || null;
  const readyTargets: ApiMetaResumableTargetSession[] = [];
  const failedTargets: ApiMetaResumableFailedTarget[] = [];

  await runWithConcurrency(targetPages, 3, async (page) => {
    const pageId = page._id.toString();
    const fileDesc = fileByField.get(`page:${pageId}`) || masterFile;
    if (!fileDesc) return;

    const cleanId = normalizeFacebookPageId(page.fbPageId);
    const linkedId = page.linkedFacebookPageId ? String(page.linkedFacebookPageId) : null;

    if (!page.encryptedAccessToken) {
      failedTargets.push({
        pageConfigId: pageId,
        pageName: page.name,
        fbPageId: cleanId,
        pageUrl: page.pageUrl,
        linkedFacebookPageId: linkedId,
        error: 'Page Access Token is missing. Update this page token in Connected Pages.',
      });
      return;
    }

    try {
      const token = decryptFacebookToken(page.encryptedAccessToken);
      const endpoint = `https://graph-video.facebook.com/${FACEBOOK_GRAPH_API_VERSION}/${encodeURIComponent(cleanId)}/videos`;
      const body = new URLSearchParams({
        access_token: token,
        upload_phase: 'start',
        file_size: String(fileDesc.size),
      }).toString();

      const { res, text } = await fetchMetaGraphWithRetry(
        () =>
          fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
            body,
            signal: AbortSignal.timeout(30000),
          }),
        { maxRetries: 3 },
      );
      if (!res.ok) {
        const errMsg = formatGraphError(res.status, text);
        if (!isRetryableMetaGraphError(res.status, text)) {
          page.lastStatus = 'error';
          page.lastError = errMsg;
          page.lastCheckedAt = new Date();
          await page.save().catch(() => null);
        }
        failedTargets.push({
          pageConfigId: pageId,
          pageName: page.name,
          fbPageId: cleanId,
          pageUrl: page.pageUrl,
          linkedFacebookPageId: linkedId,
          error: errMsg,
        });
        return;
      }

      const json = JSON.parse(text) as {
        upload_session_id?: string;
        video_id?: string;
        start_offset?: string | number;
        end_offset?: string | number;
      };
      const uploadSessionId = String(json.upload_session_id || '').trim();
      const videoId = String(json.video_id || '').trim();
      if (!uploadSessionId || !videoId) {
        failedTargets.push({
          pageConfigId: pageId,
          pageName: page.name,
          fbPageId: cleanId,
          pageUrl: page.pageUrl,
          linkedFacebookPageId: linkedId,
          error: 'Meta Graph API did not return an upload session ID.',
        });
        return;
      }

      const startOffset = Number(json.start_offset ?? 0);
      const rawEnd = Number(json.end_offset ?? fileDesc.size);
      const endOffset = Number.isFinite(rawEnd) && rawEnd > startOffset ? rawEnd : fileDesc.size;

      readyTargets.push({
        field: fileDesc.field,
        pageConfigId: pageId,
        pageName: page.name,
        fbPageId: cleanId,
        pageUrl: page.pageUrl,
        linkedFacebookPageId: linkedId,
        uploadSessionId,
        videoId,
        fileName: fileDesc.name,
        fileSize: fileDesc.size,
        startOffset: Number.isFinite(startOffset) && startOffset >= 0 ? startOffset : 0,
        endOffset,
      });
    } catch (err: any) {
      failedTargets.push({
        pageConfigId: pageId,
        pageName: page.name,
        fbPageId: cleanId,
        pageUrl: page.pageUrl,
        linkedFacebookPageId: linkedId,
        error: err?.message || 'Unable to start Meta resumable upload session.',
      });
    }
  });

  if (readyTargets.length === 0) {
    return {
      statusCode: 400,
      success: false,
      message: failedTargets[0]?.error || 'Could not initialize Facebook video upload sessions.',
      data: {
        readyTargets: [],
        failedTargets,
        maxChunkBytes: MAX_API_META_CHUNK_BYTES,
      },
    };
  }

  return {
    statusCode: 200,
    success: true,
    data: {
      readyTargets,
      failedTargets,
      maxChunkBytes: MAX_API_META_CHUNK_BYTES,
    },
  };
}

export async function transferMetaResumableChunkService(params: {
  targets: ApiMetaResumableTargetSession[];
  offset: number;
  chunkBytes: Buffer;
}): Promise<{
  statusCode: number;
  success: boolean;
  message?: string;
  data?: {
    updatedTargets: ApiMetaResumableTargetSession[];
    failedTargets: ApiMetaResumableFailedTarget[];
  };
}> {
  if (!Number.isInteger(params.offset) || params.offset < 0) {
    return { statusCode: 400, success: false, message: 'Invalid chunk offset.' };
  }
  if (!params.chunkBytes || params.chunkBytes.length === 0) {
    return { statusCode: 400, success: false, message: 'Upload chunk body is empty.' };
  }
  if (params.chunkBytes.length > MAX_API_META_CHUNK_BYTES + 262144) {
    return { statusCode: 413, success: false, message: 'Upload chunk exceeds maximum safe size.' };
  }
  if (!Array.isArray(params.targets) || params.targets.length === 0) {
    return { statusCode: 400, success: false, message: 'Missing upload target metadata.' };
  }

  const pageIds = Array.from(
    new Set(params.targets.map((t) => t.pageConfigId).filter((id) => mongoose.Types.ObjectId.isValid(id))),
  );
  const docs = await FacebookPublisherPageModel.find({ _id: { $in: pageIds } }).select(
    '+encryptedAccessToken',
  );
  const docById = new Map(docs.map((d) => [d._id.toString(), d]));

  const updatedTargets: ApiMetaResumableTargetSession[] = [];
  const failedTargets: ApiMetaResumableFailedTarget[] = [];

  const sharedChunkBlob = new Blob([new Uint8Array(params.chunkBytes)], {
    type: 'application/octet-stream',
  });

  const chunkEnd = params.offset + params.chunkBytes.length;

  await runWithConcurrency(params.targets, 6, async (target) => {
    const doc = docById.get(target.pageConfigId);
    const resolvedPageName = doc?.name || target.pageName || target.fbPageId;
    const resolvedPageUrl = doc?.pageUrl || target.pageUrl || '';
    const resolvedLinkedId = doc?.linkedFacebookPageId
      ? String(doc.linkedFacebookPageId)
      : target.linkedFacebookPageId || null;

    if (!doc || !doc.encryptedAccessToken) {
      failedTargets.push({
        pageConfigId: target.pageConfigId,
        pageName: resolvedPageName,
        fbPageId: target.fbPageId,
        pageUrl: resolvedPageUrl,
        linkedFacebookPageId: resolvedLinkedId,
        error: 'Page configuration or Access Token no longer available.',
      });
      return;
    }

    let cursorStart = Number(target.startOffset || 0);
    let cursorEnd = Number(target.endOffset || 0);
    const isComplete = () =>
      (target.fileSize > 0 && cursorStart >= target.fileSize) ||
      (cursorEnd > 0 && cursorStart >= cursorEnd);

    if (isComplete() || cursorStart >= chunkEnd) {
      updatedTargets.push({
        ...target,
        pageName: resolvedPageName,
        pageUrl: resolvedPageUrl,
        linkedFacebookPageId: resolvedLinkedId,
      });
      return;
    }

    try {
      const token = decryptFacebookToken(doc.encryptedAccessToken);
      const endpoint = `https://graph-video.facebook.com/${FACEBOOK_GRAPH_API_VERSION}/${encodeURIComponent(target.fbPageId)}/videos`;
      const loopStartedAt = Date.now();
      const TRANSFER_TIME_BUDGET_MS = 48000;
      let completedSubChunks = 0;
      let stalled = 0;

      // Loop internally over Meta's requested [start_offset, end_offset] windows inside this
      // single buffered chunk so small Meta windows never trigger slow extra browser round-trips.
      // Yield early after at least 1 completed sub-chunk if the 48s budget elapses so the browser
      // receives live offset progress instead of hanging until xhr.ontimeout.
      while (!isComplete() && cursorStart >= params.offset && cursorStart < chunkEnd) {
        if (completedSubChunks >= 1 && Date.now() - loopStartedAt >= TRANSFER_TIME_BUDGET_MS) {
          break;
        }
        const relStart = cursorStart - params.offset;
        const maxSliceEnd = cursorEnd > cursorStart ? Math.min(chunkEnd, cursorEnd) : chunkEnd;
        const relEnd = maxSliceEnd - params.offset;
        if (relEnd <= relStart) break;

        const subBlob =
          relStart === 0 && relEnd === params.chunkBytes.length
            ? sharedChunkBlob
            : new Blob([new Uint8Array(params.chunkBytes.subarray(relStart, relEnd))], {
                type: 'application/octet-stream',
              });
        const sendOffset = cursorStart;
        const expectedNext = sendOffset + (relEnd - relStart);
        const remainingBudgetMs = TRANSFER_TIME_BUDGET_MS - (Date.now() - loopStartedAt);
        const perAttemptTimeoutMs = Math.max(15000, Math.min(45000, remainingBudgetMs + 15000));
        const allowedRetries = remainingBudgetMs > 18000 ? 2 : 1;

        const { res, text } = await fetchMetaGraphWithRetry(
          () => {
            const form = new FormData();
            form.append('access_token', token);
            form.append('upload_phase', 'transfer');
            form.append('upload_session_id', target.uploadSessionId);
            form.append('start_offset', String(sendOffset));
            form.append('video_file_chunk', subBlob, 'chunk.bin');
            return fetch(endpoint, {
              method: 'POST',
              body: form,
              signal: AbortSignal.timeout(perAttemptTimeoutMs),
            });
          },
          { maxRetries: allowedRetries },
        );
        if (!res.ok) {
          // If we already advanced at least one sub-chunk, return current offset cleanly
          // so the browser can retry from the exact Meta position instead of dropping the page.
          if (completedSubChunks >= 1 && (res.status === 408 || res.status >= 500 || res.status === 429)) {
            break;
          }
          failedTargets.push({
            pageConfigId: target.pageConfigId,
            pageName: resolvedPageName,
            fbPageId: target.fbPageId,
            pageUrl: resolvedPageUrl,
            linkedFacebookPageId: resolvedLinkedId,
            error: formatGraphError(res.status, text),
          });
          return;
        }

        const json = JSON.parse(text) as { start_offset?: string | number; end_offset?: string | number };
        const parsedStart = json.start_offset !== undefined ? Number(json.start_offset) : NaN;
        const parsedEnd = json.end_offset !== undefined ? Number(json.end_offset) : NaN;
        const nextStart = Number.isFinite(parsedStart) ? parsedStart : expectedNext;
        const nextEnd =
          Number.isFinite(parsedEnd) && parsedEnd >= nextStart ? parsedEnd : target.fileSize;

        if (nextStart <= sendOffset) {
          stalled += 1;
          if (stalled >= 2) break;
        } else {
          stalled = 0;
          completedSubChunks += 1;
        }
        cursorStart = nextStart;
        cursorEnd = nextEnd;
      }

      updatedTargets.push({
        ...target,
        pageName: resolvedPageName,
        pageUrl: resolvedPageUrl,
        linkedFacebookPageId: resolvedLinkedId,
        startOffset: cursorStart,
        endOffset: cursorEnd,
      });
    } catch (err: any) {
      failedTargets.push({
        pageConfigId: target.pageConfigId,
        pageName: resolvedPageName,
        fbPageId: target.fbPageId,
        pageUrl: resolvedPageUrl,
        linkedFacebookPageId: resolvedLinkedId,
        error: err?.message || 'Chunk transfer to Facebook failed.',
      });
    }
  });

  if (updatedTargets.length === 0) {
    return {
      statusCode: 400,
      success: false,
      message: failedTargets[0]?.error || 'All Facebook upload targets failed during transfer.',
      data: { updatedTargets: [], failedTargets },
    };
  }

  return {
    statusCode: 200,
    success: true,
    data: { updatedTargets, failedTargets },
  };
}

export async function finalizeMetaResumableBroadcastService(params: {
  pageConfigIds: string[];
  pageVideoUrls?: Record<string, string>;
  readyTargets: ApiMetaResumableTargetSession[];
  failedTargets: ApiMetaResumableFailedTarget[];
  title: string;
  description: string;
  category: string;
  status: 'publish' | 'draft';
  autoSubmit: boolean;
  sourceMode: 'upload' | 'per-page';
  creditUser: {
    _id: mongoose.Types.ObjectId;
    name: string;
    role: UserRole;
    departmentId?: mongoose.Types.ObjectId | null;
  };
  ipAddress?: string;
  userAgent?: string;
}): Promise<IFacebookVideoPublishResult[]> {
  const uniqueIds = Array.from(new Set(params.pageConfigIds)).filter((id) =>
    mongoose.Types.ObjectId.isValid(id),
  );
  const docs = await FacebookPublisherPageModel.find({ _id: { $in: uniqueIds } }).select(
    '+encryptedAccessToken',
  );
  const docById = new Map(docs.map((d) => [d._id.toString(), d]));
  const readyByPage = new Map(params.readyTargets.map((t) => [t.pageConfigId, t]));
  const failedByPage = new Map(params.failedTargets.map((t) => [t.pageConfigId, t]));
  const pageUrls = params.pageVideoUrls || {};

  return runWithConcurrency(docs, VIDEO_BROADCAST_CONCURRENCY, async (page) => {
    const pageId = page._id.toString();
    const ready = readyByPage.get(pageId);
    const preFailed = failedByPage.get(pageId);
    const customUrl = typeof pageUrls[pageId] === 'string' ? pageUrls[pageId].trim() : '';

    const item: IFacebookVideoPublishResult = {
      pageConfigId: pageId,
      pageName: page.name,
      fbPageId: page.fbPageId,
      pageUrl: page.pageUrl,
      publishSuccess: false,
      fbVideoId: null,
      publishedUrl: null,
      fbStatus: null,
      publishError: null,
      logoApplied: false,
      usedCustomPageVideo: params.sourceMode === 'per-page',
      autoSubmitAttempted: false,
      submitSuccess: false,
      submissionId: null,
      linkedFacebookPageId: page.linkedFacebookPageId ? String(page.linkedFacebookPageId) : null,
      submitMessage: null,
    };

    if (!ready && !customUrl) {
      item.publishError = preFailed?.error || 'Video upload did not complete for this page.';
      return item;
    }

    if (!ready && customUrl) {
      try {
        const urlOutcome = await publishVideoToSingleFacebookPage(page, {
          title: params.title.trim(),
          description: params.description,
          videoUrl: customUrl,
          status: params.status,
        });
        if (!urlOutcome.success || !urlOutcome.publishedUrl) {
          item.publishError = urlOutcome.error || 'Failed to publish video URL to Facebook.';
          return item;
        }
        item.publishSuccess = true;
        item.fbVideoId = urlOutcome.fbVideoId || null;
        item.publishedUrl = urlOutcome.publishedUrl;
        item.fbStatus = urlOutcome.fbStatus || params.status;
        page.lastStatus = 'connected';
        page.lastError = null;
        page.lastCheckedAt = new Date();
        await page.save().catch(() => null);
        if (params.autoSubmit && params.status === 'publish') {
          item.autoSubmitAttempted = true;
          try {
            const sub = await autoSubmitPublishedVideo({
              pageConfig: page,
              title: params.title.trim(),
              publishedUrl: urlOutcome.publishedUrl,
              category: params.category,
              creditUser: params.creditUser,
              ipAddress: params.ipAddress,
              userAgent: params.userAgent,
            });
            item.submitSuccess = sub.submitSuccess;
            item.submissionId = sub.submissionId || null;
            item.linkedFacebookPageId = sub.linkedFacebookPageId || item.linkedFacebookPageId;
            item.submitMessage = sub.submitMessage;
          } catch (subErr: any) {
            item.submitSuccess = false;
            item.submitMessage =
              subErr?.message || 'Posted to Facebook, but auto-submit failed';
          }
        }
      } catch (err: any) {
        item.publishError = err?.message || 'Failed to publish video URL to Facebook.';
      }
      return item;
    }

    if (!ready) {
      item.publishError = preFailed?.error || 'Video upload did not complete for this page.';
      return item;
    }

    try {
      const doc = docById.get(pageId);
      if (!doc?.encryptedAccessToken) {
        item.publishError = 'Page Access Token is missing.';
        return item;
      }

      const token = decryptFacebookToken(doc.encryptedAccessToken);
      const cleanId = normalizeFacebookPageId(doc.fbPageId);
      const endpoint = `https://graph-video.facebook.com/${FACEBOOK_GRAPH_API_VERSION}/${encodeURIComponent(cleanId)}/videos`;
      const finishParams = new URLSearchParams({
        access_token: token,
        upload_phase: 'finish',
        upload_session_id: ready.uploadSessionId,
        title: params.title.trim(),
      });
      if (params.description.trim()) {
        finishParams.set('description', params.description.trim());
      }
      if (params.status === 'draft') {
        finishParams.set('published', 'false');
        finishParams.set('unpublished_content_type', 'DRAFT');
      } else {
        finishParams.set('published', 'true');
      }

      const encodedFinishBody = finishParams.toString();
      const { res, text } = await fetchMetaGraphWithRetry(
        () =>
          fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
            body: encodedFinishBody,
            signal: AbortSignal.timeout(60000),
          }),
        { maxRetries: 3 },
      );
      if (!res.ok) {
        const errMsg = formatGraphError(res.status, text);
        item.publishError = errMsg;
        if (!isRetryableMetaGraphError(res.status, text)) {
          doc.lastStatus = 'error';
          doc.lastError = errMsg;
          doc.lastCheckedAt = new Date();
          await doc.save().catch(() => null);
        }
        return item;
      }

      let finishJson: { success?: boolean; id?: string } = {};
      try {
        finishJson = JSON.parse(text) as { success?: boolean; id?: string };
      } catch {
        finishJson = {};
      }
      if (finishJson.success === false) {
        const errMsg = 'Meta Graph API rejected the video during finalization (success: false).';
        item.publishError = errMsg;
        doc.lastStatus = 'error';
        doc.lastError = errMsg;
        doc.lastCheckedAt = new Date();
        await doc.save().catch(() => null);
        return item;
      }

      const fbVideoId = finishJson.id ? String(finishJson.id) : ready.videoId;
      if (!fbVideoId) {
        item.publishError = 'Meta Graph API finalized the upload without returning a video ID.';
        return item;
      }
      const statusCheck = await fetchVideoStatusAndPermalink(fbVideoId, token, {
        expectPublished: params.status === 'publish',
        maxPolls: 3,
        delayMs: 2500,
      });
      if (statusCheck.state === 'error' || statusCheck.state === 'unpublished') {
        const errMsg = statusCheck.error || 'Facebook rejected or hid this video after upload.';
        item.fbVideoId = fbVideoId;
        item.publishError = errMsg;
        doc.lastStatus = 'error';
        doc.lastError = errMsg;
        doc.lastCheckedAt = new Date();
        await doc.save().catch(() => null);
        return item;
      }

      const publishedUrl = buildFacebookVideoUrl(cleanId, fbVideoId, statusCheck.permalinkUrl);

      item.publishSuccess = true;
      item.fbVideoId = fbVideoId;
      item.publishedUrl = publishedUrl;
      item.fbStatus = params.status;

      const processingNote =
        statusCheck.state === 'processing'
          ? ' (Facebook is still processing — link may take 1–5 min to appear)'
          : '';

      doc.lastStatus = 'connected';
      doc.lastError = null;
      doc.lastCheckedAt = new Date();
      await doc.save().catch(() => null);

      if (params.autoSubmit && params.status === 'publish') {
        item.autoSubmitAttempted = true;
        try {
          const submitOutcome = await autoSubmitPublishedVideo({
            pageConfig: doc,
            title: params.title.trim(),
            publishedUrl,
            category: params.category,
            creditUser: params.creditUser,
            ipAddress: params.ipAddress,
            userAgent: params.userAgent,
          });
          item.submitSuccess = submitOutcome.submitSuccess;
          item.submissionId = submitOutcome.submissionId || null;
          item.linkedFacebookPageId = submitOutcome.linkedFacebookPageId || item.linkedFacebookPageId;
          item.submitMessage = `${submitOutcome.submitMessage}${processingNote}`;
        } catch (subErr: any) {
          item.submitSuccess = false;
          item.submitMessage = `${subErr?.message || 'Posted to Facebook, but auto-submit failed'}${processingNote}`;
        }
      } else if (processingNote) {
        item.submitMessage = `Uploaded to Facebook${processingNote}`;
      }
    } catch (err: any) {
      item.publishError = err?.message || 'Failed finalizing video on Facebook.';
    }

    return item;
  });
}
