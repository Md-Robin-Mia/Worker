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
  deduplicateWordPressSitesByUrl,
  extractWordPressBaseFromEndpointUrl,
  extractWordPressCategoryNames,
  extractWpPostSlugFromUrl,
  findRecentDuplicateWordPressPost,
  formatPostContentToWordPressHtml,
  formatWordPressHttpError,
  formatWordPressNetworkError,
  getCanonicalWordPressSiteKey,
  isLikelyWordPressWafBlock,
  isWordPressPostAlreadyDeletedError,
  matchNewspaperByUrl,
  normalizePositiveWpPostId,
  normalizeUrl,
  normalizeWordPressPostTitle,
  normalizeWordPressSiteUrl,
  parseFeaturedImageDataUrl,
  parseRetryAfterMs,
  resolveSafeWordPressRedirectUrl,
  resolveWordPressCategoryMatch,
  type WordPressCategoryLike,
  type WordPressExistingPostLike,
} from '@newswork/shared';
import { ENV } from '../config/env';
import { NewspaperModel } from '../models/Newspaper';
import { NewsSubmissionModel } from '../models/NewsSubmission';
import { WordPressSiteModel, type IWordPressSiteDocument } from '../models/WordPressSite';
import { logActivity } from './activity.service';
import { notifySuperAdminsAndManagers } from './notification.service';

const REQUEST_TIMEOUT_MS = 15000;
const WP_PUBLISH_TIMEOUT_MS = 45000;
const PUBLISH_CONCURRENCY = 4;
const CATEGORY_CACHE_TTL_MS = 10 * 60 * 1000;
const TAG_CACHE_TTL_MS = 30 * 60 * 1000;

interface PreparedFeaturedMedia {
  bytes: Uint8Array;
  contentType: string;
  ext: string;
  imageName?: string;
}

const siteCategoryCache = new Map<string, { expiresAt: number; baseUrl: string; categories: WordPressCategoryLike[] }>();
const siteTagCache = new Map<string, { expiresAt: number; tagIds: Map<string, number> }>();
const siteWorkingAuthCache = new Map<string, string>();

const sitePublishLocks = new Map<
  string,
  Promise<{
    success: boolean;
    wpPostId?: number;
    publishedUrl?: string;
    wpStatus?: string;
    publishedAt?: string;
    error?: string;
  }>
>();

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

const WP_COMPAT_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const WP_REQUEST_USER_AGENT = WP_COMPAT_USER_AGENT;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

function getWpResponseMeta(res: Response) {
  return {
    server: res.headers.get('server'),
    contentType: res.headers.get('content-type'),
    cfMitigated: res.headers.get('cf-mitigated'),
  };
}

function getWordPressRelayConfig(): { url: string; secret: string; mode: 'auto' | 'always' } | null {
  const rawUrl = (process.env.WP_RELAY_URL || '').trim();
  const secret = (process.env.WP_RELAY_SECRET || '').trim();
  if (!rawUrl || secret.length < 16) return null;

  try {
    const parsed = new URL(rawUrl);
    const isLocal =
      parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname === '::1';
    if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && isLocal)) {
      return null;
    }

    // Auto-complete root Vercel URLs and trim trailing slashes
    let pathname = parsed.pathname.replace(/\/+$/, '');
    if (!pathname) {
      pathname = '/api/internal/wp-relay';
    }
    parsed.pathname = pathname;

    const mode = (process.env.WP_RELAY_MODE || '').trim().toLowerCase() === 'always'
      ? 'always'
      : 'auto';
    return { url: parsed.href, secret, mode };
  } catch {
    return null;
  }
}

async function fetchWordPressViaRelay(
  url: string,
  authHeader?: string,
  init: RequestInit = {},
  timeoutMs = REQUEST_TIMEOUT_MS,
): Promise<{ res: Response; finalUrl: string }> {
  const relay = getWordPressRelayConfig();
  if (!relay) {
    throw new Error('WordPress relay is not configured');
  }

  const method = String(init.method || 'GET').toUpperCase();
  const headers: Record<string, string> = {
    Accept: 'application/json, text/plain;q=0.9, */*;q=0.8',
    'Accept-Language': 'en-US,en;q=0.9',
    ...((init.headers as Record<string, string>) || {}),
  };
  if (authHeader) {
    headers.Authorization = authHeader;
  }

  const relayPayload: Record<string, unknown> = {
    url,
    method,
    headers,
    timeoutMs,
  };

  if (method !== 'GET' && method !== 'HEAD' && init.body != null) {
    if (typeof init.body === 'string') {
      relayPayload.body = init.body;
    } else if (init.body instanceof Uint8Array || Buffer.isBuffer(init.body)) {
      relayPayload.bodyBase64 = Buffer.from(init.body).toString('base64');
    } else if (init.body instanceof ArrayBuffer) {
      relayPayload.bodyBase64 = Buffer.from(init.body).toString('base64');
    }
  }

  const relayRes = await fetch(relay.url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-wp-relay-secret': relay.secret,
    },
    body: JSON.stringify(relayPayload),
    signal: AbortSignal.timeout(timeoutMs + 5000),
  });

  const data = (await relayRes.json().catch(() => null)) as {
    success?: boolean;
    ok?: boolean;
    status?: number;
    statusText?: string;
    finalUrl?: string;
    headers?: Record<string, string>;
    body?: string;
    networkError?: boolean;
    name?: string;
    message?: string;
    causeCode?: string;
    causeMessage?: string;
  } | null;

  if (!data || !data.success || typeof data.status !== 'number') {
    if (data?.networkError) {
      const err = new Error(data.message || 'fetch failed') as Error & {
        name: string;
        cause?: { code?: string; message?: string };
      };
      err.name = data.name || 'Error';
      err.cause = { code: data.causeCode, message: data.causeMessage };
      throw err;
    }
    if (relayRes.status === 404) {
      const parsedRelay = new URL(relay.url);
      throw new Error(
        `WordPress relay failed (HTTP 404 at ${parsedRelay.origin}${parsedRelay.pathname}). Deploy latest apps/web to Vercel and point WP_RELAY_URL to https://<your-vercel-domain>/api/internal/wp-relay.`,
      );
    }
    throw new Error(data?.message || `WordPress relay failed (HTTP ${relayRes.status})`);
  }

  const resHeaders = new Headers();
  if (data.headers) {
    for (const [key, value] of Object.entries(data.headers)) {
      if (typeof value === 'string' && value) {
        resHeaders.set(key, value);
      }
    }
  }

  const responseStatus = data.status;
  const responseBody = responseStatus === 204 || responseStatus === 304 ? null : data.body || '';
  return {
    res: new Response(responseBody, {
      status: responseStatus,
      statusText: data.statusText || '',
      headers: resHeaders,
    }),
    finalUrl: data.finalUrl || url,
  };
}

