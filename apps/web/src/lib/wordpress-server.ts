import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { NextRequest } from 'next/server';
import {
  CreateWordPressSiteSchema,
  UpdateWordPressSiteSchema,
  UserRole,
  WordPressBroadcastSchema,
  WordPressBroadcastUpdateSchema,
  assertSafeExternalImageUrl,
  buildWordPressBasicAuthHeader,
  canUserEditWordPressBroadcast,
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
  maskSecretHint,
  matchNewspaperByUrl,
  mergeUniqueWordPressCategories,
  normalizePositiveWpPostId,
  normalizeWordPressPostTitle,
  normalizeWordPressSiteUrl,
  parseBulkWordPressSitesText,
  parseFeaturedImageDataUrl,
  parseRetryAfterMs,
  resolveSafeWordPressRedirectUrl,
  resolveWordPressCategoryMatch,
  summarizeWordPressDeleteOutcome,
  type IWordPressBroadcast,
  type IWordPressSite,
  type IWordPressSitePublishResult,
  type WordPressCategoryLike,
  type WordPressExistingPostLike,
} from '@newswork/shared';

const DEFAULT_BACKEND_URL = 'https://worker-1-wkxs.onrender.com';
const REQUEST_TIMEOUT_MS = 15000;
const WP_PUBLISH_TIMEOUT_MS = 45000;
const PUBLISH_CONCURRENCY = 3;

const fallbackBroadcastLocks = new Map<string, Promise<IWordPressBroadcast>>();
const fallbackSitePublishLocks = new Map<string, Promise<IWordPressSitePublishResult>>();
const fallbackUpdateLocks = new Map<
  string,
  Promise<{ broadcast: IWordPressBroadcast; updatedCount: number; failedCount: number }>
>();
const fallbackDeleteLocks = new Map<string, Promise<any>>();

const HOP_BY_HOP_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'proxy-connection',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'host',
  'content-length',
  'expect',
]);

export interface StoredWordPressSite {
  _id: string;
  name: string;
  siteUrl: string;
  username: string;
  encryptedAppPassword: string;
  passwordHint: string;
  defaultStatus: 'publish' | 'draft';
  linkedNewspaperId?: string | null;
  active: boolean;
  categories?: string[];
  lastCheckedAt?: string | null;
  lastStatus: 'connected' | 'error' | 'untested';
  lastError?: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
}

let ephemeralKeyBytes: Buffer | null = null;
const memoryFallbackFiles = new Map<string, string>();

function getEncryptionKeyBytes(): Buffer {
  const configured = (process.env.WP_ENCRYPTION_KEY || process.env.JWT_SECRET || '').trim();
  if (configured) {
    return crypto.createHash('sha256').update(configured).digest();
  }
  if (!ephemeralKeyBytes) {
    ephemeralKeyBytes = crypto.randomBytes(32);
  }
  return ephemeralKeyBytes;
}

