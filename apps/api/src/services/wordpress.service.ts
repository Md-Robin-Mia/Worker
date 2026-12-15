import crypto from 'node:crypto';
import mongoose from 'mongoose';
import {
  ActivityAction,
  IWordPressSitePublishResult,
  NotificationType,
  SubmissionStatus,
  UserRole,
  assertSafeExternalImageUrl,
  buildWordPressBasicAuthHeader,
  formatPostContentToWordPressHtml,
  matchNewspaperByUrl,
  normalizeUrl,
  normalizeWordPressSiteUrl,
  resolveWordPressCategoryMatch,
  type WordPressCategoryLike,
} from '@newswork/shared';
import { ENV } from '../config/env';
import { NewspaperModel } from '../models/Newspaper';
import { NewsSubmissionModel } from '../models/NewsSubmission';
import { WordPressSiteModel, type IWordPressSiteDocument } from '../models/WordPressSite';
import { logActivity } from './activity.service';
import { notifySuperAdminsAndManagers } from './notification.service';

const REQUEST_TIMEOUT_MS = 15000;
const PUBLISH_CONCURRENCY = 5;

let ephemeralSecretBytes: Buffer | null = null;

function resolveEncryptionKeyBytes(secretOverride?: string): Buffer {
  const configured = (secretOverride || process.env.WP_ENCRYPTION_KEY || ENV.JWT_SECRET || '').trim();
  if (configured) {
    return crypto.createHash('sha256').update(configured).digest();
  }
  if (!ephemeralSecretBytes) {
    ephemeralSecretBytes = crypto.randomBytes(32);
  }
  return ephemeralSecretBytes;
}

export function encryptWordPressSecret(plaintext: string, secretOverride?: string): string {
  const key = resolveEncryptionKeyBytes(secretOverride);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptWordPressSecret(payload: string, secretOverride?: string): string {
  const parts = payload.split(':');
  if (parts.length !== 4 || parts[0] !== 'v1') {
    throw new Error('Unsupported encrypted credential format');
  }
  const key = resolveEncryptionKeyBytes(secretOverride);
  const iv = Buffer.from(parts[1], 'base64');
  const tag = Buffer.from(parts[2], 'base64');
  const ciphertext = Buffer.from(parts[3], 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}

export async function runWithConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;
  const limit = Math.max(1, Math.min(concurrency, items.length || 1));

  const runners = Array.from({ length: limit }, async () => {
    while (true) {
      const idx = cursor++;
      if (idx >= items.length) break;
      results[idx] = await worker(items[idx], idx);
    }
  });

  await Promise.all(runners);
  return results;
}

function formatWpApiError(status: number, bodyText: string): string {
  try {
    const parsed = JSON.parse(bodyText);
    if (parsed?.message) {
      return `WP ${status}: ${String(parsed.message)}`;
    }
  } catch {
    // Not JSON error response
  }
  if (status === 401 || status === 403) {
    return `Authentication failed (HTTP ${status}). Verify WordPress username and Application Password.`;
  }
  if (status === 404) {
    return 'WordPress REST API (/wp-json/wp/v2) was not found. Enable permalinks and REST API.';
  }
  return `WordPress returned HTTP ${status}`;
}

async function fetchWordPressJson<T>(
  url: string,
  authHeader: string,
  init: RequestInit = {},
): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: authHeader,
      Accept: 'application/json',
      ...(init.headers || {}),
    },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  const text = await res.text();
  if (!res.ok) {
    throw new Error(formatWpApiError(res.status, text));
  }

  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error('WordPress endpoint returned non-JSON response');
  }
}

export async function testWordPressConnection(site: {
  siteUrl: string;
  username: string;
  appPassword: string;
}): Promise<{
  connected: boolean;
  wpUser?: { id?: number; name?: string; slug?: string };
  categoryCount: number;
  error?: string;
}> {
  const safeBaseUrl = normalizeWordPressSiteUrl(site.siteUrl);
  const authHeader = buildWordPressBasicAuthHeader(site.username, site.appPassword);

  try {
    const user = await fetchWordPressJson<{ id?: number; name?: string; slug?: string }>(
      `${safeBaseUrl}/wp-json/wp/v2/users/me?context=edit`,
      authHeader,
      { method: 'GET' },
    );

    let categoryCount = 0;
    try {
      const categories = await fetchWordPressJson<WordPressCategoryLike[]>(
        `${safeBaseUrl}/wp-json/wp/v2/categories?per_page=100`,
        authHeader,
        { method: 'GET' },
      );
      if (Array.isArray(categories)) categoryCount = categories.length;
    } catch {
      // Categories count is informational
    }

    return {
      connected: true,
      wpUser: user,
      categoryCount,
    };
  } catch (err: any) {
    return {
      connected: false,
      categoryCount: 0,
      error: err?.message || 'Unable to reach WordPress REST API',
    };
  }
}