function formatWpApiError(status: number, bodyText: string, res?: Response): string {
  return formatWordPressHttpError(status, bodyText, res ? getWpResponseMeta(res) : {});
}

async function fetchWordPressWithRedirects(
  url: string,
  authHeader?: string,
  init: RequestInit = {},
  timeoutMs = REQUEST_TIMEOUT_MS,
  userAgent = WP_REQUEST_USER_AGENT,
): Promise<{ res: Response; finalUrl: string }> {
  const relay = getWordPressRelayConfig();
  if (relay?.mode === 'always') {
    return fetchWordPressViaRelay(url, authHeader, init, timeoutMs);
  }

  let currentUrl = url;

  for (let hop = 0; hop < 5; hop += 1) {
    const headers: Record<string, string> = {
      Accept: 'application/json, text/plain;q=0.9, */*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.9',
      'User-Agent': userAgent,
      ...((init.headers as Record<string, string>) || {}),
    };
    if (authHeader) {
      headers.Authorization = authHeader;
    }

    const res = await fetch(currentUrl, {
      ...init,
      redirect: 'manual',
      headers,
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (REDIRECT_STATUSES.has(res.status)) {
      const location = res.headers.get('location');
      if (!location) return { res, finalUrl: currentUrl };
      const nextUrl = resolveSafeWordPressRedirectUrl(currentUrl, location);
      if (!nextUrl) {
        throw new Error('WordPress redirected to an external or disallowed URL');
      }
      currentUrl = nextUrl;
      continue;
    }

    return { res, finalUrl: currentUrl };
  }

  throw new Error('Too many redirects from WordPress site');
}

function toRestRouteFallbackUrl(endpointUrl: string): string | null {
  try {
    const parsed = new URL(endpointUrl);
    const marker = '/wp-json';
    const idx = parsed.pathname.toLowerCase().indexOf(marker);
    if (idx === -1) return null;
    const basePath = parsed.pathname.slice(0, idx);
    const routePath = parsed.pathname.slice(idx + marker.length) || '/';
    const next = new URL(`${parsed.origin}${basePath || ''}/`);
    next.searchParams.set('rest_route', routePath);
    parsed.searchParams.forEach((val, key) => next.searchParams.set(key, val));
    return next.href;
  } catch {
    return null;
  }
}

async function fetchWordPressJsonWithMeta<T>(
  url: string,
  authHeader?: string,
  init: RequestInit = {},
  timeoutMs = REQUEST_TIMEOUT_MS,
): Promise<{ data: T; finalUrl: string }> {
  const method = String(init.method || 'GET').toUpperCase();
  const isIdempotent = method === 'GET' || method === 'HEAD';
  const relay = getWordPressRelayConfig();

  let attempt: { res: Response; finalUrl: string };
  try {
    attempt = await fetchWordPressWithRedirects(url, authHeader, init, timeoutMs);
  } catch (err) {
    if (!isIdempotent) {
      throw new Error(formatWordPressNetworkError(err));
    }
    if (relay && relay.mode !== 'always') {
      try {
        attempt = await fetchWordPressViaRelay(url, authHeader, init, timeoutMs);
      } catch (relayErr) {
        throw new Error(formatWordPressNetworkError(relayErr));
      }
    } else {
      try {
        attempt = await fetchWordPressWithRedirects(
          url,
          authHeader,
          {
            ...init,
            headers: {
              ...((init.headers as Record<string, string>) || {}),
              Connection: 'close',
            },
          },
          timeoutMs,
          WP_COMPAT_USER_AGENT,
        );
      } catch (retryErr) {
        throw new Error(formatWordPressNetworkError(retryErr));
      }
    }
  }

  if (attempt.res.status === 404) {
    const restRouteUrl = toRestRouteFallbackUrl(attempt.finalUrl);
    if (restRouteUrl) {
      try {
        attempt = await fetchWordPressWithRedirects(restRouteUrl, authHeader, init, timeoutMs);
      } catch (err) {
        throw new Error(formatWordPressNetworkError(err));
      }
    }
  }

  let text = await attempt.res.text();
  // Respect HTTP 429 rate limits with Retry-After / exponential backoff instead of immediate retry storms
  if (attempt.res.status === 429) {
    const maxRetries = isIdempotent ? 2 : 1;
    for (let retryIdx = 0; retryIdx < maxRetries && attempt.res.status === 429; retryIdx += 1) {
      const waitMs = parseRetryAfterMs(
        attempt.res.headers.get('retry-after'),
        1500 * (retryIdx + 1),
        5000,
      );
      await new Promise((resolve) => setTimeout(resolve, waitMs));
      try {
        attempt = await fetchWordPressWithRedirects(attempt.finalUrl, authHeader, init, timeoutMs);
        text = await attempt.res.text();
      } catch (err) {
        throw new Error(formatWordPressNetworkError(err));
      }
    }
  }

  if (
    !attempt.res.ok &&
    attempt.res.status !== 429 &&
    isLikelyWordPressWafBlock(attempt.res.status, text, getWpResponseMeta(attempt.res))
  ) {
    if (relay && relay.mode !== 'always') {
      try {
        const relayAttempt = await fetchWordPressViaRelay(
          attempt.finalUrl,
          authHeader,
          init,
          timeoutMs,
        );
        const relayText = await relayAttempt.res.text();
        attempt = relayAttempt;
        text = relayText;
      } catch {
        // Fall through to compatibility retries
      }
    }

    if (
      !attempt.res.ok &&
      isLikelyWordPressWafBlock(attempt.res.status, text, getWpResponseMeta(attempt.res))
    ) {
      // Retry once with a standard browser-style User-Agent in case the WAF blocks bot UAs.
      try {
        const uaRetry = await fetchWordPressWithRedirects(
          attempt.finalUrl,
          authHeader,
          init,
          timeoutMs,
          WP_COMPAT_USER_AGENT,
        );
        const uaRetryText = await uaRetry.res.text();
        attempt = uaRetry;
        text = uaRetryText;
      } catch {
        // Keep original WAF response if retry fails at network layer
      }
    }

    if (
      !attempt.res.ok &&
      isLikelyWordPressWafBlock(attempt.res.status, text, getWpResponseMeta(attempt.res))
    ) {
      const restRouteUrl = toRestRouteFallbackUrl(attempt.finalUrl);
      if (restRouteUrl) {
        try {
          const routeRetry = await fetchWordPressWithRedirects(
            restRouteUrl,
            authHeader,
            init,
            timeoutMs,
            WP_COMPAT_USER_AGENT,
          );
          const routeRetryText = await routeRetry.res.text();
          if (
            routeRetry.res.ok ||
            !isLikelyWordPressWafBlock(routeRetry.res.status, routeRetryText, getWpResponseMeta(routeRetry.res))
          ) {
            attempt = routeRetry;
            text = routeRetryText;
          }
        } catch {
          // Preserve original error
        }
      }
    }
  }

  if (!attempt.res.ok) {
    throw new Error(formatWpApiError(attempt.res.status, text, attempt.res));
  }

  try {
    return {
      data: JSON.parse(text) as T,
      finalUrl: attempt.finalUrl,
    };
  } catch {
    throw new Error('WordPress endpoint returned non-JSON response');
  }
}

async function fetchWordPressJson<T>(
  url: string,
  authHeader?: string,
  init: RequestInit = {},
  timeoutMs = REQUEST_TIMEOUT_MS,
): Promise<T> {
  const { data } = await fetchWordPressJsonWithMeta<T>(url, authHeader, init, timeoutMs);
  return data;
}

async function fetchWordPressCategoriesFromEndpoint(
  baseUrl: string,
  authHeader?: string,
): Promise<{ categories: string[]; resolvedSiteUrl: string }> {
  const page1Res = await fetchWordPressJsonWithMeta<WordPressCategoryLike[]>(
    `${baseUrl}/wp-json/wp/v2/categories?per_page=100&page=1`,
    authHeader,
    { method: 'GET' },
  );
  const resolvedSiteUrl =
    extractWordPressBaseFromEndpointUrl(page1Res.finalUrl) || baseUrl;
  const rawCategories: WordPressCategoryLike[] = Array.isArray(page1Res.data)
    ? [...page1Res.data]
    : [];

  if (rawCategories.length === 100) {
    const page2 = await fetchWordPressJson<WordPressCategoryLike[]>(
      `${resolvedSiteUrl}/wp-json/wp/v2/categories?per_page=100&page=2`,
      authHeader,
      { method: 'GET' },
    ).catch(() => []);
    if (Array.isArray(page2) && page2.length > 0) {
      rawCategories.push(...page2);
    }
  }

  return {
    categories: extractWordPressCategoryNames(rawCategories),
    resolvedSiteUrl,
  };
}

export async function fetchWordPressSiteCategories(site: {
  siteUrl: string;
  username?: string;
  appPassword?: string;
}): Promise<{
  success: boolean;
  categories: string[];
  resolvedSiteUrl?: string;
  error?: string;
}> {
  const safeBaseUrl = normalizeWordPressSiteUrl(site.siteUrl);
  // WordPress categories are normally public — try unauthenticated first (1 request instead of 3)
  // to avoid tripping Hostinger/LiteSpeed HTTP 429 rate limits and auth-header WAF rules.
  const candidateAuthHeaders: Array<string | undefined> = [undefined];

  if (site.username && site.appPassword) {
    const compactPassword = site.appPassword.replace(/\s+/g, '');
    candidateAuthHeaders.push(buildWordPressBasicAuthHeader(site.username, site.appPassword));
    if (compactPassword && compactPassword !== site.appPassword.trim()) {
      candidateAuthHeaders.push(buildWordPressBasicAuthHeader(site.username, compactPassword));
    }
  }

  let lastError = 'Unable to fetch categories from WordPress site';
  for (const authHeader of candidateAuthHeaders) {
    try {
      const result = await fetchWordPressCategoriesFromEndpoint(safeBaseUrl, authHeader);
      return {
        success: true,
        categories: result.categories,
        resolvedSiteUrl: result.resolvedSiteUrl,
      };
    } catch (err: any) {
      lastError = err?.message || lastError;
      // Don't multiply traffic on rate-limit or network failures; only retry with auth when auth might help
      if (authHeader === undefined && !/401|403|not allowed|logged in/i.test(lastError)) {
        break;
      }
    }
  }

  return {
    success: false,
    categories: [],
    error: lastError,
  };
}

export async function testWordPressConnection(site: {
  siteUrl: string;
  username: string;
  appPassword: string;
}): Promise<{
  connected: boolean;
  wpUser?: { id?: number; name?: string; slug?: string };
  categoryCount: number;
  categories: string[];
  resolvedSiteUrl?: string;
  error?: string;
}> {
  const safeBaseUrl = normalizeWordPressSiteUrl(site.siteUrl);
  const compactPassword = site.appPassword.replace(/\s+/g, '');
  const candidateAuthHeaders = [
    buildWordPressBasicAuthHeader(site.username, site.appPassword),
    ...(compactPassword && compactPassword !== site.appPassword.trim()
      ? [buildWordPressBasicAuthHeader(site.username, compactPassword)]
      : []),
  ];

  let lastError = 'Unable to reach WordPress REST API';

  for (const authHeader of candidateAuthHeaders) {
    try {
      const userRes = await fetchWordPressJsonWithMeta<{ id?: number; name?: string; slug?: string }>(
        `${safeBaseUrl}/wp-json/wp/v2/users/me`,
        authHeader,
        { method: 'GET' },
      );

      const resolvedSiteUrl =
        extractWordPressBaseFromEndpointUrl(userRes.finalUrl) || safeBaseUrl;

      let categories: string[] = [];
      try {
        const fetched = await fetchWordPressCategoriesFromEndpoint(resolvedSiteUrl, authHeader);
        categories = fetched.categories;
      } catch {
        try {
          const publicFetched = await fetchWordPressCategoriesFromEndpoint(resolvedSiteUrl, undefined);
          categories = publicFetched.categories;
        } catch {
          // Categories count is informational
        }
      }

      return {
        connected: true,
        wpUser: userRes.data,
        categoryCount: categories.length,
        categories,
        resolvedSiteUrl,
      };
    } catch (err: any) {
      lastError = err?.message || lastError;
      if (!/401|not currently logged in/i.test(lastError)) {
        break;
      }
    }
  }

  return {
    connected: false,
    categoryCount: 0,
    categories: [],
    error: lastError,
  };
}

async function prepareFeaturedMediaForBroadcast(mediaInput: {
  imageUrl?: string;
  imageData?: string;
  imageName?: string;
}): Promise<PreparedFeaturedMedia | null> {
  if (mediaInput.imageData?.trim()) {
    const parsed = parseFeaturedImageDataUrl(mediaInput.imageData.trim());
    return {
      bytes: parsed.bytes,
      contentType: parsed.mimeType,
      ext: parsed.ext,
      imageName: mediaInput.imageName,
    };
  }
  if (mediaInput.imageUrl?.trim()) {
    const validatedImageUrl = assertSafeExternalImageUrl(mediaInput.imageUrl.trim());
    const imgRes = await fetch(validatedImageUrl, {
      headers: { Accept: 'image/*' },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!imgRes.ok) {
      return null;
    }

    const rawContentType = imgRes.headers.get('content-type') || 'image/jpeg';
    if (!rawContentType.startsWith('image/')) {
      return null;
    }
    const contentType = rawContentType.split(';')[0].trim() || 'image/jpeg';
    const ext = contentType.split('/')[1]?.replace(/[^a-z0-9]/gi, '') || 'jpg';

    const buffer = await imgRes.arrayBuffer();
    if (buffer.byteLength === 0 || buffer.byteLength > 10 * 1024 * 1024) {
      return null;
    }
    return {
      bytes: new Uint8Array(buffer),
      contentType,
      ext,
      imageName: mediaInput.imageName,
    };
  }
  return null;
}

async function uploadFeaturedMediaToWordPress(
  safeBaseUrl: string,
  candidateAuthHeaders: string[],
  mediaInput: {
    imageUrl?: string;
    imageData?: string;
    imageName?: string;
    title: string;
    preparedMedia?: PreparedFeaturedMedia | null;
  },
): Promise<number | null> {
  const prepared =
    mediaInput.preparedMedia !== undefined
      ? mediaInput.preparedMedia
      : await prepareFeaturedMediaForBroadcast(mediaInput);

  if (!prepared) {
    return null;
  }

  const nameSource = (prepared.imageName || mediaInput.imageName || mediaInput.title || 'news-cover')
    .replace(/\.[a-z0-9]{2,5}$/i, '');
  const safeFilename =
    `${nameSource.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'news-cover'}.${prepared.ext}`;

  for (const authHeader of candidateAuthHeaders) {
    const mediaEndpoint = `${safeBaseUrl}/wp-json/wp/v2/media`;
    const mediaInit: RequestInit = {
      method: 'POST',
      headers: {
        'Content-Type': prepared.contentType,
        'Content-Disposition': `attachment; filename="${safeFilename}"`,
      },
      body: prepared.bytes as unknown as BodyInit,
    };

    let attempt = await fetchWordPressWithRedirects(mediaEndpoint, authHeader, mediaInit);
    if (attempt.res.status === 404) {
      const restRouteUrl = toRestRouteFallbackUrl(attempt.finalUrl);
      if (restRouteUrl) {
        attempt = await fetchWordPressWithRedirects(restRouteUrl, authHeader, mediaInit);
      }
    }

    if (attempt.res.ok) {
      siteWorkingAuthCache.set(getCanonicalWordPressSiteKey(safeBaseUrl), authHeader);
      const mediaJson = (await attempt.res.json().catch(() => null)) as { id?: number } | null;
      return typeof mediaJson?.id === 'number' ? mediaJson.id : null;
    }

    if (attempt.res.status !== 401) {
      return null;
    }
  }

  return null;
}

async function resolveWordPressTagIds(
  safeBaseUrl: string,
  authHeader: string,
  tags: string[],
): Promise<number[]> {
  const cleanTags = Array.from(
    new Set(tags.slice(0, 10).map((t) => t.trim()).filter(Boolean)),
  );
  if (cleanTags.length === 0) return [];

  const cacheKey = getCanonicalWordPressSiteKey(safeBaseUrl);
  const now = Date.now();
  let cachedEntry = siteTagCache.get(cacheKey);
  if (!cachedEntry || cachedEntry.expiresAt <= now) {
    cachedEntry = { expiresAt: now + TAG_CACHE_TTL_MS, tagIds: new Map<string, number>() };
    siteTagCache.set(cacheKey, cachedEntry);
  }
  const tagMap = cachedEntry.tagIds;

  const resolvedIds = await Promise.all(
    cleanTags.map(async (tag) => {
      const lowerTag = tag.toLowerCase();
      const cachedId = tagMap.get(lowerTag);
      if (typeof cachedId === 'number') {
        return cachedId;
      }
      try {
        const existing = await fetchWordPressJson<Array<{ id: number; name: string }>>(
          `${safeBaseUrl}/wp-json/wp/v2/tags?search=${encodeURIComponent(tag)}&per_page=10`,
          authHeader,
          { method: 'GET' },
          6000,
        );
        const exact = existing.find((t) => t.name.toLowerCase() === lowerTag);
        if (exact) {
          tagMap.set(lowerTag, exact.id);
          return exact.id;
        }
        const created = await fetchWordPressJson<{ id: number }>(
          `${safeBaseUrl}/wp-json/wp/v2/tags`,
          authHeader,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: tag }),
          },
          6000,
        );
        if (created?.id) {
          tagMap.set(lowerTag, created.id);
          return created.id;
        }
      } catch {
        // Tag creation is optional; continue publishing post
      }
      return null;
    }),
  );

  return resolvedIds.filter((id): id is number => typeof id === 'number');
}