function encryptText(plaintext: string): string {
  const key = getEncryptionKeyBytes();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

function decryptText(payload: string): string {
  const parts = payload.split(':');
  if (parts.length !== 4 || parts[0] !== 'v1') {
    throw new Error('Invalid encrypted payload');
  }
  const key = getEncryptionKeyBytes();
  const iv = Buffer.from(parts[1], 'base64');
  const tag = Buffer.from(parts[2], 'base64');
  const ciphertext = Buffer.from(parts[3], 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}

async function resolveStorageFilePath(filename: string): Promise<string> {
  const candidates = [
    path.join(process.cwd(), '.data', filename),
    path.join('/tmp', 'newswork-wp-data', filename),
  ];

  for (const candidate of candidates) {
    try {
      await fs.mkdir(path.dirname(candidate), { recursive: true });
      await fs.access(path.dirname(candidate));
      return candidate;
    } catch {
      continue;
    }
  }
  return candidates[1];
}

async function readEncryptedJsonStore<T>(filename: string, fallbackValue: T): Promise<T> {
  const filePath = await resolveStorageFilePath(filename);
  let raw = memoryFallbackFiles.get(filePath);
  if (!raw) {
    try {
      raw = await fs.readFile(filePath, 'utf8');
    } catch {
      return fallbackValue;
    }
  }
  try {
    const parsedEnvelope = JSON.parse(raw) as { payload?: string };
    if (!parsedEnvelope?.payload) return fallbackValue;
    const jsonText = decryptText(parsedEnvelope.payload);
    return JSON.parse(jsonText) as T;
  } catch {
    return fallbackValue;
  }
}

async function writeEncryptedJsonStore<T>(filename: string, value: T): Promise<void> {
  const filePath = await resolveStorageFilePath(filename);
  const envelope = JSON.stringify({
    v: 1,
    updatedAt: new Date().toISOString(),
    payload: encryptText(JSON.stringify(value)),
  });
  memoryFallbackFiles.set(filePath, envelope);
  try {
    await fs.writeFile(filePath, envelope, { encoding: 'utf8', mode: 0o600 });
  } catch {
    // Kept in memoryFallbackFiles if filesystem is read-only
  }
}

export function getBackendOrigin(): string {
  const configured = process.env.BACKEND_API_URL?.trim() || DEFAULT_BACKEND_URL;
  return configured.replace(/\/+$/, '').replace(/\/api$/, '');
}

function buildFilteredResponseHeaders(upstreamRes: Response): Headers {
  const responseHeaders = new Headers();
  upstreamRes.headers.forEach((value, key) => {
    const lower = key.toLowerCase();
    if (
      lower === 'content-encoding' ||
      lower === 'content-length' ||
      lower === 'transfer-encoding' ||
      lower === 'connection' ||
      lower === 'keep-alive' ||
      lower === 'set-cookie'
    ) {
      return;
    }
    responseHeaders.set(key, value);
  });

  const setCookies = upstreamRes.headers.getSetCookie?.() ?? [];
  for (const cookie of setCookies) {
    responseHeaders.append('set-cookie', cookie);
  }
  return responseHeaders;
}

export function extractAuthHeaders(req: NextRequest): Record<string, string> {
  const headers: Record<string, string> = {};
  const auth = req.headers.get('authorization');
  const cookie = req.headers.get('cookie');
  if (auth) headers.authorization = auth;
  if (cookie) headers.cookie = cookie;
  return headers;
}

export async function proxyWordPressUpstream(
  req: NextRequest,
  subPath: string,
  bodyText?: string,
  options?: {
    timeoutMs?: number;
    fallbackOnlyOn404?: boolean;
  },
): Promise<Response | null> {
  const backendOrigin = getBackendOrigin();
  const targetUrl = `${backendOrigin}/api/wordpress${subPath}${req.nextUrl.search}`;

  const headers = new Headers();
  req.headers.forEach((value, key) => {
    if (!HOP_BY_HOP_HEADERS.has(key.toLowerCase())) {
      headers.set(key, value);
    }
  });

  try {
    const upstreamRes = await fetch(targetUrl, {
      method: req.method,
      headers,
      body: req.method !== 'GET' && req.method !== 'HEAD' ? bodyText : undefined,
      redirect: 'manual',
      signal: AbortSignal.timeout(options?.timeoutMs ?? 25000),
    });

    // If upstream backend has not been updated yet (404 on /api/wordpress/*), use local fallback
    if (upstreamRes.status === 404) {
      return null;
    }

    return new Response(upstreamRes.body, {
      status: upstreamRes.status,
      statusText: upstreamRes.statusText,
      headers: buildFilteredResponseHeaders(upstreamRes),
    });
  } catch (err: any) {
    // CRITICAL: For non-idempotent mutations like /publish, never fall back to a second
    // local broadcast after the request may have already started on the upstream server.
    if (options?.fallbackOnlyOn404) {
      const isTimeout = err?.name === 'TimeoutError' || /timeout|aborted/i.test(String(err?.message || ''));
      return Response.json(
        {
          success: false,
          message: isTimeout
            ? 'WordPress broadcast is taking longer than expected on the server. Please check History before retrying to avoid duplicate posts.'
            : 'Could not confirm broadcast response from the API server. Please check History before retrying.',
        },
        { status: isTimeout ? 504 : 502 },
      );
    }
    return null;
  }
}

export async function verifySessionUser(req: NextRequest): Promise<SessionUser | null> {
  const authHeaders = extractAuthHeaders(req);
  if (Object.keys(authHeaders).length === 0) {
    return null;
  }

  try {
    const res = await fetch(`${getBackendOrigin()}/api/auth/me`, {
      method: 'GET',
      headers: authHeaders,
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) return null;
    const payload = await res.json().catch(() => null);
    if (!payload?.success || !payload?.data) return null;

    return {
      id: String(payload.data.id || payload.data._id),
      name: String(payload.data.name || 'User'),
      email: String(payload.data.email || ''),
      role: payload.data.role as UserRole,
    };
  } catch {
    return null;
  }
}

async function fetchBackendNewspapers(
  authHeaders: Record<string, string>,
): Promise<Array<{ _id: string; name: string; websiteUrl: string; active: boolean }>> {
  try {
    const res = await fetch(`${getBackendOrigin()}/api/newspapers`, {
      headers: authHeaders,
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return [];
    const payload = await res.json().catch(() => null);
    return Array.isArray(payload?.data) ? payload.data : [];
  } catch {
    return [];
  }
}

function serializeStoredSite(
  site: StoredWordPressSite,
  newspaperMap: Map<string, string>,
  includeAdminFields: boolean,
): IWordPressSite {
  return {
    _id: site._id,
    name: site.name,
    siteUrl: site.siteUrl,
    username: includeAdminFields ? site.username : undefined,
    passwordHint: includeAdminFields ? site.passwordHint : undefined,
    hasAppPassword: includeAdminFields ? true : undefined,
    defaultStatus: site.defaultStatus,
    linkedNewspaperId: site.linkedNewspaperId || null,
    linkedNewspaperName: site.linkedNewspaperId
      ? newspaperMap.get(site.linkedNewspaperId) || null
      : null,
    active: site.active,
    categories: Array.isArray(site.categories) ? site.categories : [],
    lastCheckedAt: site.lastCheckedAt || null,
    lastStatus: site.lastStatus,
    lastError: site.lastError || null,
    createdAt: site.createdAt,
    updatedAt: site.updatedAt,
  };
}

async function runWithConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;
  const limit = Math.max(1, Math.min(concurrency, items.length || 1));

  await Promise.all(
    Array.from({ length: limit }, async () => {
      while (true) {
        const idx = cursor++;
        if (idx >= items.length) break;
        results[idx] = await worker(items[idx], idx);
      }
    }),
  );

  return results;
}

const WP_COMPAT_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const WP_USER_AGENT = WP_COMPAT_USER_AGENT;
const WP_REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

function getWpResponseMeta(res: Response) {
  return {
    server: res.headers.get('server'),
    contentType: res.headers.get('content-type'),
    cfMitigated: res.headers.get('cf-mitigated'),
  };
}

function formatWpError(status: number, bodyText: string, res?: Response): string {
  return formatWordPressHttpError(status, bodyText, res ? getWpResponseMeta(res) : {});
}

async function fetchWpWithRedirects(
  url: string,
  authHeader?: string,
  init: RequestInit = {},
  timeoutMs = REQUEST_TIMEOUT_MS,
  userAgent = WP_USER_AGENT,
): Promise<{ res: Response; finalUrl: string }> {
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
    if (WP_REDIRECT_STATUSES.has(res.status)) {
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

function toRestRouteUrl(endpointUrl: string): string | null {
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

async function fetchWpJsonWithMeta<T>(
  url: string,
  authHeader?: string,
  init: RequestInit = {},
  timeoutMs = REQUEST_TIMEOUT_MS,
): Promise<{ data: T; finalUrl: string }> {
  const method = String(init.method || 'GET').toUpperCase();
  const isIdempotent = method === 'GET' || method === 'HEAD';

  let attempt: { res: Response; finalUrl: string };
  try {
    attempt = await fetchWpWithRedirects(url, authHeader, init, timeoutMs);
  } catch (err) {
    if (!isIdempotent) {
      throw new Error(formatWordPressNetworkError(err));
    }
    try {
      attempt = await fetchWpWithRedirects(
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

  if (attempt.res.status === 404) {
    const fallbackUrl = toRestRouteUrl(attempt.finalUrl);
    if (fallbackUrl) {
      try {
        attempt = await fetchWpWithRedirects(fallbackUrl, authHeader, init, timeoutMs);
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
        attempt = await fetchWpWithRedirects(attempt.finalUrl, authHeader, init, timeoutMs);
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
    try {
      const uaRetry = await fetchWpWithRedirects(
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
      // Preserve original error
    }

    if (
      !attempt.res.ok &&
      isLikelyWordPressWafBlock(attempt.res.status, text, getWpResponseMeta(attempt.res))
    ) {
      const fallbackUrl = toRestRouteUrl(attempt.finalUrl);
      if (fallbackUrl) {
        try {
          const routeRetry = await fetchWpWithRedirects(
            fallbackUrl,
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

  if (!attempt.res.ok) throw new Error(formatWpError(attempt.res.status, text, attempt.res));
  return {
    data: JSON.parse(text) as T,
    finalUrl: attempt.finalUrl,
  };
}

async function fetchWpJson<T>(
  url: string,
  authHeader?: string,
  init: RequestInit = {},
  timeoutMs = REQUEST_TIMEOUT_MS,
): Promise<T> {
  const { data } = await fetchWpJsonWithMeta<T>(url, authHeader, init, timeoutMs);
  return data;
}

async function fetchWpCategoriesFromEndpoint(
  baseUrl: string,
  authHeader?: string,
): Promise<{ categories: string[]; resolvedSiteUrl: string }> {
  const page1Res = await fetchWpJsonWithMeta<WordPressCategoryLike[]>(
    `${baseUrl}/wp-json/wp/v2/categories?per_page=100&page=1`,
    authHeader,
  );
  const resolvedSiteUrl =
    extractWordPressBaseFromEndpointUrl(page1Res.finalUrl) || baseUrl;
  const rawCats: WordPressCategoryLike[] = Array.isArray(page1Res.data)
    ? [...page1Res.data]
    : [];

  if (rawCats.length === 100) {
    const page2 = await fetchWpJson<WordPressCategoryLike[]>(
      `${resolvedSiteUrl}/wp-json/wp/v2/categories?per_page=100&page=2`,
      authHeader,
    ).catch(() => []);
    if (Array.isArray(page2) && page2.length > 0) rawCats.push(...page2);
  }

  return {
    categories: extractWordPressCategoryNames(rawCats),
    resolvedSiteUrl,
  };
}

async function fetchWpSiteCategories(site: {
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
  // Categories are normally public — try unauthenticated first (1 request instead of 3)
  const candidateHeaders: Array<string | undefined> = [undefined];

  if (site.username && site.appPassword) {
    const compact = site.appPassword.replace(/\s+/g, '');
    candidateHeaders.push(buildWordPressBasicAuthHeader(site.username, site.appPassword));
    if (compact && compact !== site.appPassword.trim()) {
      candidateHeaders.push(buildWordPressBasicAuthHeader(site.username, compact));
    }
  }

  let lastError = 'Unable to fetch categories from WordPress site';
  for (const authHeader of candidateHeaders) {
    try {
      const res = await fetchWpCategoriesFromEndpoint(safeBaseUrl, authHeader);
      return {
        success: true,
        categories: res.categories,
        resolvedSiteUrl: res.resolvedSiteUrl,
      };
    } catch (err: any) {
      lastError = err?.message || lastError;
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

export async function applyCachedSiteCategories(
  sites: IWordPressSite[],
): Promise<IWordPressSite[]> {
  if (!Array.isArray(sites) || sites.length === 0) return sites;
  const cache = await readEncryptedJsonStore<Record<string, string[]>>(
    'wp-site-categories.enc.json',
    {},
  );
  if (!cache || Object.keys(cache).length === 0) return sites;

  return sites.map((site) => {
    if (Array.isArray(site.categories) && site.categories.length > 0) {
      return site;
    }
    let normalizedKey = '';
    try {
      normalizedKey = normalizeWordPressSiteUrl(site.siteUrl);
    } catch {
      normalizedKey = site.siteUrl;
    }
    const cached = cache[site._id] || cache[normalizedKey];
    if (Array.isArray(cached) && cached.length > 0) {
      return { ...site, categories: cached };
    }
    return site;
  });
}

async function uploadFeaturedMedia(
  safeBaseUrl: string,
  candidateAuthHeaders: string[],
  mediaInput: {
    imageUrl?: string;
    imageData?: string;
    imageName?: string;
    title: string;
  },
): Promise<number | null> {
  let contentType = 'image/jpeg';
  let ext = 'jpg';
  let payloadBytes: Uint8Array | null = null;

  if (mediaInput.imageData?.trim()) {
    const parsed = parseFeaturedImageDataUrl(mediaInput.imageData.trim());
    contentType = parsed.mimeType;
    ext = parsed.ext;
    payloadBytes = parsed.bytes;
  } else if (mediaInput.imageUrl?.trim()) {
    const safeUrl = assertSafeExternalImageUrl(mediaInput.imageUrl.trim());
    const imgRes = await fetch(safeUrl, {
      headers: { Accept: 'image/*' },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!imgRes.ok) return null;
    const rawContentType = imgRes.headers.get('content-type') || 'image/jpeg';
    if (!rawContentType.startsWith('image/')) return null;
    contentType = rawContentType.split(';')[0].trim() || 'image/jpeg';
    ext = contentType.split('/')[1]?.replace(/[^a-z0-9]/gi, '') || 'jpg';

    const bytes = await imgRes.arrayBuffer();
    if (bytes.byteLength === 0 || bytes.byteLength > 10 * 1024 * 1024) return null;
    payloadBytes = new Uint8Array(bytes);
  }

  if (!payloadBytes) return null;

  const nameSource = (mediaInput.imageName || mediaInput.title || 'news-cover')
    .replace(/\.[a-z0-9]{2,5}$/i, '');
  const safeFilename =
    `${nameSource.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'news-cover'}.${ext}`;

  for (const authHeader of candidateAuthHeaders) {
    const mediaEndpoint = `${safeBaseUrl}/wp-json/wp/v2/media`;
    const mediaInit: RequestInit = {
      method: 'POST',
      headers: {
        'Content-Type': contentType,
        'Content-Disposition': `attachment; filename="${safeFilename}"`,
      },
      body: payloadBytes as unknown as BodyInit,
    };

    let attempt = await fetchWpWithRedirects(mediaEndpoint, authHeader, mediaInit);
    if (attempt.res.status === 404) {
      const fallbackUrl = toRestRouteUrl(attempt.finalUrl);
      if (fallbackUrl) {
        attempt = await fetchWpWithRedirects(fallbackUrl, authHeader, mediaInit);
      }
    }

    if (attempt.res.ok) {
      const mediaJson = (await attempt.res.json().catch(() => null)) as { id?: number } | null;
      return typeof mediaJson?.id === 'number' ? mediaJson.id : null;
    }

    if (attempt.res.status !== 401) {
      return null;
    }
  }

  return null;
}

async function resolveTagIds(
  safeBaseUrl: string,
  authHeader: string,
  tags: string[],
): Promise<number[]> {
  const ids: number[] = [];
  for (const rawTag of tags.slice(0, 10)) {
    const tag = rawTag.trim();
    if (!tag) continue;
    try {
      const existing = await fetchWpJson<Array<{ id: number; name: string }>>(
        `${safeBaseUrl}/wp-json/wp/v2/tags?search=${encodeURIComponent(tag)}&per_page=10`,
        authHeader,
      );
      const exact = existing.find((t) => t.name.toLowerCase() === tag.toLowerCase());
      if (exact) {
        ids.push(exact.id);
        continue;
      }
      const created = await fetchWpJson<{ id: number }>(
        `${safeBaseUrl}/wp-json/wp/v2/tags`,
        authHeader,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: tag }),
        },
      );
      if (created?.id) ids.push(created.id);
    } catch {
      continue;
    }
  }
  return ids;
}

// ---------- Fallback Handlers ----------

export async function fallbackListSites(req: NextRequest, user: SessionUser) {
  const activeOnly = req.nextUrl.searchParams.get('activeOnly') === 'true';
  const sites = await readEncryptedJsonStore<StoredWordPressSite[]>('wp-sites.enc.json', []);
  const newspapers = await fetchBackendNewspapers(extractAuthHeaders(req));
  const newspaperMap = new Map(newspapers.map((n) => [String(n._id), n.name]));
  const includeAdminFields =
    user.role === UserRole.SUPER_ADMIN || user.role === UserRole.MANAGER;

  const filtered = activeOnly ? sites.filter((s) => s.active) : sites;
  const sorted = [...filtered].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return Response.json({
    success: true,
    data: sorted.map((s) => serializeStoredSite(s, newspaperMap, includeAdminFields)),
  });
}

export async function fallbackCreateSites(req: NextRequest, user: SessionUser, body: any) {
  if (user.role !== UserRole.SUPER_ADMIN && user.role !== UserRole.MANAGER) {
    return Response.json(
      { success: false, message: 'Forbidden: Admin or Manager permission required' },
      { status: 403 },
    );
  }

  let candidateSites: Array<{
    name: string;
    siteUrl: string;
    username: string;
    appPassword: string;
    defaultStatus: 'publish' | 'draft';
    linkedNewspaperId?: string | null;
    active: boolean;
  }> = [];

  if (typeof body?.bulkText === 'string') {
    const parsedBulk = parseBulkWordPressSitesText(body.bulkText);
    if (parsedBulk.errors.length > 0 && parsedBulk.sites.length === 0) {
      return Response.json(
        {
          success: false,
          message: parsedBulk.errors[0].error,
          errors: parsedBulk.errors,
        },
        { status: 400 },
      );
    }
    candidateSites = parsedBulk.sites.map((s) => ({
      ...s,
      linkedNewspaperId: null,
      active: true,
    }));
  } else if (Array.isArray(body?.sites)) {
    for (const rawItem of body.sites) {
      const parsed = CreateWordPressSiteSchema.safeParse(rawItem);
      if (!parsed.success) {
        return Response.json(
          {
            success: false,
            message: parsed.error.errors[0]?.message || 'Invalid WordPress site entry',
          },
          { status: 400 },
        );
      }
      candidateSites.push(parsed.data);
    }
  } else {
    const parsed = CreateWordPressSiteSchema.safeParse(body);
    if (!parsed.success) {
      return Response.json(
        {
          success: false,
          message: parsed.error.errors[0]?.message || 'Invalid WordPress site details',
        },
        { status: 400 },
      );
    }
    candidateSites = [parsed.data];
  }

  if (candidateSites.length === 0) {
    return Response.json(
      { success: false, message: 'Provide at least one WordPress site.' },
      { status: 400 },
    );
  }

  const existingSites = await readEncryptedJsonStore<StoredWordPressSite[]>('wp-sites.enc.json', []);
  const newspapers = await fetchBackendNewspapers(extractAuthHeaders(req));
  const newspaperMap = new Map(newspapers.map((n) => [String(n._id), n.name]));

  const created: IWordPressSite[] = [];
  const skipped: Array<{ siteUrl: string; reason: string }> = [];
  const now = new Date().toISOString();

  const newSiteRecords: Array<{ site: StoredWordPressSite; appPassword: string }> = [];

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

    if (
      existingSites.some((s) => {
        try {
          return getCanonicalWordPressSiteKey(s.siteUrl) === canonicalKey;
        } catch {
          return s.siteUrl.toLowerCase() === normalizedUrl.toLowerCase();
        }
      })
    ) {
      skipped.push({ siteUrl: normalizedUrl, reason: 'WordPress site is already added' });
      continue;
    }

    const trimmedPassword = item.appPassword.trim();
    const newSite: StoredWordPressSite = {
      _id: crypto.randomUUID(),
      name: item.name.trim(),
      siteUrl: normalizedUrl,
      username: item.username.trim(),
      encryptedAppPassword: encryptText(trimmedPassword),
      passwordHint: maskSecretHint(item.appPassword),
      defaultStatus: item.defaultStatus || 'publish',
      linkedNewspaperId: item.linkedNewspaperId || null,
      active: item.active ?? true,
      categories: [],
      lastCheckedAt: null,
      lastStatus: 'untested',
      lastError: null,
      createdBy: user.id,
      createdAt: now,
      updatedAt: now,
    };

    existingSites.unshift(newSite);
    newSiteRecords.push({ site: newSite, appPassword: trimmedPassword });
  }

  if (newSiteRecords.length === 0 && skipped.length > 0) {
    return Response.json(
      { success: false, message: skipped[0].reason, data: { created, skipped } },
      { status: 400 },
    );
  }

  if (newSiteRecords.length > 0) {
    await runWithConcurrency(newSiteRecords, 5, async ({ site, appPassword }) => {
      const compactPassword = appPassword.replace(/\s+/g, '');
      const candidateHeaders = [
        buildWordPressBasicAuthHeader(site.username, appPassword),
        ...(compactPassword && compactPassword !== appPassword
          ? [buildWordPressBasicAuthHeader(site.username, compactPassword)]
          : []),
      ];

      for (const authHeader of candidateHeaders) {
        try {
          const userRes = await fetchWpJsonWithMeta<{ id?: number; name?: string }>(
            `${site.siteUrl}/wp-json/wp/v2/users/me`,
            authHeader,
          );
          const resolvedUrl = extractWordPressBaseFromEndpointUrl(userRes.finalUrl);
          if (
            resolvedUrl &&
            resolvedUrl !== site.siteUrl &&
            !existingSites.some((s) => s.siteUrl === resolvedUrl && s._id !== site._id)
          ) {
            site.siteUrl = resolvedUrl;
          }

          try {
            const page1 = await fetchWpJson<WordPressCategoryLike[]>(
              `${site.siteUrl}/wp-json/wp/v2/categories?per_page=100&page=1`,
              authHeader,
            );
            const rawCats: WordPressCategoryLike[] = Array.isArray(page1) ? [...page1] : [];
            if (rawCats.length === 100) {
              const page2 = await fetchWpJson<WordPressCategoryLike[]>(
                `${site.siteUrl}/wp-json/wp/v2/categories?per_page=100&page=2`,
                authHeader,
              ).catch(() => []);
              if (Array.isArray(page2) && page2.length > 0) rawCats.push(...page2);
            }
            site.categories = extractWordPressCategoryNames(rawCats);
          } catch {
            site.categories = [];
          }

          site.lastStatus = 'connected';
          site.lastError = null;
          site.lastCheckedAt = new Date().toISOString();
          site.updatedAt = site.lastCheckedAt;
          break;
        } catch (err: any) {
          site.lastStatus = 'error';
          site.lastError = err?.message || 'Connection test failed';
          site.lastCheckedAt = new Date().toISOString();
          site.updatedAt = site.lastCheckedAt;
          if (!/401|not currently logged in/i.test(site.lastError || '')) {
            break;
          }
        }
      }

      created.push(serializeStoredSite(site, newspaperMap, true));
    });
  }

  await writeEncryptedJsonStore('wp-sites.enc.json', existingSites);

  return Response.json(
    {
      success: true,
      message:
        created.length === 1
          ? `Added WordPress site "${created[0].name}".`
          : `Added ${created.length} WordPress sites${skipped.length > 0 ? ` (${skipped.length} skipped)` : ''}.`,
      data: { created, skipped },
    },
    { status: 201 },
  );
}

export async function fallbackUpdateSite(
  req: NextRequest,
  user: SessionUser,
  id: string,
  body: any,
) {
  if (user.role !== UserRole.SUPER_ADMIN && user.role !== UserRole.MANAGER) {
    return Response.json(
      { success: false, message: 'Forbidden: Admin or Manager permission required' },
      { status: 403 },
    );
  }

  const parsed = UpdateWordPressSiteSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { success: false, message: parsed.error.errors[0]?.message || 'Validation failed' },
      { status: 400 },
    );
  }

  const sites = await readEncryptedJsonStore<StoredWordPressSite[]>('wp-sites.enc.json', []);
  const index = sites.findIndex((s) => s._id === id);
  if (index === -1) {
    return Response.json({ success: false, message: 'WordPress site not found' }, { status: 404 });
  }

  const site = { ...sites[index] };
  const updates = parsed.data;

  if (updates.name !== undefined) site.name = updates.name.trim();
  if (updates.siteUrl !== undefined) {
    const normalizedUrl = normalizeWordPressSiteUrl(updates.siteUrl);
    if (sites.some((s) => s.siteUrl === normalizedUrl && s._id !== id)) {
      return Response.json(
        { success: false, message: 'Another WordPress site uses this URL' },
        { status: 400 },
      );
    }
    site.siteUrl = normalizedUrl;
  }
  if (updates.username !== undefined) site.username = updates.username.trim();
  if (updates.appPassword !== undefined) {
    site.encryptedAppPassword = encryptText(updates.appPassword.trim());
    site.passwordHint = maskSecretHint(updates.appPassword);
  }
  if (updates.defaultStatus !== undefined) site.defaultStatus = updates.defaultStatus;
  if (updates.active !== undefined) site.active = updates.active;
  if (updates.linkedNewspaperId !== undefined) {
    site.linkedNewspaperId = updates.linkedNewspaperId || null;
  }
  site.updatedAt = new Date().toISOString();

  sites[index] = site;
  await writeEncryptedJsonStore('wp-sites.enc.json', sites);

  const newspapers = await fetchBackendNewspapers(extractAuthHeaders(req));
  const newspaperMap = new Map(newspapers.map((n) => [String(n._id), n.name]));

  return Response.json({
    success: true,
    message: 'WordPress site updated successfully',
    data: serializeStoredSite(site, newspaperMap, true),
  });
}

export async function fallbackDeleteSite(user: SessionUser, id: string) {
  if (user.role !== UserRole.SUPER_ADMIN && user.role !== UserRole.MANAGER) {
    return Response.json(
      { success: false, message: 'Forbidden: Admin or Manager permission required' },
      { status: 403 },
    );
  }

  const sites = await readEncryptedJsonStore<StoredWordPressSite[]>('wp-sites.enc.json', []);
  const target = sites.find((s) => s._id === id);
  if (!target) {
    return Response.json({ success: false, message: 'WordPress site not found' }, { status: 404 });
  }

  const nextSites = sites.filter((s) => s._id !== id);
  await writeEncryptedJsonStore('wp-sites.enc.json', nextSites);

  return Response.json({ success: true, message: `Removed "${target.name}"` });
}

export async function fallbackTestSiteConnection(user: SessionUser, id: string) {
  if (user.role !== UserRole.SUPER_ADMIN && user.role !== UserRole.MANAGER) {
    return Response.json(
      { success: false, message: 'Forbidden: Admin or Manager permission required' },
      { status: 403 },
    );
  }

  const sites = await readEncryptedJsonStore<StoredWordPressSite[]>('wp-sites.enc.json', []);
  const index = sites.findIndex((s) => s._id === id);
  if (index === -1) {
    return Response.json({ success: false, message: 'WordPress site not found' }, { status: 404 });
  }

  const site = { ...sites[index] };
  const safeBaseUrl = normalizeWordPressSiteUrl(site.siteUrl);
  const decryptedPassword = decryptText(site.encryptedAppPassword);
  const compactPassword = decryptedPassword.replace(/\s+/g, '');
  const candidateHeaders = [
    buildWordPressBasicAuthHeader(site.username, decryptedPassword),
    ...(compactPassword && compactPassword !== decryptedPassword.trim()
      ? [buildWordPressBasicAuthHeader(site.username, compactPassword)]
      : []),
  ];

  let connected = false;
  let wpUser: { id?: number; name?: string } | undefined;
  let categories: string[] = Array.isArray(site.categories) ? site.categories : [];
  let errorMsg = '';

  for (const authHeader of candidateHeaders) {
    try {
      const userRes = await fetchWpJsonWithMeta<{ id?: number; name?: string }>(
        `${safeBaseUrl}/wp-json/wp/v2/users/me`,
        authHeader,
      );
      wpUser = userRes.data;
      connected = true;

      const resolvedUrl = extractWordPressBaseFromEndpointUrl(userRes.finalUrl);
      if (resolvedUrl && resolvedUrl !== site.siteUrl && !sites.some((s) => s.siteUrl === resolvedUrl && s._id !== id)) {
        site.siteUrl = resolvedUrl;
      }

      try {
        const page1 = await fetchWpJson<WordPressCategoryLike[]>(
          `${site.siteUrl}/wp-json/wp/v2/categories?per_page=100&page=1`,
          authHeader,
        );
        const rawCats: WordPressCategoryLike[] = Array.isArray(page1) ? [...page1] : [];
        if (rawCats.length === 100) {
          const page2 = await fetchWpJson<WordPressCategoryLike[]>(
            `${site.siteUrl}/wp-json/wp/v2/categories?per_page=100&page=2`,
            authHeader,
          ).catch(() => []);
          if (Array.isArray(page2) && page2.length > 0) rawCats.push(...page2);
        }
        categories = extractWordPressCategoryNames(rawCats);
        site.categories = categories;
      } catch {
        // Categories informational only
      }
      break;
    } catch (err: any) {
      connected = false;
      errorMsg = err?.message || 'Connection test failed';
      if (!/401|not currently logged in/i.test(errorMsg)) {
        break;
      }
    }
  }

  site.lastCheckedAt = new Date().toISOString();
  site.lastStatus = connected ? 'connected' : 'error';
  site.lastError = connected ? null : errorMsg;
  site.updatedAt = site.lastCheckedAt;
  sites[index] = site;
  await writeEncryptedJsonStore('wp-sites.enc.json', sites);

  if (connected && categories.length > 0) {
    const cache = await readEncryptedJsonStore<Record<string, string[]>>(
      'wp-site-categories.enc.json',
      {},
    );
    cache[site._id] = categories;
    try {
      cache[normalizeWordPressSiteUrl(site.siteUrl)] = categories;
    } catch {
      // ignore invalid
    }
    await writeEncryptedJsonStore('wp-site-categories.enc.json', cache);
  }

  return Response.json({
    success: connected,
    message: connected
      ? `Connected as ${wpUser?.name || site.username} (${categories.length} categories found)`
      : errorMsg,
    data: {
      connected,
      wpUser,
      categoryCount: categories.length,
      categories: site.categories || [],
      siteUrl: site.siteUrl,
      lastStatus: site.lastStatus,
      lastCheckedAt: site.lastCheckedAt,
    },
  });
}

async function fetchUpstreamSitesList(
  req: NextRequest,
): Promise<IWordPressSite[] | null> {
  const authHeaders = extractAuthHeaders(req);
  if (Object.keys(authHeaders).length === 0) return null;
  try {
    const res = await fetch(`${getBackendOrigin()}/api/wordpress/sites`, {
      method: 'GET',
      headers: authHeaders,
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return null;
    const payload = await res.json().catch(() => null);
    return payload?.success && Array.isArray(payload.data)
      ? (payload.data as IWordPressSite[])
      : null;
  } catch {
    return null;
  }
}

export async function fallbackSyncSiteCategories(
  req: NextRequest,
  user: SessionUser,
) {
  const upstreamSites = await fetchUpstreamSitesList(req);
  const localStoredSites = await readEncryptedJsonStore<StoredWordPressSite[]>(
    'wp-sites.enc.json',
    [],
  );

  const includeAdminFields =
    user.role === UserRole.SUPER_ADMIN || user.role === UserRole.MANAGER;

  if (upstreamSites && upstreamSites.length > 0) {
    const cache = await readEncryptedJsonStore<Record<string, string[]>>(
      'wp-site-categories.enc.json',
      {},
    );
    let syncedSiteCount = 0;
    let failedSiteCount = 0;

    const updatedSites = await runWithConcurrency(upstreamSites, 2, async (site) => {
      await new Promise((resolve) => setTimeout(resolve, 250));
      try {
        const fetched = await fetchWpSiteCategories({ siteUrl: site.siteUrl });
        if (fetched.success) {
          syncedSiteCount += 1;
          cache[site._id] = fetched.categories;
          try {
            cache[normalizeWordPressSiteUrl(site.siteUrl)] = fetched.categories;
          } catch {
            // ignore
          }
          return {
            ...site,
            categories: fetched.categories,
            lastCheckedAt: new Date().toISOString(),
          };
        }
      } catch {
        // invalid URL or unreachable
      }
      failedSiteCount += 1;
      return site;
    });

    await writeEncryptedJsonStore('wp-site-categories.enc.json', cache);
    const mergedCategories = mergeUniqueWordPressCategories(
      [],
      updatedSites.map((s) => s.categories),
    );

    return Response.json({
      success: syncedSiteCount > 0,
      message:
        syncedSiteCount > 0
          ? `Synced ${mergedCategories.length} unique categories from ${syncedSiteCount} WordPress site(s)${failedSiteCount > 0 ? ` (${failedSiteCount} unreachable)` : ''}.`
          : 'Could not fetch categories from connected WordPress sites.',
      data: {
        sites: updatedSites,
        categories: mergedCategories,
        syncedSiteCount,
        failedSiteCount,
      },
    });
  }

  if (localStoredSites.length === 0) {
    return Response.json({
      success: true,
      message: 'No WordPress websites found to sync.',
      data: {
        sites: [],
        categories: [],
        syncedSiteCount: 0,
        failedSiteCount: 0,
      },
    });
  }

  const newspapers = await fetchBackendNewspapers(extractAuthHeaders(req));
  const newspaperMap = new Map(newspapers.map((n) => [String(n._id), n.name]));
  const cache = await readEncryptedJsonStore<Record<string, string[]>>(
    'wp-site-categories.enc.json',
    {},
  );
  let syncedSiteCount = 0;
  let failedSiteCount = 0;

  await runWithConcurrency(localStoredSites, 5, async (site) => {
    let appPassword: string | undefined;
    try {
      appPassword = decryptText(site.encryptedAppPassword);
    } catch {
      appPassword = undefined;
    }

    try {
      const fetched = await fetchWpSiteCategories({
        siteUrl: site.siteUrl,
        username: site.username,
        appPassword,
      });
      if (fetched.success) {
        syncedSiteCount += 1;
        site.categories = fetched.categories;
        site.lastCheckedAt = new Date().toISOString();
        site.updatedAt = site.lastCheckedAt;
        cache[site._id] = fetched.categories;
        try {
          cache[normalizeWordPressSiteUrl(site.siteUrl)] = fetched.categories;
        } catch {
          // ignore
        }
        return;
      }
    } catch {
      // unreachable
    }
    failedSiteCount += 1;
  });

  await Promise.all([
    writeEncryptedJsonStore('wp-sites.enc.json', localStoredSites),
    writeEncryptedJsonStore('wp-site-categories.enc.json', cache),
  ]);

  const serializedSites = localStoredSites.map((s) =>
    serializeStoredSite(s, newspaperMap, includeAdminFields),
  );
  const mergedCategories = mergeUniqueWordPressCategories(
    [],
    serializedSites.map((s) => s.categories),
  );

  return Response.json({
    success: syncedSiteCount > 0,
    message:
      syncedSiteCount > 0
        ? `Synced ${mergedCategories.length} unique categories from ${syncedSiteCount} WordPress site(s)${failedSiteCount > 0 ? ` (${failedSiteCount} unreachable)` : ''}.`
        : 'Could not fetch categories from connected WordPress sites.',
    data: {
      sites: serializedSites,
      categories: mergedCategories,
      syncedSiteCount,
      failedSiteCount,
    },
  });
}

async function resolveOrCreateNewspaperViaApi(
  authHeaders: Record<string, string>,
  userRole: UserRole,
  newspapers: Array<{ _id: string; name: string; websiteUrl: string; active: boolean }>,
  site: StoredWordPressSite,
  publishedUrl: string,
): Promise<{ _id: string; name: string } | null> {
  if (site.linkedNewspaperId) {
    const linked = newspapers.find((n) => String(n._id) === site.linkedNewspaperId && n.active);
    if (linked) return { _id: String(linked._id), name: linked.name };
  }

  const matched = matchNewspaperByUrl(publishedUrl, newspapers, { siteName: site.name });
  if (matched) {
    return { _id: String(matched._id), name: matched.name || site.name };
  }

  if (userRole === UserRole.SUPER_ADMIN) {
    try {
      const createRes = await fetch(`${getBackendOrigin()}/api/newspapers`, {
        method: 'POST',
        headers: {
          ...authHeaders,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: site.name,
          websiteUrl: site.siteUrl,
        }),
        signal: AbortSignal.timeout(8000),
      });
      const payload = await createRes.json().catch(() => null);
      if (createRes.ok && payload?.success && payload?.data?._id) {
        const created = {
          _id: String(payload.data._id),
          name: String(payload.data.name || site.name),
          websiteUrl: site.siteUrl,
          active: true,
        };
        newspapers.push(created);
        return { _id: created._id, name: created.name };
      }
    } catch {
      return null;
    }
  }

  return null;
}

async function findExistingRecentWpPost(
  baseUrl: string,
  candidateAuthHeaders: string[],
  title: string,
): Promise<{ id: number; link: string; status: string } | null> {
  const query = title.trim().slice(0, 100);
  if (!query) return null;

  const endpoints = [
    `${baseUrl}/wp-json/wp/v2/posts?search=${encodeURIComponent(query)}&per_page=10&status=publish,draft,pending,future`,
    `${baseUrl}/wp-json/wp/v2/posts?search=${encodeURIComponent(query)}&per_page=10`,
  ];

  for (const authHeader of candidateAuthHeaders) {
    for (const url of endpoints) {
      try {
        const posts = await fetchWpJson<WordPressExistingPostLike[]>(
          url,
          authHeader,
          { method: 'GET' },
          7000,
        );
        const duplicate = findRecentDuplicateWordPressPost(posts, title);
        if (duplicate) return duplicate;
        return null;
      } catch (err: any) {
        if (/401|not currently logged in/i.test(err?.message || '')) {
          break;
        }
      }
    }
  }

  return null;
}

export async function fallbackPublishBroadcast(
  req: NextRequest,
  user: SessionUser,
  body: any,
) {
  const parsed = WordPressBroadcastSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      {
        success: false,
        message: parsed.error.errors[0]?.message || 'Validation failed',
      },
      { status: 400 },
    );
  }

  const input = parsed.data;
  const allSites = await readEncryptedJsonStore<StoredWordPressSite[]>('wp-sites.enc.json', []);
  const selectedIds = new Set(input.siteIds);
  const targetSites = deduplicateWordPressSitesByUrl(
    allSites.filter((s) => selectedIds.has(s._id) && s.active),
  );

  if (targetSites.length === 0) {
    return Response.json(
      { success: false, message: 'No active WordPress sites matched your selection.' },
      { status: 400 },
    );
  }

  const cleanIdempotencyKey =
    typeof input.idempotencyKey === 'string' && input.idempotencyKey.trim()
      ? input.idempotencyKey.trim()
      : null;
  const sortedIdsKey = targetSites
    .map((s) => s._id)
    .sort()
    .join(',');
  const fingerprintKey = `${user.id}::${normalizeWordPressPostTitle(input.title)}::${input.category.trim().toLowerCase()}::${input.status}::${sortedIdsKey}`;
  const lockKeys = [
    ...(cleanIdempotencyKey ? [`idem:${user.id}:${cleanIdempotencyKey}`] : []),
    `fp:${fingerprintKey}`,
  ];

  for (const lockKey of lockKeys) {
    const existingLock = fallbackBroadcastLocks.get(lockKey);
    if (existingLock) {
      const sharedBroadcast = await existingLock;
      return Response.json(
        {
          success: sharedBroadcast.publishedCount > 0,
          message:
            sharedBroadcast.publishedCount > 0
              ? `Published to ${sharedBroadcast.publishedCount}/${sharedBroadcast.results.length} WordPress sites${sharedBroadcast.autoSubmit ? ` and auto-submitted ${sharedBroadcast.submittedCount} links` : ''}.`
              : 'Failed to publish to selected WordPress sites. Check individual errors below.',
          data: sharedBroadcast,
        },
        { status: 200 },
      );
    }
  }

  const historySnapshot = await readEncryptedJsonStore<IWordPressBroadcast[]>('wp-history.enc.json', []);
  const normalizedTargetTitle = normalizeWordPressPostTitle(input.title);
  const nowMs = Date.now();
  const recentDuplicate = historySnapshot.find((entry) => {
    if (entry.authorId !== user.id || entry.publishedCount <= 0) return false;
    if (entry.status !== input.status) return false;
    if (normalizeWordPressPostTitle(entry.title) !== normalizedTargetTitle) return false;
    const createdMs = Date.parse(entry.createdAt);
    return Number.isFinite(createdMs) && nowMs - createdMs <= 90 * 1000;
  });
  if (recentDuplicate) {
    return Response.json(
      {
        success: true,
        message: `Already published "${recentDuplicate.title}" across ${recentDuplicate.publishedCount} WordPress sites (duplicate broadcast prevented).`,
        data: recentDuplicate,
      },
      { status: 200 },
    );
  }

  const authHeaders = extractAuthHeaders(req);
  const newspapers = await fetchBackendNewspapers(authHeaders);
  const htmlContent = formatPostContentToWordPressHtml(input.content);

  const runBroadcast = async (): Promise<IWordPressBroadcast> => {
    const results = await runWithConcurrency<StoredWordPressSite, IWordPressSitePublishResult>(
      targetSites,
      PUBLISH_CONCURRENCY,
      async (site) => {
        const safeBaseUrl = normalizeWordPressSiteUrl(site.siteUrl);
        const siteLockKey = `${getCanonicalWordPressSiteKey(safeBaseUrl)}::${normalizedTargetTitle}`;
        const existingSiteLock = fallbackSitePublishLocks.get(siteLockKey);
        if (existingSiteLock) {
          return existingSiteLock;
        }

        const runSingleSite = async (): Promise<IWordPressSitePublishResult> => {
          const itemResult: IWordPressSitePublishResult = {
            siteId: site._id,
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
            newspaperId: site.linkedNewspaperId || null,
            submitMessage: null,
          };

          try {
            const appPassword = decryptText(site.encryptedAppPassword);
            const compactPassword = appPassword.replace(/\s+/g, '');
            const candidateAuthHeaders = [
              buildWordPressBasicAuthHeader(site.username, appPassword),
              ...(compactPassword && compactPassword !== appPassword.trim()
                ? [buildWordPressBasicAuthHeader(site.username, compactPassword)]
                : []),
            ];
            let activeBaseUrl = safeBaseUrl;
            let activeAuthHeader = candidateAuthHeaders[0];

            let categoryId: number | null = null;
            try {
              const catRes = await fetchWpJsonWithMeta<WordPressCategoryLike[]>(
                `${activeBaseUrl}/wp-json/wp/v2/categories?per_page=100`,
                activeAuthHeader,
              );
              activeBaseUrl = extractWordPressBaseFromEndpointUrl(catRes.finalUrl) || activeBaseUrl;
              categoryId = resolveWordPressCategoryMatch(input.category, catRes.data);
            } catch {
              // Optional
            }

            let createdPost: {
              id?: number;
              link?: string;
              guid?: { rendered?: string };
              status?: string;
              date_gmt?: string;
              date?: string;
            } | null = null;

            const existingWpPost = await findExistingRecentWpPost(
              activeBaseUrl,
              candidateAuthHeaders,
              input.title,
            );

            if (existingWpPost) {
              createdPost = {
                id: existingWpPost.id,
                link: existingWpPost.link,
                status: existingWpPost.status,
              };
            } else {
              let featuredMediaId: number | null = null;
              if (input.featuredImageData?.trim() || input.featuredImageUrl?.trim()) {
                try {
                  featuredMediaId = await uploadFeaturedMedia(
                    activeBaseUrl,
                    candidateAuthHeaders,
                    {
                      imageUrl: input.featuredImageUrl,
                      imageData: input.featuredImageData,
                      imageName: input.featuredImageName,
                      title: input.title,
                    },
                  );
                } catch {
                  // Optional
                }
              }

              let tagIds: number[] = [];
              if (Array.isArray(input.tags) && input.tags.length > 0) {
                tagIds = await resolveTagIds(activeBaseUrl, activeAuthHeader, input.tags);
              }

              const wpBody: Record<string, unknown> = {
                title: input.title.trim(),
                content: htmlContent,
                status: input.status || site.defaultStatus || 'publish',
              };
              if (categoryId) wpBody.categories = [categoryId];
              if (featuredMediaId) wpBody.featured_media = featuredMediaId;
              if (tagIds.length > 0) wpBody.tags = tagIds;

              let lastPublishErr: Error | null = null;

              for (const authHeader of candidateAuthHeaders) {
                activeAuthHeader = authHeader;
                try {
                  createdPost = await fetchWpJson<{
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
                  lastPublishErr = null;
                  break;
                } catch (err: any) {
                  lastPublishErr = err instanceof Error ? err : new Error(String(err || 'Publish failed'));
                  if (!/401|not currently logged in/i.test(lastPublishErr.message)) {
                    break;
                  }
                }
              }

              if (lastPublishErr || !createdPost) {
                throw lastPublishErr || new Error('Failed to publish post to WordPress');
              }
            }

            const publishedUrl = createdPost.link || createdPost.guid?.rendered || '';
            if (!publishedUrl) {
              throw new Error('WordPress did not return a published post URL');
            }

            itemResult.publishSuccess = true;
            itemResult.wpPostId = createdPost.id ?? null;
            itemResult.publishedUrl = publishedUrl;
            itemResult.wpStatus = createdPost.status || input.status || site.defaultStatus || 'publish';

            site.lastStatus = 'connected';
            site.lastError = null;
            site.lastCheckedAt = new Date().toISOString();

            if (input.autoSubmit && itemResult.wpStatus === 'publish') {
              itemResult.autoSubmitAttempted = true;
              const newspaper = await resolveOrCreateNewspaperViaApi(
                authHeaders,
                user.role,
                newspapers,
                site,
                publishedUrl,
              );

              if (!newspaper) {
                itemResult.submitMessage =
                  'Published to WordPress, but no matching Newspaper portal was found in NewsWork.';
              } else {
                itemResult.newspaperId = newspaper._id;
                const publishedAt = createdPost.date_gmt
                  ? `${createdPost.date_gmt}Z`
                  : new Date().toISOString();

                const submitRes = await fetch(`${getBackendOrigin()}/api/submissions/news`, {
                  method: 'POST',
                  headers: {
                    ...authHeaders,
                    'Content-Type': 'application/json',
                  },
                  body: JSON.stringify({
                    newspaperId: newspaper._id,
                    title: input.title.trim(),
                    newsUrl: publishedUrl,
                    category: input.category,
                    publishedAt,
                    notes: `Auto-published via WordPress Multi-Site (${site.name})`,
                  }),
                  signal: AbortSignal.timeout(10000),
                });
                const submitJson = await submitRes.json().catch(() => null);
                if (submitRes.ok && submitJson?.success) {
                  itemResult.submitSuccess = true;
                  itemResult.submissionId = submitJson.data?._id ? String(submitJson.data._id) : null;
                  itemResult.submitMessage = `Auto-submitted to ${newspaper.name}`;
                } else if (submitRes.status === 403) {
                  itemResult.submitMessage =
                    'Published to WordPress. Auto-submit for Admin requires updating the backend API or posting as a Worker.';
                } else {
                  itemResult.submitMessage =
                    submitJson?.message || 'Published to WordPress, but auto-submit failed';
                }
              }
            } else if (input.autoSubmit && itemResult.wpStatus !== 'publish') {
              itemResult.submitMessage = 'Saved as draft on WordPress';
            }
          } catch (err: any) {
            const msg = err?.message || 'Failed to publish to WordPress site';
            itemResult.publishError = msg;
            site.lastStatus = 'error';
            site.lastError = msg;
            site.lastCheckedAt = new Date().toISOString();
          }

          return itemResult;
        };

        const sitePromise = runSingleSite().finally(() => {
          fallbackSitePublishLocks.delete(siteLockKey);
        });
        fallbackSitePublishLocks.set(siteLockKey, sitePromise);
        return sitePromise;
      },
    );

    // Persist updated site health timestamps/statuses
    const updatedMap = new Map(targetSites.map((s) => [s._id, s]));
    const savedSites = allSites.map((s) => updatedMap.get(s._id) || s);
    await writeEncryptedJsonStore('wp-sites.enc.json', savedSites);

    const publishedCount = results.filter((r) => r.publishSuccess).length;
    const submittedCount = results.filter((r) => r.submitSuccess).length;
    const failedCount = results.filter((r) => !r.publishSuccess).length;

    const nowIso = new Date().toISOString();
    const broadcast: IWordPressBroadcast = {
      _id: crypto.randomUUID(),
      title: input.title.trim(),
      content: input.content,
      category: input.category,
      tags: Array.isArray(input.tags) ? input.tags : [],
      featuredImageUrl: input.featuredImageUrl?.trim() ? input.featuredImageUrl.trim() : null,
      status: input.status,
      autoSubmit: input.autoSubmit,
      authorId: user.id,
      authorName: user.name,
      creditWorkerId: user.id,
      creditWorkerName: user.name,
      totalSites: results.length,
      publishedCount,
      submittedCount,
      failedCount,
      results,
      lastEditedByName: null,
      editCount: 0,
      updatedAt: nowIso,
      createdAt: nowIso,
    };

    const history = await readEncryptedJsonStore<IWordPressBroadcast[]>('wp-history.enc.json', []);
    history.unshift(broadcast);
    await writeEncryptedJsonStore('wp-history.enc.json', history.slice(0, 100));
    return broadcast;
  };

  const lockPromise = runBroadcast().finally(() => {
    for (const lockKey of lockKeys) {
      fallbackBroadcastLocks.delete(lockKey);
    }
  });
  for (const lockKey of lockKeys) {
    fallbackBroadcastLocks.set(lockKey, lockPromise);
  }

  const broadcast = await lockPromise;

  return Response.json(
    {
      success: broadcast.publishedCount > 0,
      message:
        broadcast.publishedCount > 0
          ? `Published to ${broadcast.publishedCount}/${broadcast.results.length} WordPress sites${input.autoSubmit ? ` and auto-submitted ${broadcast.submittedCount} links` : ''}.`
          : 'Failed to publish to selected WordPress sites. Check individual errors below.',
      data: broadcast,
    },
    { status: 201 },
  );
}

export async function fallbackGetHistory(req: NextRequest, user: SessionUser) {
  const limitNum = Math.min(100, Math.max(1, parseInt(req.nextUrl.searchParams.get('limit') || '50', 10) || 50));
  const history = await readEncryptedJsonStore<IWordPressBroadcast[]>('wp-history.enc.json', []);
  const scoped =
    user.role === UserRole.WORKER
      ? history.filter((item) => item.authorId === user.id || item.creditWorkerId === user.id)
      : history;

  return Response.json({
    success: true,
    data: scoped.slice(0, limitNum),
  });
}

async function resolveFallbackExistingWpPostId(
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
    lookupUrls.push(`${baseUrl}/wp-json/wp/v2/posts?slug=${encodeURIComponent(slug)}`);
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
        const posts = await fetchWpJson<WordPressExistingPostLike[]>(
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

export async function fallbackGetBroadcastById(user: SessionUser, id: string) {
  const history = await readEncryptedJsonStore<IWordPressBroadcast[]>('wp-history.enc.json', []);
  const target = history.find((item) => item._id === id);
  if (!target) {
    return Response.json(
      { success: false, message: 'Published broadcast not found' },
      { status: 404 },
    );
  }
  if (!canUserEditWordPressBroadcast(user, target)) {
    return Response.json(
      {
        success: false,
        message: 'Forbidden: You can only view or edit your own published posts.',
      },
      { status: 403 },
    );
  }
  return Response.json({ success: true, data: target });
}

export async function fallbackUpdateBroadcast(
  req: NextRequest,
  user: SessionUser,
  id: string,
  body: any,
) {
  const parsed = WordPressBroadcastUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      {
        success: false,
        message: parsed.error.errors[0]?.message || 'Validation failed',
      },
      { status: 400 },
    );
  }

  const existingLock = fallbackUpdateLocks.get(id);
  if (existingLock) {
    const shared = await existingLock;
    return Response.json(
      {
        success: shared.updatedCount > 0,
        message:
          shared.updatedCount > 0
            ? `Updated ${shared.updatedCount} WordPress site(s) in place (duplicate prevented).`
            : 'Update completed without changing any posts.',
        data: shared.broadcast,
      },
      { status: 200 },
    );
  }

  const history = await readEncryptedJsonStore<IWordPressBroadcast[]>('wp-history.enc.json', []);
  const idx = history.findIndex((item) => item._id === id);
  if (idx === -1) {
    return Response.json(
      {
        success: false,
        message:
          'This post is stored on the main API server, which needs the latest update endpoint deployed to edit remotely.',
      },
      { status: 404 },
    );
  }

  const existingBroadcast = history[idx];
  if (!canUserEditWordPressBroadcast(user, existingBroadcast)) {
    return Response.json(
      {
        success: false,
        message: 'Forbidden: You can only edit posts you published.',
      },
      { status: 403 },
    );
  }

  const input = parsed.data;
  const allSites = await readEncryptedJsonStore<StoredWordPressSite[]>('wp-sites.enc.json', []);
  const siteMap = new Map(allSites.map((s) => [s._id, s]));
  const htmlContent = formatPostContentToWordPressHtml(input.content);

  const runUpdate = async () => {
    let updatedCount = 0;
    let failedCount = 0;

    const updatedResults = await runWithConcurrency(
      existingBroadcast.results,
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
          const safeBaseUrl = normalizeWordPressSiteUrl(site.siteUrl);
          const appPassword = decryptText(site.encryptedAppPassword);
          const compactPassword = appPassword.replace(/\s+/g, '');
          const candidateAuthHeaders = [
            buildWordPressBasicAuthHeader(site.username, appPassword),
            ...(compactPassword && compactPassword !== appPassword.trim()
              ? [buildWordPressBasicAuthHeader(site.username, compactPassword)]
              : []),
          ];
          let activeBaseUrl = safeBaseUrl;
          let activeAuthHeader = candidateAuthHeaders[0];

          const wpPostId = await resolveFallbackExistingWpPostId(
            activeBaseUrl,
            candidateAuthHeaders,
            existing,
            existingBroadcast.title,
          );
          if (!wpPostId) {
            failedCount += 1;
            return {
              ...existing,
              publishError:
                'Could not locate existing WordPress post ID to update (skipped to prevent creating a duplicate post).',
            };
          }

          let categoryId: number | null = null;
          try {
            const catRes = await fetchWpJsonWithMeta<WordPressCategoryLike[]>(
              `${activeBaseUrl}/wp-json/wp/v2/categories?per_page=100`,
              activeAuthHeader,
            );
            activeBaseUrl = extractWordPressBaseFromEndpointUrl(catRes.finalUrl) || activeBaseUrl;
            categoryId = resolveWordPressCategoryMatch(input.category, catRes.data);
          } catch {
            // Optional
          }

          const wpBody: Record<string, unknown> = {
            title: input.title.trim(),
            content: htmlContent,
            status: input.status || existing.wpStatus || site.defaultStatus || 'publish',
          };
          if (categoryId) wpBody.categories = [categoryId];

          if (input.removeFeaturedImage) {
            wpBody.featured_media = 0;
          } else if (input.featuredImageData?.trim() || input.featuredImageUrl?.trim()) {
            try {
              const featuredMediaId = await uploadFeaturedMedia(
                activeBaseUrl,
                candidateAuthHeaders,
                {
                  imageUrl: input.featuredImageUrl,
                  imageData: input.featuredImageData,
                  imageName: input.featuredImageName,
                  title: input.title,
                },
              );
              if (featuredMediaId) {
                wpBody.featured_media = featuredMediaId;
              }
            } catch {
              // Keep existing featured image if replacement fails
            }
          }

          if (Array.isArray(input.tags)) {
            const tagIds =
              input.tags.length > 0
                ? await resolveTagIds(activeBaseUrl, activeAuthHeader, input.tags)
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
              updatedPost = await fetchWpJson<{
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
            failedCount += 1;
            return {
              ...existing,
              wpPostId,
              publishError: lastErr?.message || 'Failed to update existing WordPress post',
            };
          }

          updatedCount += 1;
          return {
            ...existing,
            wpPostId: normalizePositiveWpPostId(updatedPost.id) || wpPostId,
            publishedUrl: updatedPost.link || updatedPost.guid?.rendered || existing.publishedUrl,
            wpStatus: updatedPost.status || (wpBody.status as string),
            publishError: null,
            submitMessage: existing.submitSuccess
              ? 'Updated in WordPress & synced'
              : existing.submitMessage,
          };
        } catch (err: any) {
          failedCount += 1;
          return {
            ...existing,
            publishError: err?.message || 'Failed to update WordPress post',
          };
        }
      },
    );

    const nextBroadcast: IWordPressBroadcast = {
      ...existingBroadcast,
      title: updatedCount > 0 ? input.title.trim() : existingBroadcast.title,
      content: updatedCount > 0 ? input.content : existingBroadcast.content,
      category: updatedCount > 0 ? input.category : existingBroadcast.category,
      tags:
        updatedCount > 0
          ? Array.isArray(input.tags)
            ? input.tags
            : existingBroadcast.tags || []
          : existingBroadcast.tags,
      featuredImageUrl:
        updatedCount > 0
          ? input.removeFeaturedImage
            ? null
            : input.featuredImageUrl?.trim() || existingBroadcast.featuredImageUrl || null
          : existingBroadcast.featuredImageUrl,
      status: updatedCount > 0 ? input.status : existingBroadcast.status,
      results: updatedResults,
      lastEditedByName: updatedCount > 0 ? user.name : existingBroadcast.lastEditedByName,
      editCount:
        updatedCount > 0 ? (existingBroadcast.editCount || 0) + 1 : existingBroadcast.editCount || 0,
      updatedAt: updatedCount > 0 ? new Date().toISOString() : existingBroadcast.updatedAt,
    };

    if (updatedCount > 0) {
      const latestHistory = await readEncryptedJsonStore<IWordPressBroadcast[]>(
        'wp-history.enc.json',
        [],
      );
      const nextIdx = latestHistory.findIndex((item) => item._id === id);
      if (nextIdx !== -1) {
        latestHistory[nextIdx] = nextBroadcast;
        await writeEncryptedJsonStore('wp-history.enc.json', latestHistory);
      }
    }

    return { broadcast: nextBroadcast, updatedCount, failedCount };
  };

  const lockPromise = runUpdate().finally(() => {
    fallbackUpdateLocks.delete(id);
  });
  fallbackUpdateLocks.set(id, lockPromise);

  const outcome = await lockPromise;

  return Response.json(
    {
      success: outcome.updatedCount > 0,
      message:
        outcome.updatedCount > 0
          ? `Updated ${outcome.updatedCount} WordPress site(s) in place${outcome.failedCount > 0 ? ` (${outcome.failedCount} failed)` : ''} — no duplicate posts created.`
          : outcome.broadcast.results.find((r) => r.publishError)?.publishError ||
            'Could not update existing WordPress posts. No duplicate posts were created.',
      data: outcome.broadcast,
    },
    { status: outcome.updatedCount > 0 ? 200 : 400 },
  );
}

export async function fallbackDeleteBroadcast(user: SessionUser, id: string) {
  const existingLock = fallbackDeleteLocks.get(id);
  if (existingLock) {
    const shared = await existingLock;
    return Response.json(
      {
        success: shared.summary.failedCount === 0 || shared.totalRemoved > 0,
        message: shared.summary.message,
        data: shared.payload,
      },
      { status: shared.summary.failedCount === 0 || shared.totalRemoved > 0 ? 200 : 400 },
    );
  }

  const history = await readEncryptedJsonStore<IWordPressBroadcast[]>('wp-history.enc.json', []);
  const idx = history.findIndex((item) => item._id === id);
  if (idx === -1) {
    return Response.json(
      {
        success: false,
        message:
          'This post is stored on the main API server, which needs the latest delete endpoint deployed to delete remotely.',
      },
      { status: 404 },
    );
  }

  const existingBroadcast = history[idx];
  if (!canUserEditWordPressBroadcast(user, existingBroadcast)) {
    return Response.json(
      {
        success: false,
        message: 'Forbidden: You can only delete posts you published.',
      },
      { status: 403 },
    );
  }

  const allSites = await readEncryptedJsonStore<StoredWordPressSite[]>('wp-sites.enc.json', []);
  const siteMap = new Map(allSites.map((s) => [s._id, s]));

  const runDelete = async () => {
    let deletedCount = 0;
    let alreadyMissingCount = 0;
    let failedCount = 0;

    const updatedResults = await runWithConcurrency(
      existingBroadcast.results,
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
          const safeBaseUrl = normalizeWordPressSiteUrl(site.siteUrl);
          const appPassword = decryptText(site.encryptedAppPassword);
          const compactPassword = appPassword.replace(/\s+/g, '');
          const candidateAuthHeaders = [
            buildWordPressBasicAuthHeader(site.username, appPassword),
            ...(compactPassword && compactPassword !== appPassword.trim()
              ? [buildWordPressBasicAuthHeader(site.username, compactPassword)]
              : []),
          ];

          const wpPostId = await resolveFallbackExistingWpPostId(
            safeBaseUrl,
            candidateAuthHeaders,
            existing,
            existingBroadcast.title,
          );
          if (!wpPostId) {
            failedCount += 1;
            return {
              ...existing,
              publishError: 'Could not locate existing WordPress post ID to delete.',
            };
          }

          const deleteUrl = `${safeBaseUrl}/wp-json/wp/v2/posts/${wpPostId}?force=true`;
          let deleted = false;
          let alreadyMissing = false;
          let lastErrMsg = 'Failed to delete post from WordPress';

          for (const authHeader of candidateAuthHeaders) {
            try {
              let attempt = await fetchWpWithRedirects(
                deleteUrl,
                authHeader,
                { method: 'DELETE' },
                WP_PUBLISH_TIMEOUT_MS,
              );

              if (attempt.res.status === 410) {
                deleted = true;
                alreadyMissing = true;
                break;
              }

              if (attempt.res.status === 405) {
                attempt = await fetchWpWithRedirects(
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
                const restRouteUrl = toRestRouteUrl(attempt.finalUrl);
                if (restRouteUrl) {
                  attempt = await fetchWpWithRedirects(
                    restRouteUrl,
                    authHeader,
                    { method: 'DELETE' },
                    WP_PUBLISH_TIMEOUT_MS,
                  );
                  text = await attempt.res.text();
                }
              }

              if (attempt.res.ok) {
                deleted = true;
                break;
              }

              if (attempt.res.status === 404 || isWordPressPostAlreadyDeletedError(attempt.res.status, text)) {
                deleted = true;
                alreadyMissing = true;
                break;
              }

              lastErrMsg = formatWpError(attempt.res.status, text);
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

          if (deleted) {
            if (alreadyMissing) {
              alreadyMissingCount += 1;
            } else {
              deletedCount += 1;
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
              submitMessage: alreadyMissing
                ? 'Already removed from WordPress'
                : 'Deleted from WordPress',
            };
          }

          failedCount += 1;
          return {
            ...existing,
            wpPostId,
            publishError: lastErrMsg,
          };
        } catch (err: any) {
          failedCount += 1;
          return {
            ...existing,
            publishError: err?.message || 'Failed to delete WordPress post',
          };
        }
      },
    );

    const summary = summarizeWordPressDeleteOutcome({
      deletedCount,
      alreadyMissingCount,
      failedCount,
    });
    const totalRemoved = deletedCount + alreadyMissingCount;

    const latestHistory = await readEncryptedJsonStore<IWordPressBroadcast[]>(
      'wp-history.enc.json',
      [],
    );
    let updatedBroadcast: IWordPressBroadcast | null = null;
    if (summary.removedBroadcast) {
      await writeEncryptedJsonStore(
        'wp-history.enc.json',
        latestHistory.filter((item) => item._id !== id),
      );
    } else {
      updatedBroadcast = {
        ...existingBroadcast,
        results: updatedResults,
        publishedCount: updatedResults.filter((r) => r.publishSuccess).length,
        submittedCount: updatedResults.filter((r) => r.submitSuccess).length,
        failedCount: updatedResults.filter(
          (r) => !r.publishSuccess && r.wpStatus !== 'deleted',
        ).length,
        updatedAt: new Date().toISOString(),
      };
      const nextIdx = latestHistory.findIndex((item) => item._id === id);
      if (nextIdx !== -1) {
        latestHistory[nextIdx] = updatedBroadcast;
        await writeEncryptedJsonStore('wp-history.enc.json', latestHistory);
      }
    }

    return {
      summary,
      totalRemoved,
      payload: {
        deletedId: id,
        removedBroadcast: summary.removedBroadcast,
        deletedCount,
        alreadyMissingCount,
        failedCount,
        broadcast: updatedBroadcast,
      },
    };
  };

  const lockPromise = runDelete().finally(() => {
    fallbackDeleteLocks.delete(id);
  });
  fallbackDeleteLocks.set(id, lockPromise);

  const outcome = await lockPromise;
  return Response.json(
    {
      success: outcome.summary.failedCount === 0 || outcome.totalRemoved > 0,
      message: outcome.summary.message,
      data: outcome.payload,
    },
    { status: outcome.summary.failedCount === 0 || outcome.totalRemoved > 0 ? 200 : 400 },
  );
}