async function uploadFeaturedMediaToWordPress(
  safeBaseUrl: string,
  authHeader: string,
  imageUrl: string,
  title: string,
): Promise<number | null> {
  const validatedImageUrl = assertSafeExternalImageUrl(imageUrl);
  const imgRes = await fetch(validatedImageUrl, {
    headers: { Accept: 'image/*' },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!imgRes.ok) {
    return null;
  }

  const contentType = imgRes.headers.get('content-type') || 'image/jpeg';
  if (!contentType.startsWith('image/')) {
    return null;
  }

  const buffer = await imgRes.arrayBuffer();
  if (buffer.byteLength === 0 || buffer.byteLength > 10 * 1024 * 1024) {
    return null;
  }

  const ext = contentType.split('/')[1]?.split(';')[0]?.replace(/[^a-z0-9]/gi, '') || 'jpg';
  const safeFilename =
    `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'news-cover'}.${ext}`;

  const uploadRes = await fetch(`${safeBaseUrl}/wp-json/wp/v2/media`, {
    method: 'POST',
    headers: {
      Authorization: authHeader,
      'Content-Type': contentType,
      'Content-Disposition': `attachment; filename="${safeFilename}"`,
    },
    body: Buffer.from(buffer),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (!uploadRes.ok) return null;
  const mediaJson = (await uploadRes.json().catch(() => null)) as { id?: number } | null;
  return typeof mediaJson?.id === 'number' ? mediaJson.id : null;
}

async function resolveWordPressTagIds(
  safeBaseUrl: string,
  authHeader: string,
  tags: string[],
): Promise<number[]> {
  const tagIds: number[] = [];
  for (const rawTag of tags.slice(0, 10)) {
    const tag = rawTag.trim();
    if (!tag) continue;
    try {
      const existing = await fetchWordPressJson<Array<{ id: number; name: string }>>(
        `${safeBaseUrl}/wp-json/wp/v2/tags?search=${encodeURIComponent(tag)}&per_page=10`,
        authHeader,
        { method: 'GET' },
      );
      const exact = existing.find((t) => t.name.toLowerCase() === tag.toLowerCase());
      if (exact) {
        tagIds.push(exact.id);
        continue;
      }
      const created = await fetchWordPressJson<{ id: number }>(
        `${safeBaseUrl}/wp-json/wp/v2/tags`,
        authHeader,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: tag }),
        },
      );
      if (created?.id) tagIds.push(created.id);
    } catch {
      // Tag creation is optional; continue publishing post
    }
  }
  return tagIds;
}

export async function publishToSingleWordPressSite(
  site: IWordPressSiteDocument,
  payload: {
    title: string;
    content: string;
    category: string;
    tags?: string[];
    featuredImageUrl?: string;
    status: 'publish' | 'draft';
  },
): Promise<{
  success: boolean;
  wpPostId?: number;
  publishedUrl?: string;
  wpStatus?: string;
  publishedAt?: string;
  error?: string;
}> {
  const safeBaseUrl = normalizeWordPressSiteUrl(site.siteUrl);
  const appPassword = decryptWordPressSecret(site.encryptedAppPassword);
  const authHeader = buildWordPressBasicAuthHeader(site.username, appPassword);
  const htmlContent = formatPostContentToWordPressHtml(payload.content);

  let categoryId: number | null = null;
  try {
    const categories = await fetchWordPressJson<WordPressCategoryLike[]>(
      `${safeBaseUrl}/wp-json/wp/v2/categories?per_page=100`,
      authHeader,
      { method: 'GET' },
    );
    categoryId = resolveWordPressCategoryMatch(payload.category, categories);
  } catch {
    // Fall back to site's default WordPress category
  }

  let featuredMediaId: number | null = null;
  if (payload.featuredImageUrl?.trim()) {
    try {
      featuredMediaId = await uploadFeaturedMediaToWordPress(
        safeBaseUrl,
        authHeader,
        payload.featuredImageUrl.trim(),
        payload.title,
      );
    } catch {
      // Do not fail publishing if remote image upload is blocked
    }
  }

  let tagIds: number[] = [];
  if (Array.isArray(payload.tags) && payload.tags.length > 0) {
    tagIds = await resolveWordPressTagIds(safeBaseUrl, authHeader, payload.tags);
  }

  const wpBody: Record<string, unknown> = {
    title: payload.title.trim(),
    content: htmlContent,
    status: payload.status || site.defaultStatus || 'publish',
  };
  if (categoryId) wpBody.categories = [categoryId];
  if (featuredMediaId) wpBody.featured_media = featuredMediaId;
  if (tagIds.length > 0) wpBody.tags = tagIds;

  const createdPost = await fetchWordPressJson<{
    id?: number;
    link?: string;
    guid?: { rendered?: string };
    status?: string;
    date_gmt?: string;
    date?: string;
  }>(`${safeBaseUrl}/wp-json/wp/v2/posts`, authHeader, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(wpBody),
  });

  const publishedUrl = createdPost.link || createdPost.guid?.rendered || '';
  if (!publishedUrl) {
    throw new Error('WordPress published the post without returning a public URL');
  }

  return {
    success: true,
    wpPostId: createdPost.id,
    publishedUrl,
    wpStatus: createdPost.status || wpBody.status as string,
    publishedAt: createdPost.date_gmt ? `${createdPost.date_gmt}Z` : createdPost.date,
  };
}