async function findExistingRecentPostOnWordPress(
  baseUrl: string,
  candidateAuthHeaders: string[],
  title: string,
): Promise<{ id: number; link: string; status: string } | null> {
  const query = title.trim().slice(0, 100);
  if (!query) return null;

  const url = `${baseUrl}/wp-json/wp/v2/posts?search=${encodeURIComponent(query)}&per_page=10&status=publish,draft,pending,future`;
  const authHeader = candidateAuthHeaders[0];
  if (!authHeader) return null;

  try {
    const posts = await fetchWordPressJson<WordPressExistingPostLike[]>(
      url,
      authHeader,
      { method: 'GET' },
      4500,
    );
    return findRecentDuplicateWordPressPost(posts, title);
  } catch {
    return null;
  }
}

export async function publishToSingleWordPressSite(
  site: IWordPressSiteDocument,
  payload: {
    title: string;
    content: string;
    category: string;
    tags?: string[];
    featuredImageUrl?: string;
    featuredImageData?: string;
    featuredImageName?: string;
    preparedMedia?: PreparedFeaturedMedia | null;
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
  const siteCacheKey = getCanonicalWordPressSiteKey(safeBaseUrl);
  const lockKey = `${siteCacheKey}::${normalizeWordPressPostTitle(payload.title)}`;

  const existingInFlight = sitePublishLocks.get(lockKey);
  if (existingInFlight) {
    return existingInFlight;
  }

  const runPublish = async () => {
    const appPassword = decryptWordPressSecret(site.encryptedAppPassword);
    const compactPassword = appPassword.replace(/\s+/g, '');
    const rawHeaders = [
      buildWordPressBasicAuthHeader(site.username, appPassword),
      ...(compactPassword && compactPassword !== appPassword.trim()
        ? [buildWordPressBasicAuthHeader(site.username, compactPassword)]
        : []),
    ];
    // Prefer previously-working auth header to skip wasted 401 round-trips
    const cachedAuth = siteWorkingAuthCache.get(siteCacheKey);
    const candidateAuthHeaders =
      cachedAuth && rawHeaders.includes(cachedAuth)
        ? [cachedAuth, ...rawHeaders.filter((h) => h !== cachedAuth)]
        : rawHeaders;

    let activeBaseUrl = safeBaseUrl;
    let activeAuthHeader = candidateAuthHeaders[0];
    const htmlContent = formatPostContentToWordPressHtml(payload.content);

    const resolveCategoryTask = async (): Promise<number | null> => {
      const now = Date.now();
      const cached = siteCategoryCache.get(siteCacheKey);
      if (cached && cached.expiresAt > now) {
        activeBaseUrl = cached.baseUrl;
        return resolveWordPressCategoryMatch(payload.category, cached.categories);
      }
      try {
        const catRes = await fetchWordPressJsonWithMeta<WordPressCategoryLike[]>(
          `${safeBaseUrl}/wp-json/wp/v2/categories?per_page=100`,
          undefined,
          { method: 'GET' },
          6000,
        );
        const resolvedBase = extractWordPressBaseFromEndpointUrl(catRes.finalUrl) || safeBaseUrl;
        activeBaseUrl = resolvedBase;
        siteCategoryCache.set(siteCacheKey, {
          expiresAt: now + CATEGORY_CACHE_TTL_MS,
          baseUrl: resolvedBase,
          categories: Array.isArray(catRes.data) ? catRes.data : [],
        });
        return resolveWordPressCategoryMatch(payload.category, catRes.data);
      } catch {
        return null;
      }
    };

    const resolveTagsTask = async (): Promise<number[]> => {
      if (!Array.isArray(payload.tags) || payload.tags.length === 0) return [];
      return resolveWordPressTagIds(safeBaseUrl, activeAuthHeader, payload.tags);
    };

    // Run category lookup, duplicate check, and parallel tag resolution simultaneously
    const [categoryId, existingPost, tagIds] = await Promise.all([
      resolveCategoryTask(),
      findExistingRecentPostOnWordPress(safeBaseUrl, candidateAuthHeaders, payload.title),
      resolveTagsTask(),
    ]);

    if (existingPost) {
      return {
        success: true,
        wpPostId: existingPost.id,
        publishedUrl: existingPost.link,
        wpStatus: existingPost.status,
      };
    }

    let featuredMediaId: number | null = null;
    if (
      payload.preparedMedia ||
      payload.featuredImageData?.trim() ||
      payload.featuredImageUrl?.trim()
    ) {
      try {
        featuredMediaId = await uploadFeaturedMediaToWordPress(
          activeBaseUrl,
          candidateAuthHeaders,
          {
            imageUrl: payload.featuredImageUrl,
            imageData: payload.featuredImageData,
            imageName: payload.featuredImageName,
            preparedMedia: payload.preparedMedia,
            title: payload.title,
          },
        );
      } catch {
        // Do not fail publishing if image upload is rejected
      }
    }

    const wpBody: Record<string, unknown> = {
      title: payload.title.trim(),
      content: htmlContent,
      status: payload.status || site.defaultStatus || 'publish',
    };
    if (categoryId) wpBody.categories = [categoryId];
    if (featuredMediaId) wpBody.featured_media = featuredMediaId;
    if (tagIds.length > 0) wpBody.tags = tagIds;

    let createdPost: {
      id?: number;
      link?: string;
      guid?: { rendered?: string };
      status?: string;
      date_gmt?: string;
      date?: string;
    } | null = null;
    let lastPublishErr: Error | null = null;

    for (const authHeader of candidateAuthHeaders) {
      activeAuthHeader = authHeader;
      try {
        createdPost = await fetchWordPressJson<{
          id?: number;
          link?: string;
          guid?: { rendered?: string };
          status?: string;
          date_gmt?: string;
          date?: string;
        }>(
          `${activeBaseUrl}/wp-json/wp/v2/posts`,
          activeAuthHeader,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(wpBody),
          },
          WP_PUBLISH_TIMEOUT_MS,
        );
        siteWorkingAuthCache.set(siteCacheKey, authHeader);
        lastPublishErr = null;
        break;
      } catch (err: any) {
        lastPublishErr = err instanceof Error ? err : new Error(String(err || 'Publish failed'));
        if (/401|not currently logged in/i.test(lastPublishErr.message)) {
          if (siteWorkingAuthCache.get(siteCacheKey) === authHeader) {
            siteWorkingAuthCache.delete(siteCacheKey);
          }
        } else {
          break;
        }
      }
    }

    if (lastPublishErr || !createdPost) {
      throw lastPublishErr || new Error('Failed to publish post to WordPress');
    }

    const publishedUrl = createdPost.link || createdPost.guid?.rendered || '';
    if (!publishedUrl) {
      throw new Error('WordPress published the post without returning a public URL');
    }

    return {
      success: true,
      wpPostId: createdPost.id,
      publishedUrl,
      wpStatus: createdPost.status || (wpBody.status as string),
      publishedAt: createdPost.date_gmt ? `${createdPost.date_gmt}Z` : createdPost.date,
    };
  };

  const lockPromise = runPublish().finally(() => {
    sitePublishLocks.delete(lockKey);
  });
  sitePublishLocks.set(lockKey, lockPromise);
  return lockPromise;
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
  featuredImageData?: string;
  featuredImageName?: string;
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
  const uniqueTargetSites = deduplicateWordPressSitesByUrl(params.sites);
  // Pre-fetch or decode the featured image once instead of repeating for all target sites
  let preparedMedia: PreparedFeaturedMedia | null = null;
  if (params.featuredImageData?.trim() || params.featuredImageUrl?.trim()) {
    try {
      preparedMedia = await prepareFeaturedMediaForBroadcast({
        imageUrl: params.featuredImageUrl,
        imageData: params.featuredImageData,
        imageName: params.featuredImageName,
      });
    } catch {
      preparedMedia = null;
    }
  }

  const results = await runWithConcurrency(uniqueTargetSites, PUBLISH_CONCURRENCY, async (site) => {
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
        featuredImageData: params.featuredImageData,
        featuredImageName: params.featuredImageName,
        preparedMedia,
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

async function resolveExistingWpPostIdForUpdate(
  baseUrl: string,
  candidateAuthHeaders: string[],
  existingResult: IWordPressSitePublishResult,
  fallbackTitle: string,
): Promise<number | null> {
  const directId = normalizePositiveWpPostId(existingResult.wpPostId);
  if (directId) return directId;

  const slug = extractWpPostSlugFromUrl(existingResult.publishedUrl);
  const lookupUrls: string[] = [];
  if (slug) {
    lookupUrls.push(
      `${baseUrl}/wp-json/wp/v2/posts?slug=${encodeURIComponent(slug)}&status=publish,draft,pending,future,trash`,
    );
    lookupUrls.push(
      `${baseUrl}/wp-json/wp/v2/posts?slug=${encodeURIComponent(slug)}`,
    );
  }
  const titleQuery = (fallbackTitle || '').trim().slice(0, 100);
  if (titleQuery) {
    lookupUrls.push(
      `${baseUrl}/wp-json/wp/v2/posts?search=${encodeURIComponent(titleQuery)}&per_page=10&status=publish,draft,pending,future,trash`,
    );
  }

  for (const authHeader of candidateAuthHeaders) {
    for (const url of lookupUrls) {
      try {
        const posts = await fetchWordPressJson<WordPressExistingPostLike[]>(
          url,
          authHeader,
          { method: 'GET' },
          8000,
        );
        if (!Array.isArray(posts) || posts.length === 0) continue;
        if (slug) {
          const slugMatch = posts.find(
            (p) =>
              p &&
              typeof p.id === 'number' &&
              p.id > 0 &&
              extractWpPostSlugFromUrl(p.link) === slug,
          );
          if (slugMatch && typeof slugMatch.id === 'number') {
            return slugMatch.id;
          }
        }
        const normalizedTitle = normalizeWordPressPostTitle(fallbackTitle);
        const titleMatch = posts.find((p) => {
          if (!p || typeof p.id !== 'number' || p.id <= 0) return false;
          const candidateTitle =
            typeof p.title === 'string' ? p.title : p.title?.rendered || '';
          return normalizeWordPressPostTitle(candidateTitle) === normalizedTitle;
        });
        if (titleMatch && typeof titleMatch.id === 'number') {
          return titleMatch.id;
        }
      } catch (err: any) {
        if (/401|not currently logged in/i.test(err?.message || '')) {
          break;
        }
      }
    }
  }

  return null;
}

export async function updateSingleWordPressPost(
  site: IWordPressSiteDocument,
  existingResult: IWordPressSitePublishResult,
  originalTitle: string,
  payload: {
    title: string;
    content: string;
    category: string;
    tags?: string[];
    featuredImageUrl?: string;
    featuredImageData?: string;
    featuredImageName?: string;
    removeFeaturedImage?: boolean;
    status: 'publish' | 'draft';
  },
): Promise<{
  success: boolean;
  wpPostId?: number;
  publishedUrl?: string;
  wpStatus?: string;
  error?: string;
}> {
  const safeBaseUrl = normalizeWordPressSiteUrl(site.siteUrl);
  const appPassword = decryptWordPressSecret(site.encryptedAppPassword);
  const compactPassword = appPassword.replace(/\s+/g, '');
  const candidateAuthHeaders = [
    buildWordPressBasicAuthHeader(site.username, appPassword),
    ...(compactPassword && compactPassword !== appPassword.trim()
      ? [buildWordPressBasicAuthHeader(site.username, compactPassword)]
      : []),
  ];
  let activeBaseUrl = safeBaseUrl;
  let activeAuthHeader = candidateAuthHeaders[0];

  // CRITICAL: Never create a new post during an edit flow.
  // Only update an existing WordPress post ID.
  const wpPostId = await resolveExistingWpPostIdForUpdate(
    activeBaseUrl,
    candidateAuthHeaders,
    existingResult,
    originalTitle,
  );
  if (!wpPostId) {
    return {
      success: false,
      error:
        'Could not locate existing WordPress post ID to update (skipped to prevent creating a duplicate post).',
    };
  }

  let categoryId: number | null = null;
  try {
    const catRes = await fetchWordPressJsonWithMeta<WordPressCategoryLike[]>(
      `${activeBaseUrl}/wp-json/wp/v2/categories?per_page=100`,
      activeAuthHeader,
      { method: 'GET' },
    );
    activeBaseUrl = extractWordPressBaseFromEndpointUrl(catRes.finalUrl) || activeBaseUrl;
    categoryId = resolveWordPressCategoryMatch(payload.category, catRes.data);
  } catch {
    // Keep existing category if lookup fails
  }

  const htmlContent = formatPostContentToWordPressHtml(payload.content);
  const wpBody: Record<string, unknown> = {
    title: payload.title.trim(),
    content: htmlContent,
    status: payload.status || existingResult.wpStatus || site.defaultStatus || 'publish',
  };
  if (categoryId) wpBody.categories = [categoryId];

  if (payload.removeFeaturedImage) {
    wpBody.featured_media = 0;
  } else if (payload.featuredImageData?.trim() || payload.featuredImageUrl?.trim()) {
    try {
      const featuredMediaId = await uploadFeaturedMediaToWordPress(
        activeBaseUrl,
        candidateAuthHeaders,
        {
          imageUrl: payload.featuredImageUrl,
          imageData: payload.featuredImageData,
          imageName: payload.featuredImageName,
          title: payload.title,
        },
      );
      if (featuredMediaId) {
        wpBody.featured_media = featuredMediaId;
      }
    } catch {
      // Preserve existing media if replacement fails
    }
  }

  if (Array.isArray(payload.tags)) {
    const tagIds =
      payload.tags.length > 0
        ? await resolveWordPressTagIds(activeBaseUrl, activeAuthHeader, payload.tags)
        : [];
    wpBody.tags = tagIds;
  }

  let updatedPost: {
    id?: number;
    link?: string;
    guid?: { rendered?: string };
    status?: string;
  } | null = null;
  let lastErr: Error | null = null;

  for (const authHeader of candidateAuthHeaders) {
    activeAuthHeader = authHeader;
    try {
      updatedPost = await fetchWordPressJson<{
        id?: number;
        link?: string;
        guid?: { rendered?: string };
        status?: string;
      }>(
        `${activeBaseUrl}/wp-json/wp/v2/posts/${wpPostId}`,
        activeAuthHeader,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(wpBody),
        },
        WP_PUBLISH_TIMEOUT_MS,
      );
      lastErr = null;
      break;
    } catch (err: any) {
      lastErr = err instanceof Error ? err : new Error(String(err || 'Update failed'));
      if (!/401|not currently logged in/i.test(lastErr.message)) {
        break;
      }
    }
  }

  if (lastErr || !updatedPost) {
    return {
      success: false,
      wpPostId,
      error: lastErr?.message || 'Failed to update existing WordPress post',
    };
  }

  return {
    success: true,
    wpPostId: normalizePositiveWpPostId(updatedPost.id) || wpPostId,
    publishedUrl: updatedPost.link || updatedPost.guid?.rendered || existingResult.publishedUrl || undefined,
    wpStatus: updatedPost.status || (wpBody.status as string),
  };
}

export async function updateWordPressBroadcastResults(params: {
  results: IWordPressSitePublishResult[];
  originalTitle: string;
  title: string;
  content: string;
  category: string;
  tags?: string[];
  featuredImageUrl?: string;
  featuredImageData?: string;
  featuredImageName?: string;
  removeFeaturedImage?: boolean;
  status: 'publish' | 'draft';
}): Promise<{
  results: IWordPressSitePublishResult[];
  updatedCount: number;
  failedCount: number;
}> {
  const siteIds = Array.from(
    new Set(
      params.results
        .map((r) => r.siteId)
        .filter((id) => mongoose.Types.ObjectId.isValid(id)),
    ),
  );
  const siteDocs = (await WordPressSiteModel.find({
    _id: { $in: siteIds },
  }).select('+encryptedAppPassword')) as IWordPressSiteDocument[];
  const siteMap = new Map(siteDocs.map((s) => [s._id.toString(), s]));

  let updatedCount = 0;
  let failedCount = 0;

  const updatedResults = await runWithConcurrency(
    params.results,
    PUBLISH_CONCURRENCY,
    async (existing) => {
      if (!existing.publishSuccess && !existing.wpPostId && !existing.publishedUrl) {
        return existing;
      }

      const site = siteMap.get(existing.siteId);
      if (!site) {
        failedCount += 1;
        return {
          ...existing,
          publishError: 'WordPress site is no longer configured (skipped update).',
        };
      }

      try {
        const res = await updateSingleWordPressPost(site, existing, params.originalTitle, {
          title: params.title,
          content: params.content,
          category: params.category,
          tags: params.tags,
          featuredImageUrl: params.featuredImageUrl,
          featuredImageData: params.featuredImageData,
          featuredImageName: params.featuredImageName,
          removeFeaturedImage: params.removeFeaturedImage,
          status: params.status,
        });

        if (res.success) {
          updatedCount += 1;
          const nextUrl = res.publishedUrl || existing.publishedUrl;

          // Keep matching NewsWork submission metadata in sync without creating duplicates
          if (existing.submissionId && mongoose.Types.ObjectId.isValid(existing.submissionId)) {
            const subUpdate: Record<string, unknown> = {
              title: params.title.trim(),
              category: params.category,
            };
            if (nextUrl) {
              subUpdate.newsUrl = nextUrl;
              try {
                subUpdate.normalizedUrl = normalizeUrl(nextUrl);
              } catch {
                // ignore URL normalization failure
              }
            }
            await NewsSubmissionModel.findByIdAndUpdate(existing.submissionId, {
              $set: subUpdate,
            }).catch(() => null);
          }

          return {
            ...existing,
            wpPostId: res.wpPostId ?? existing.wpPostId ?? null,
            publishedUrl: nextUrl ?? null,
            wpStatus: res.wpStatus || existing.wpStatus,
            publishError: null,
            submitMessage: existing.submitSuccess
              ? 'Updated in WordPress & synced'
              : existing.submitMessage,
          };
        }

        failedCount += 1;
        return {
          ...existing,
          wpPostId: res.wpPostId ?? existing.wpPostId ?? null,
          publishError: res.error || 'Could not update WordPress post',
        };
      } catch (err: any) {
        failedCount += 1;
        return {
          ...existing,
          publishError: err?.message || 'Unexpected error updating WordPress post',
        };
      }
    },
  );

  return { results: updatedResults, updatedCount, failedCount };
}

export async function deleteSingleWordPressPost(
  site: IWordPressSiteDocument,
  existingResult: IWordPressSitePublishResult,
  originalTitle: string,
): Promise<{
  success: boolean;
  alreadyMissing?: boolean;
  wpPostId?: number;
  error?: string;
}> {
  const safeBaseUrl = normalizeWordPressSiteUrl(site.siteUrl);
  const appPassword = decryptWordPressSecret(site.encryptedAppPassword);
  const compactPassword = appPassword.replace(/\s+/g, '');
  const candidateAuthHeaders = [
    buildWordPressBasicAuthHeader(site.username, appPassword),
    ...(compactPassword && compactPassword !== appPassword.trim()
      ? [buildWordPressBasicAuthHeader(site.username, compactPassword)]
      : []),
  ];

  const wpPostId = await resolveExistingWpPostIdForUpdate(
    safeBaseUrl,
    candidateAuthHeaders,
    existingResult,
    originalTitle,
  );
  if (!wpPostId) {
    // If we have a publishedUrl but cannot locate it on WordPress anymore, it may already be deleted.
    // Still report clearly if we couldn't verify with auth so we avoid silently losing track.
    return {
      success: false,
      error: 'Could not locate existing WordPress post ID to delete.',
    };
  }

  const deleteEndpoint = `${safeBaseUrl}/wp-json/wp/v2/posts/${wpPostId}?force=true`;
  let lastErrMsg = 'Failed to delete post from WordPress';

  for (const authHeader of candidateAuthHeaders) {
    try {
      let attempt = await fetchWordPressWithRedirects(
        deleteEndpoint,
        authHeader,
        { method: 'DELETE' },
        WP_PUBLISH_TIMEOUT_MS,
      );

      if (attempt.res.status === 410) {
        return { success: true, alreadyMissing: true, wpPostId };
      }

      if (attempt.res.status === 405) {
        attempt = await fetchWordPressWithRedirects(
          attempt.finalUrl,
          authHeader,
          {
            method: 'POST',
            headers: { 'X-HTTP-Method-Override': 'DELETE' },
          },
          WP_PUBLISH_TIMEOUT_MS,
        );
      }

      let text = await attempt.res.text();
      if (attempt.res.status === 404 && !isWordPressPostAlreadyDeletedError(undefined, text)) {
        const restRouteUrl = toRestRouteFallbackUrl(attempt.finalUrl);
        if (restRouteUrl) {
          attempt = await fetchWordPressWithRedirects(
            restRouteUrl,
            authHeader,
            { method: 'DELETE' },
            WP_PUBLISH_TIMEOUT_MS,
          );
          text = await attempt.res.text();
        }
      }

      if (attempt.res.ok) {
        return { success: true, wpPostId };
      }

      if (attempt.res.status === 404 || isWordPressPostAlreadyDeletedError(attempt.res.status, text)) {
        return { success: true, alreadyMissing: true, wpPostId };
      }

      lastErrMsg = formatWpApiError(attempt.res.status, text);
      if (!/401|not currently logged in/i.test(lastErrMsg)) {
        break;
      }
    } catch (err: any) {
      lastErrMsg = err?.message || lastErrMsg;
      if (!/401|not currently logged in/i.test(lastErrMsg)) {
        break;
      }
    }
  }

  return {
    success: false,
    wpPostId,
    error: lastErrMsg,
  };
}

export async function deleteWordPressBroadcastResults(params: {
  results: IWordPressSitePublishResult[];
  originalTitle: string;
}): Promise<{
  results: IWordPressSitePublishResult[];
  deletedCount: number;
  alreadyMissingCount: number;
  failedCount: number;
}> {
  const siteIds = Array.from(
    new Set(
      params.results
        .map((r) => r.siteId)
        .filter((id) => mongoose.Types.ObjectId.isValid(id)),
    ),
  );
  const siteDocs = (await WordPressSiteModel.find({
    _id: { $in: siteIds },
  }).select('+encryptedAppPassword')) as IWordPressSiteDocument[];
  const siteMap = new Map(siteDocs.map((s) => [s._id.toString(), s]));

  let deletedCount = 0;
  let alreadyMissingCount = 0;
  let failedCount = 0;

  const updatedResults = await runWithConcurrency(
    params.results,
    PUBLISH_CONCURRENCY,
    async (existing) => {
      if (
        existing.wpStatus === 'deleted' ||
        (!existing.publishSuccess && !existing.wpPostId && !existing.publishedUrl)
      ) {
        return existing;
      }

      const site = siteMap.get(existing.siteId);
      if (!site) {
        failedCount += 1;
        return {
          ...existing,
          publishError: 'WordPress site is no longer configured (cannot delete remotely).',
        };
      }

      try {
        const res = await deleteSingleWordPressPost(site, existing, params.originalTitle);

        if (res.success) {
          if (res.alreadyMissing) {
            alreadyMissingCount += 1;
          } else {
            deletedCount += 1;
          }

          if (existing.submissionId && mongoose.Types.ObjectId.isValid(existing.submissionId)) {
            const removedSub = await NewsSubmissionModel.findByIdAndDelete(
              existing.submissionId,
            ).catch(() => null);
            if (removedSub?.newspaperId) {
              await NewspaperModel.findOneAndUpdate(
                { _id: removedSub.newspaperId, totalNewsCount: { $gt: 0 } },
                { $inc: { totalNewsCount: -1 } },
              ).catch(() => null);
            }
          }

          return {
            ...existing,
            publishSuccess: false,
            wpPostId: null,
            publishedUrl: null,
            wpStatus: 'deleted',
            publishError: null,
            submitSuccess: false,
            submissionId: null,
            submitMessage: res.alreadyMissing
              ? 'Already removed from WordPress'
              : 'Deleted from WordPress',
          };
        }

        failedCount += 1;
        return {
          ...existing,
          wpPostId: res.wpPostId ?? existing.wpPostId ?? null,
          publishError: res.error || 'Could not delete post from WordPress',
        };
      } catch (err: any) {
        failedCount += 1;
        return {
          ...existing,
          publishError: err?.message || 'Unexpected error deleting WordPress post',
        };
      }
    },
  );

  return {
    results: updatedResults,
    deletedCount,
    alreadyMissingCount,
    failedCount,
  };
}