async function resolveOrCreateNewspaperForSite(
  site: IWordPressSiteDocument,
  publishedUrl: string,
) {
  if (site.linkedNewspaperId) {
    const linked = await NewspaperModel.findById(site.linkedNewspaperId);
    if (linked && linked.active) return linked;
  }

  const activeNewspapers = await NewspaperModel.find({ active: true }).select('_id name websiteUrl active');
  const matched = matchNewspaperByUrl(
    publishedUrl,
    activeNewspapers.map((n) => ({
      _id: n._id.toString(),
      name: n.name,
      websiteUrl: n.websiteUrl,
    })),
    { siteName: site.name },
  );

  if (matched) {
    const existing = activeNewspapers.find((n) => n._id.toString() === matched._id);
    if (existing) {
      if (!site.linkedNewspaperId) {
        await WordPressSiteModel.findByIdAndUpdate(site._id, {
          linkedNewspaperId: existing._id,
        }).catch(() => null);
      }
      return existing;
    }
  }

  const host = new URL(normalizeWordPressSiteUrl(site.siteUrl)).hostname.replace(/^www\./i, '');
  const candidateNames = [site.name.trim(), `${site.name.trim()} (${host})`];

  for (const name of candidateNames) {
    const duplicateName = await NewspaperModel.findOne({ name });
    if (duplicateName) continue;
    const created = await NewspaperModel.create({
      name,
      websiteUrl: site.siteUrl,
      active: true,
      totalNewsCount: 0,
    });
    await WordPressSiteModel.findByIdAndUpdate(site._id, {
      linkedNewspaperId: created._id,
    }).catch(() => null);
    return created;
  }

  const fallback = await NewspaperModel.findOne({ websiteUrl: site.siteUrl });
  if (fallback) return fallback;

  throw new Error(`Could not resolve or create newspaper portal for ${site.name}`);
}

export async function autoSubmitPublishedArticle(params: {
  site: IWordPressSiteDocument;
  title: string;
  publishedUrl: string;
  category: string;
  publishedAt?: string;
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
  newspaperId?: string;
  submitMessage: string;
}> {
  const normalizedUrl = normalizeUrl(params.publishedUrl);
  const existing = await NewsSubmissionModel.findOne({ normalizedUrl });
  if (existing) {
    return {
      submitSuccess: true,
      submissionId: existing._id.toString(),
      newspaperId: existing.newspaperId.toString(),
      submitMessage: 'Already recorded in NewsWork submissions',
    };
  }

  const newspaper = await resolveOrCreateNewspaperForSite(params.site, params.publishedUrl);
  const publishedDate = params.publishedAt ? new Date(params.publishedAt) : new Date();
  const safePublishedDate = Number.isNaN(publishedDate.getTime()) ? new Date() : publishedDate;

  const submission = await NewsSubmissionModel.create({
    workerId: params.creditUser._id,
    newspaperId: newspaper._id,
    title: params.title.trim(),
    newsUrl: params.publishedUrl,
    normalizedUrl,
    category: params.category,
    publishedAt: safePublishedDate,
    notes: `Auto-published via WordPress Multi-Site (${params.site.name})`,
    status: SubmissionStatus.AUTO_APPROVED,
    submittedAt: new Date(),
    reviewHistory: [
      {
        status: SubmissionStatus.AUTO_APPROVED,
        changedBy: params.creditUser._id,
        reason: 'Auto-approved from WordPress Multi-Site Publisher',
        timestamp: new Date(),
      },
    ],
  });

  await NewspaperModel.findByIdAndUpdate(newspaper._id, { $inc: { totalNewsCount: 1 } });

  await logActivity({
    userId: params.creditUser._id,
    userName: params.creditUser.name,
    userRole: params.creditUser.role,
    action: ActivityAction.SUBMIT_NEWS,
    recordId: submission._id.toString(),
    recordType: 'NewsSubmission',
    metadata: {
      title: params.title,
      newsUrl: params.publishedUrl,
      newspaper: newspaper.name,
      viaWordPressAutoPost: true,
    },
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
  });

  return {
    submitSuccess: true,
    submissionId: submission._id.toString(),
    newspaperId: newspaper._id.toString(),
    submitMessage: `Auto-submitted to ${newspaper.name}`,
  };
}

export async function publishWordPressBroadcast(params: {
  sites: IWordPressSiteDocument[];
  title: string;
  content: string;
  category: string;
  tags?: string[];
  featuredImageUrl?: string;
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
}): Promise<IWordPressSitePublishResult[]> {
  const results = await runWithConcurrency(params.sites, PUBLISH_CONCURRENCY, async (site) => {
    const result: IWordPressSitePublishResult = {
      siteId: site._id.toString(),
      siteName: site.name,
      siteUrl: site.siteUrl,
      publishSuccess: false,
      wpPostId: null,
      publishedUrl: null,
      wpStatus: null,
      publishError: null,
      autoSubmitAttempted: false,
      submitSuccess: false,
      submissionId: null,
      newspaperId: site.linkedNewspaperId ? site.linkedNewspaperId.toString() : null,
      submitMessage: null,
    };

    try {
      const wpRes = await publishToSingleWordPressSite(site, {
        title: params.title,
        content: params.content,
        category: params.category,
        tags: params.tags,
        featuredImageUrl: params.featuredImageUrl,
        status: params.status,
      });

      result.publishSuccess = wpRes.success;
      result.wpPostId = wpRes.wpPostId ?? null;
      result.publishedUrl = wpRes.publishedUrl ?? null;
      result.wpStatus = wpRes.wpStatus ?? params.status;

      await WordPressSiteModel.findByIdAndUpdate(site._id, {
        lastStatus: 'connected',
        lastError: null,
        lastCheckedAt: new Date(),
      }).catch(() => null);

      const shouldAutoSubmit =
        params.autoSubmit &&
        result.publishSuccess &&
        Boolean(result.publishedUrl) &&
        result.wpStatus === 'publish';

      if (shouldAutoSubmit && result.publishedUrl) {
        result.autoSubmitAttempted = true;
        try {
          const submitted = await autoSubmitPublishedArticle({
            site,
            title: params.title,
            publishedUrl: result.publishedUrl,
            category: params.category,
            publishedAt: wpRes.publishedAt,
            creditUser: params.creditUser,
            ipAddress: params.ipAddress,
            userAgent: params.userAgent,
          });
          result.submitSuccess = submitted.submitSuccess;
          result.submissionId = submitted.submissionId ?? null;
          result.newspaperId = submitted.newspaperId ?? result.newspaperId;
          result.submitMessage = submitted.submitMessage;
        } catch (subErr: any) {
          result.submitSuccess = false;
          result.submitMessage = subErr?.message || 'Published to WordPress, but auto-submit failed';
        }
      } else if (params.autoSubmit && result.wpStatus !== 'publish') {
        result.submitMessage = 'Saved as draft on WordPress (not auto-submitted until published)';
      }
    } catch (err: any) {
      const message = err?.message || 'Failed to publish to WordPress site';
      result.publishError = message;
      await WordPressSiteModel.findByIdAndUpdate(site._id, {
        lastStatus: 'error',
        lastError: message,
        lastCheckedAt: new Date(),
      }).catch(() => null);
    }

    return result;
  });

  const submittedCount = results.filter((r) => r.submitSuccess).length;
  if (submittedCount > 0) {
    await notifySuperAdminsAndManagers({
      title: 'WordPress Auto-Post Completed',
      message: `${params.creditUser.name} published "${params.title}" and auto-submitted ${submittedCount} links.`,
      type: NotificationType.NEWS_SUBMITTED,
      link: '/submissions/news',
      departmentId: params.creditUser.departmentId,
    });
  }

  return results;
}
