import crypto from 'node:crypto';
import { existsSync, openAsBlob } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { NextRequest } from 'next/server';
import {
  CreateFacebookPublisherPageSchema,
  ExchangePermanentFacebookTokensSchema,
  FACEBOOK_GRAPH_API_VERSION,
  FacebookVideoBroadcastSchema,
  FacebookVideoBroadcastUpdateSchema,
  MAX_FACEBOOK_VIDEO_UPLOAD_BYTES,
  UpdateFacebookPublisherPageSchema,
  UserRole,
  assertSafeExternalVideoUrl,
  buildFacebookVideoUrl,
  canUserEditFacebookVideoBroadcast,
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
  normalizeFacebookPageUrl,
  normalizeFacebookPostTitle,
  parseBulkFacebookPagesText,
  parseWatermarkLogoDataUrl,
  summarizeFacebookVideoDeleteOutcome,
  type FacebookWatermarkPosition,
  type IFacebookPublisherPage,
  type IFacebookVideoBroadcast,
  type IFacebookVideoPublishResult,
  type MetaVideoStatusApiResponse,
  type MetaVideoStatusCheckResult,
} from '@newswork/shared';
import {
  extractAuthHeaders,
  getBackendOrigin,
  verifySessionUser,
  type SessionUser,
} from './wordpress-server';
import {
  downloadSafeExternalVideoBuffer,
  stampWatermarkOnVideoToTempFile,
} from './video-watermark';
import type { ResolvedSessionVideoFile } from './fb-chunk-upload';

const GRAPH_TIMEOUT_MS = 20000;
const GRAPH_VIDEO_TIMEOUT_MS = 300000;
const CONCURRENCY = 2;

const fallbackBroadcastLocks = new Map<string, Promise<IFacebookVideoBroadcast>>();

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

interface StoredFacebookPublisherPage {
  _id: string;
  name: string;
  fbPageId: string;
  pageUrl: string;
  category: string;
  encryptedAccessToken: string;
  tokenHint: string;
  defaultStatus: 'publish' | 'draft';
  linkedFacebookPageId?: string | null;
  watermarkLogoDataUrl?: string | null;
  watermarkPosition?: FacebookWatermarkPosition;
  watermarkScalePct?: number;
  watermarkOpacity?: number;
  active: boolean;
  lastCheckedAt?: string | null;
  lastStatus: 'connected' | 'error' | 'untested';
  lastError?: string | null;
  followerCount?: number | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

const memoryFallbackFiles = new Map<string, string>();
let cachedLocalKeyBytes: Buffer | null = null;

function resolveWebDataRootDir(): string {
  const cwd = process.cwd();
  if (existsSync(path.join(cwd, 'apps', 'web', 'package.json'))) {
    return path.join(cwd, 'apps', 'web', '.data');
  }
  return path.join(cwd, '.data');
}

async function getPersistentEncryptionKeyBytes(): Promise<Buffer> {
  const configured = (
    process.env.FB_ENCRYPTION_KEY ||
    process.env.WP_ENCRYPTION_KEY ||
    process.env.JWT_SECRET ||
    ''
  ).trim();
  if (configured) {
    return crypto.createHash('sha256').update(configured).digest();
  }
  if (cachedLocalKeyBytes) return cachedLocalKeyBytes;

  const keyFileCandidates = [
    path.join(resolveWebDataRootDir(), '.fb-local-key'),
    path.join('/tmp', 'newswork-fb-data', '.fb-local-key'),
  ];
  for (const keyPath of keyFileCandidates) {
    try {
      const hex = (await fs.readFile(keyPath, 'utf8')).trim();
      if (/^[0-9a-f]{64}$/i.test(hex)) {
        cachedLocalKeyBytes = Buffer.from(hex, 'hex');
        return cachedLocalKeyBytes;
      }
    } catch {
      // Key file not created yet
    }
  }

  const generated = crypto.randomBytes(32);
  cachedLocalKeyBytes = generated;
  for (const keyPath of keyFileCandidates) {
    try {
      await fs.mkdir(path.dirname(keyPath), { recursive: true });
      await fs.writeFile(keyPath, generated.toString('hex'), { encoding: 'utf8', mode: 0o600 });
      break;
    } catch {
      continue;
    }
  }
  return cachedLocalKeyBytes;
}

async function encryptToken(plaintext: string): Promise<string> {
  const key = await getPersistentEncryptionKeyBytes();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

async function decryptToken(payload: string): Promise<string> {
  const parts = payload.split(':');
  if (parts.length !== 4 || parts[0] !== 'v1') {
    throw new Error('Invalid encrypted token');
  }
  const key = await getPersistentEncryptionKeyBytes();
  const iv = Buffer.from(parts[1], 'base64');
  const tag = Buffer.from(parts[2], 'base64');
  const ciphertext = Buffer.from(parts[3], 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}

async function resolveStoragePath(filename: string): Promise<string> {
  const candidates = [
    path.join(resolveWebDataRootDir(), filename),
    path.join('/tmp', 'newswork-fb-data', filename),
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

async function readStore<T>(filename: string, fallback: T): Promise<T> {
  const filePath = await resolveStoragePath(filename);
  let raw = memoryFallbackFiles.get(filePath);
  if (!raw) {
    try {
      raw = await fs.readFile(filePath, 'utf8');
    } catch {
      return fallback;
    }
  }
  try {
    const parsed = JSON.parse(raw) as { payload?: string };
    if (!parsed?.payload) return fallback;
    return JSON.parse(await decryptToken(parsed.payload)) as T;
  } catch {
    return fallback;
  }
}

async function writeStore<T>(filename: string, value: T): Promise<void> {
  const filePath = await resolveStoragePath(filename);
  const envelope = JSON.stringify({
    v: 1,
    updatedAt: new Date().toISOString(),
    payload: await encryptToken(JSON.stringify(value)),
  });
  memoryFallbackFiles.set(filePath, envelope);
  try {
    await fs.writeFile(filePath, envelope, { encoding: 'utf8', mode: 0o600 });
  } catch {
    // Kept in memory if disk is read-only
  }
}

async function runWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const out = new Array<R>(items.length);
  let idx = 0;
  const runners = Array.from({ length: Math.max(1, Math.min(limit, items.length || 1)) }, async () => {
    while (true) {
      const current = idx++;
      if (current >= items.length) break;
      out[current] = await worker(items[current]);
    }
  });
  await Promise.all(runners);
  return out;
}

function formatGraphError(status: number, bodyText: string): string {
  try {
    const parsed = JSON.parse(bodyText);
    const err = parsed?.error;
    if (err?.message) {
      return `Meta API ${status}${err.code ? ` (code ${err.code})` : ''}: ${String(err.message)}`;
    }
  } catch {
    // non-json
  }
  if (status === 503 || status === 502 || status === 504) {
    return `Facebook server temporarily unavailable (HTTP ${status}) — Meta’s video server was busy. Please retry this failed page.`;
  }
  return `Facebook Graph API returned HTTP ${status}`;
}

export async function proxyFacebookPublisherUpstream(
  req: NextRequest,
  subPath: string,
  bodyText?: string,
  options?: { timeoutMs?: number; fallbackOnlyOn404?: boolean },
): Promise<Response | null> {
  const targetUrl = `${getBackendOrigin()}/api/facebook-publisher${subPath}${req.nextUrl.search}`;
  const headers = new Headers();
  req.headers.forEach((value, key) => {
    if (!HOP_BY_HOP_HEADERS.has(key.toLowerCase())) {
      headers.set(key, value);
    }
  });

  try {
    const res = await fetch(targetUrl, {
      method: req.method,
      headers,
      body: req.method !== 'GET' && req.method !== 'HEAD' ? bodyText : undefined,
      redirect: 'manual',
      signal: AbortSignal.timeout(options?.timeoutMs ?? 25000),
    });
    if (res.status === 404) return null;

    const responseHeaders = new Headers();
    res.headers.forEach((value, key) => {
      const lower = key.toLowerCase();
      if (
        lower === 'content-encoding' ||
        lower === 'content-length' ||
        lower === 'transfer-encoding' ||
        lower === 'connection'
      ) {
        return;
      }
      responseHeaders.set(key, value);
    });
    return new Response(res.body, {
      status: res.status,
      statusText: res.statusText,
      headers: responseHeaders,
    });
  } catch (err: any) {
    if (options?.fallbackOnlyOn404) {
      const isTimeout = err?.name === 'TimeoutError' || /timeout|aborted/i.test(String(err?.message || ''));
      return Response.json(
        {
          success: false,
          message: isTimeout
            ? 'Facebook video broadcast is taking longer than expected. Please check History before retrying.'
            : 'Could not confirm broadcast response from the API server.',
        },
        { status: isTimeout ? 504 : 502 },
      );
    }
    return null;
  }
}

async function fetchBackendFacebookPages(
  authHeaders: Record<string, string>,
): Promise<Array<{ _id: string; name: string; pageUrl: string; category: string; active: boolean }>> {
  try {
    const res = await fetch(`${getBackendOrigin()}/api/facebook-pages?activeOnly=true`, {
      method: 'GET',
      headers: authHeaders,
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return [];
    const payload = await res.json().catch(() => null);
    return payload?.success && Array.isArray(payload.data) ? payload.data : [];
  } catch {
    return [];
  }
}

export async function fetchUpstreamFbPublisherPages(
  req: NextRequest,
): Promise<IFacebookPublisherPage[]> {
  try {
    const res = await fetch(`${getBackendOrigin()}/api/facebook-publisher/pages`, {
      method: 'GET',
      headers: extractAuthHeaders(req),
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) return [];
    const payload = await res.json().catch(() => null);
    return payload?.success && Array.isArray(payload.data) ? payload.data : [];
  } catch {
    return [];
  }
}

export async function enrichUpstreamPagesWithLocalWatermarks(
  upstreamPages: IFacebookPublisherPage[],
): Promise<IFacebookPublisherPage[]> {
  if (!Array.isArray(upstreamPages) || upstreamPages.length === 0) return upstreamPages;
  const localPages = await readStore<StoredFacebookPublisherPage[]>('fb-pages.enc.json', []);
  const byId = new Map(localPages.map((p) => [p._id, p]));
  const byFbId = new Map(localPages.map((p) => [p.fbPageId, p]));

  return upstreamPages.map((u) => {
    const local = byId.get(u._id) || byFbId.get(u.fbPageId);
    const localUploadSynced = Boolean(local?.encryptedAccessToken);
    if (!local) {
      return {
        ...u,
        localUploadSynced: false,
      };
    }
    const wmLogo = u.watermarkLogoDataUrl ?? local.watermarkLogoDataUrl ?? null;
    const uCheckedMs = u.lastCheckedAt ? Date.parse(u.lastCheckedAt) : 0;
    const lCheckedMs = local.lastCheckedAt ? Date.parse(local.lastCheckedAt) : 0;
    const preferLocalStatus =
      Boolean(local.lastStatus && local.lastStatus !== 'untested') &&
      (!u.lastStatus || u.lastStatus === 'untested' || lCheckedMs > uCheckedMs);

    return {
      ...u,
      tokenHint: u.tokenHint || local.tokenHint,
      localUploadSynced,
      watermarkLogoDataUrl: wmLogo,
      hasWatermarkLogo: Boolean(wmLogo),
      watermarkPosition: u.watermarkPosition || local.watermarkPosition || 'top-right',
      watermarkScalePct:
        typeof u.watermarkScalePct === 'number'
          ? u.watermarkScalePct
          : typeof local.watermarkScalePct === 'number'
            ? local.watermarkScalePct
            : 14,
      watermarkOpacity:
        typeof u.watermarkOpacity === 'number'
          ? u.watermarkOpacity
          : typeof local.watermarkOpacity === 'number'
            ? local.watermarkOpacity
            : 92,
      lastCheckedAt: preferLocalStatus ? local.lastCheckedAt || u.lastCheckedAt : u.lastCheckedAt,
      lastStatus: preferLocalStatus ? local.lastStatus : u.lastStatus,
      lastError: preferLocalStatus ? local.lastError ?? null : u.lastError ?? local.lastError ?? null,
      followerCount: preferLocalStatus
        ? local.followerCount ?? u.followerCount ?? null
        : u.followerCount ?? local.followerCount ?? null,
    };
  });
}

export async function shadowSyncPagesAfterUpstreamMutation(options: {
  req: NextRequest;
  upstreamPages?: IFacebookPublisherPage[];
  submittedItems: Array<{
    _id?: string;
    name?: string;
    fbPageId?: string;
    pageUrl?: string;
    accessToken?: string;
    category?: string;
    defaultStatus?: 'publish' | 'draft';
    linkedFacebookPageId?: string | null;
    watermarkLogoDataUrl?: string | null;
    watermarkPosition?: FacebookWatermarkPosition;
    watermarkScalePct?: number;
    watermarkOpacity?: number;
    active?: boolean;
    lastCheckedAt?: string | null;
    lastStatus?: 'connected' | 'error' | 'untested';
    lastError?: string | null;
    followerCount?: number | null;
  }>;
}): Promise<void> {
  if (options.submittedItems.length === 0) return;
  const upstreamPages =
    options.upstreamPages && options.upstreamPages.length > 0
      ? options.upstreamPages
      : await fetchUpstreamFbPublisherPages(options.req);
  const upstreamById = new Map(upstreamPages.map((p) => [p._id, p]));
  const upstreamByFbId = new Map(upstreamPages.map((p) => [p.fbPageId, p]));

  const localPages = await readStore<StoredFacebookPublisherPage[]>('fb-pages.enc.json', []);
  const now = new Date().toISOString();

  for (const item of options.submittedItems) {
    let cleanFbId = item.fbPageId?.trim() || '';
    if (cleanFbId) {
      try {
        cleanFbId = normalizeFacebookPageId(cleanFbId);
      } catch {
        // leave as-is
      }
    }
    const upstream =
      (item._id ? upstreamById.get(item._id) : undefined) ||
      (cleanFbId ? upstreamByFbId.get(cleanFbId) : undefined);

    const resolvedFbId = cleanFbId || upstream?.fbPageId || '';
    const existingIdx = localPages.findIndex(
      (p) =>
        (item._id && p._id === item._id) ||
        (upstream?._id && p._id === upstream._id) ||
        (resolvedFbId && p.fbPageId === resolvedFbId),
    );
    const existing = existingIdx >= 0 ? localPages[existingIdx] : null;
    const resolvedId = item._id || upstream?._id || existing?._id || (resolvedFbId ? `fb_${resolvedFbId}` : '');
    if (!resolvedId || !resolvedFbId) continue;

    let cleanTokenEncrypted = existing?.encryptedAccessToken || '';
    let tokenHint = existing?.tokenHint || upstream?.tokenHint || '••••••';
    if (item.accessToken && item.accessToken.trim()) {
      const cleanToken = item.accessToken.trim();
      cleanTokenEncrypted = await encryptToken(cleanToken);
      tokenHint = maskFacebookTokenHint(cleanToken);
    }

    let nextLogo: string | null = existing?.watermarkLogoDataUrl ?? upstream?.watermarkLogoDataUrl ?? null;
    if (item.watermarkLogoDataUrl !== undefined) {
      if (item.watermarkLogoDataUrl && item.watermarkLogoDataUrl.trim()) {
        try {
          nextLogo = parseWatermarkLogoDataUrl(item.watermarkLogoDataUrl).normalizedDataUrl;
        } catch {
          // Keep previous valid logo if invalid
        }
      } else {
        nextLogo = null;
      }
    }

    const updatedRecord: StoredFacebookPublisherPage = {
      _id: resolvedId,
      name: (item.name || upstream?.name || existing?.name || 'Facebook Page').trim(),
      fbPageId: resolvedFbId,
      pageUrl: item.pageUrl || upstream?.pageUrl || existing?.pageUrl || `https://www.facebook.com/${resolvedFbId}`,
      category: item.category || upstream?.category || existing?.category || 'National',
      encryptedAccessToken: cleanTokenEncrypted,
      tokenHint,
      defaultStatus: item.defaultStatus || upstream?.defaultStatus || existing?.defaultStatus || 'publish',
      linkedFacebookPageId:
        item.linkedFacebookPageId !== undefined
          ? item.linkedFacebookPageId
          : upstream?.linkedFacebookPageId ?? existing?.linkedFacebookPageId ?? null,
      watermarkLogoDataUrl: nextLogo,
      watermarkPosition:
        item.watermarkPosition || upstream?.watermarkPosition || existing?.watermarkPosition || 'top-right',
      watermarkScalePct:
        typeof item.watermarkScalePct === 'number'
          ? item.watermarkScalePct
          : existing?.watermarkScalePct ?? upstream?.watermarkScalePct ?? 14,
      watermarkOpacity:
        typeof item.watermarkOpacity === 'number'
          ? item.watermarkOpacity
          : existing?.watermarkOpacity ?? upstream?.watermarkOpacity ?? 92,
      active:
        item.active !== undefined
          ? item.active
          : upstream?.active !== undefined
            ? upstream.active
            : existing?.active ?? true,
      lastCheckedAt: item.lastCheckedAt ?? upstream?.lastCheckedAt ?? existing?.lastCheckedAt ?? null,
      lastStatus: item.lastStatus ?? upstream?.lastStatus ?? existing?.lastStatus ?? 'untested',
      lastError: item.lastError !== undefined ? item.lastError : upstream?.lastError ?? existing?.lastError ?? null,
      followerCount: item.followerCount ?? upstream?.followerCount ?? existing?.followerCount ?? null,
      createdBy: existing?.createdBy || 'upstream-sync',
      createdAt: upstream?.createdAt || existing?.createdAt || now,
      updatedAt: now,
    };

    if (existingIdx >= 0) {
      localPages[existingIdx] = updatedRecord;
    } else {
      localPages.unshift(updatedRecord);
    }
  }

  await writeStore('fb-pages.enc.json', localPages);
}

export async function shadowRemovePageFromLocalStore(id: string): Promise<void> {
  const localPages = await readStore<StoredFacebookPublisherPage[]>('fb-pages.enc.json', []);
  const filtered = localPages.filter((p) => p._id !== id);
  if (filtered.length !== localPages.length) {
    await writeStore('fb-pages.enc.json', filtered);
  }
}

export async function shouldPublishLocallyForUrlRequest(
  req: NextRequest,
  body: { pageConfigIds?: unknown; pageVideoUrls?: unknown; applyPageWatermarks?: unknown },
): Promise<boolean> {
  const hasPerPageUrls =
    body.pageVideoUrls &&
    typeof body.pageVideoUrls === 'object' &&
    Object.values(body.pageVideoUrls as Record<string, unknown>).some(
      (v) => typeof v === 'string' && v.trim().length > 0,
    );
  const applyWm = body.applyPageWatermarks !== false;
  if (!hasPerPageUrls && !applyWm) return false;

  const localPages = await readStore<StoredFacebookPublisherPage[]>('fb-pages.enc.json', []);
  if (localPages.length === 0) return false;

  const selectedIds = new Set(
    Array.isArray(body.pageConfigIds) ? body.pageConfigIds.map(String) : [],
  );
  const matched = localPages.filter((p) => selectedIds.has(p._id) && p.active && p.encryptedAccessToken);
  if (matched.length === 0) return false;

  if (hasPerPageUrls) return true;
  return applyWm && matched.some((p) => Boolean(p.watermarkLogoDataUrl));
}

export async function readLocalFbHistoryForMerge(): Promise<IFacebookVideoBroadcast[]> {
  return readStore<IFacebookVideoBroadcast[]>('fb-history.enc.json', []);
}

export async function hasLocalFbBroadcast(id: string): Promise<boolean> {
  const history = await readStore<IFacebookVideoBroadcast[]>('fb-history.enc.json', []);
  return history.some((item) => item._id === id);
}

function serializePage(
  page: StoredFacebookPublisherPage,
  fbPageMap: Map<string, string>,
  includeAdminFields: boolean,
): IFacebookPublisherPage {
  return {
    _id: page._id,
    name: page.name,
    fbPageId: page.fbPageId,
    pageUrl: page.pageUrl,
    category: page.category || 'National',
    tokenHint: includeAdminFields ? page.tokenHint : undefined,
    hasAccessToken: includeAdminFields ? true : undefined,
    localUploadSynced: Boolean(page.encryptedAccessToken),
    defaultStatus: page.defaultStatus || 'publish',
    linkedFacebookPageId: page.linkedFacebookPageId || null,
    linkedFacebookPageName: page.linkedFacebookPageId
      ? fbPageMap.get(page.linkedFacebookPageId) || null
      : null,
    watermarkLogoDataUrl: page.watermarkLogoDataUrl || null,
    hasWatermarkLogo: Boolean(page.watermarkLogoDataUrl),
    watermarkPosition: page.watermarkPosition || 'top-right',
    watermarkScalePct: typeof page.watermarkScalePct === 'number' ? page.watermarkScalePct : 14,
    watermarkOpacity: typeof page.watermarkOpacity === 'number' ? page.watermarkOpacity : 92,
    active: Boolean(page.active),
    lastCheckedAt: page.lastCheckedAt || null,
    lastStatus: page.lastStatus || 'untested',
    lastError: page.lastError || null,
    followerCount: typeof page.followerCount === 'number' ? page.followerCount : null,
    createdAt: page.createdAt,
    updatedAt: page.updatedAt,
  };
}

async function testGraphPageToken(fbPageId: string, accessToken: string) {
  const endpoint = new URL(
    `https://graph.facebook.com/${FACEBOOK_GRAPH_API_VERSION}/${encodeURIComponent(fbPageId)}`,
  );
  endpoint.searchParams.set('fields', 'id,name,link,fan_count,followers_count');
  endpoint.searchParams.set('access_token', accessToken);

  const res = await fetch(endpoint.href, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(GRAPH_TIMEOUT_MS),
  });
  const text = await res.text();
  if (!res.ok) {
    return { connected: false, error: formatGraphError(res.status, text) };
  }
  const data = JSON.parse(text) as {
    name?: string;
    followers_count?: number;
    fan_count?: number;
  };
  return {
    connected: true,
    pageName: data.name,
    followerCount:
      typeof data.followers_count === 'number'
        ? data.followers_count
        : typeof data.fan_count === 'number'
          ? data.fan_count
          : null,
  };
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

export async function fallbackListFbPages(req: NextRequest, user: SessionUser) {
  const activeOnly = req.nextUrl.searchParams.get('activeOnly') === 'true';
  const [pages, fbPages] = await Promise.all([
    readStore<StoredFacebookPublisherPage[]>('fb-pages.enc.json', []),
    fetchBackendFacebookPages(extractAuthHeaders(req)),
  ]);
  const fbPageMap = new Map(fbPages.map((p) => [String(p._id), p.name]));
  const includeAdminFields =
    user.role === UserRole.SUPER_ADMIN || user.role === UserRole.MANAGER;
  const scoped = activeOnly ? pages.filter((p) => p.active) : pages;
  return Response.json({
    success: true,
    data: scoped.map((p) => serializePage(p, fbPageMap, includeAdminFields)),
  });
}

export async function fallbackCreateFbPages(req: NextRequest, user: SessionUser, body: any) {
  if (user.role !== UserRole.SUPER_ADMIN && user.role !== UserRole.MANAGER) {
    return Response.json(
      { success: false, message: 'Forbidden: Admin or Manager permission required' },
      { status: 403 },
    );
  }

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

  if (typeof body?.bulkText === 'string') {
    const parsedBulk = parseBulkFacebookPagesText(body.bulkText, body.defaultCategory || 'National');
    if (parsedBulk.errors.length > 0 && parsedBulk.pages.length === 0) {
      return Response.json(
        { success: false, message: parsedBulk.errors[0].error, errors: parsedBulk.errors },
        { status: 400 },
      );
    }
    candidatePages = parsedBulk.pages.map((p) => ({
      ...p,
      linkedFacebookPageId: null,
      active: true,
    }));
  } else {
    const parsed = CreateFacebookPublisherPageSchema.safeParse(body);
    if (!parsed.success) {
      return Response.json(
        { success: false, message: parsed.error.errors[0]?.message || 'Invalid Facebook Page details' },
        { status: 400 },
      );
    }
    candidatePages = [parsed.data];
  }

  const existingPages = await readStore<StoredFacebookPublisherPage[]>('fb-pages.enc.json', []);
  const fbPages = await fetchBackendFacebookPages(extractAuthHeaders(req));
  const fbPageMap = new Map(fbPages.map((p) => [String(p._id), p.name]));

  const created: IFacebookPublisherPage[] = [];
  const skipped: Array<{ fbPageId: string; reason: string }> = [];
  const toCheck: Array<{ doc: StoredFacebookPublisherPage; token: string }> = [];
  const now = new Date().toISOString();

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

    if (existingPages.some((p) => p.fbPageId === fbPageId)) {
      skipped.push({ fbPageId, reason: 'This Facebook Page is already connected' });
      continue;
    }

    let normalizedLogo: string | null = null;
    const rawLogo = (item as any).watermarkLogoDataUrl;
    if (typeof rawLogo === 'string' && rawLogo.trim()) {
      try {
        normalizedLogo = parseWatermarkLogoDataUrl(rawLogo).normalizedDataUrl;
      } catch (err: any) {
        skipped.push({ fbPageId, reason: err?.message || 'Invalid watermark logo image' });
        continue;
      }
    }

    const cleanToken = item.accessToken.trim();
    const doc: StoredFacebookPublisherPage = {
      _id: crypto.randomUUID(),
      name: item.name.trim(),
      fbPageId,
      pageUrl,
      category: item.category || 'National',
      encryptedAccessToken: await encryptToken(cleanToken),
      tokenHint: maskFacebookTokenHint(cleanToken),
      defaultStatus: item.defaultStatus || 'publish',
      linkedFacebookPageId: item.linkedFacebookPageId || null,
      watermarkLogoDataUrl: normalizedLogo,
      watermarkPosition: (item as any).watermarkPosition || 'top-right',
      watermarkScalePct: (item as any).watermarkScalePct ?? 14,
      watermarkOpacity: (item as any).watermarkOpacity ?? 92,
      active: item.active ?? true,
      lastCheckedAt: null,
      lastStatus: 'untested',
      lastError: null,
      followerCount: null,
      createdBy: user.id,
      createdAt: now,
      updatedAt: now,
    };
    existingPages.unshift(doc);
    toCheck.push({ doc, token: cleanToken });
  }

  if (toCheck.length === 0 && skipped.length > 0) {
    return Response.json(
      { success: false, message: skipped[0].reason, data: { created, skipped } },
      { status: 400 },
    );
  }

  await runWithConcurrency(toCheck, CONCURRENCY, async ({ doc, token }) => {
    try {
      const check = await testGraphPageToken(doc.fbPageId, token);
      doc.lastCheckedAt = new Date().toISOString();
      doc.updatedAt = doc.lastCheckedAt;
      if (check.connected) {
        doc.lastStatus = 'connected';
        doc.lastError = null;
        if (typeof check.followerCount === 'number') doc.followerCount = check.followerCount;
      } else {
        doc.lastStatus = 'error';
        doc.lastError = check.error || 'Token check failed';
      }
    } catch (err: any) {
      doc.lastStatus = 'error';
      doc.lastError = err?.message || 'Unable to verify token';
      doc.lastCheckedAt = new Date().toISOString();
    }
    created.push(serializePage(doc, fbPageMap, true));
  });

  await writeStore('fb-pages.enc.json', existingPages);

  return Response.json(
    {
      success: true,
      message:
        created.length === 1
          ? `Connected Facebook page "${created[0].name}".`
          : `Connected ${created.length} Facebook pages${skipped.length > 0 ? ` (${skipped.length} skipped)` : ''}.`,
      data: { created, skipped },
    },
    { status: 201 },
  );
}

export async function fallbackUpdateFbPage(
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
  const parsed = UpdateFacebookPublisherPageSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { success: false, message: parsed.error.errors[0]?.message || 'Validation failed' },
      { status: 400 },
    );
  }
  const pages = await readStore<StoredFacebookPublisherPage[]>('fb-pages.enc.json', []);
  const index = pages.findIndex((p) => p._id === id);
  if (index === -1) {
    return Response.json({ success: false, message: 'Facebook page not found' }, { status: 404 });
  }
  const page = { ...pages[index] };
  const updates = parsed.data;
  if (updates.name !== undefined) page.name = updates.name.trim();
  if (updates.fbPageId !== undefined) {
    const normalizedId = normalizeFacebookPageId(updates.fbPageId);
    if (pages.some((p) => p.fbPageId === normalizedId && p._id !== id)) {
      return Response.json(
        { success: false, message: 'Another connected page uses this Page ID' },
        { status: 400 },
      );
    }
    page.fbPageId = normalizedId;
  }
  if (updates.pageUrl !== undefined) page.pageUrl = normalizeFacebookPageUrl(updates.pageUrl, page.fbPageId);
  if (updates.category !== undefined) page.category = updates.category.trim();
  if (updates.accessToken !== undefined) {
    const cleanToken = updates.accessToken.trim();
    page.encryptedAccessToken = await encryptToken(cleanToken);
    page.tokenHint = maskFacebookTokenHint(cleanToken);
  }
  if (updates.defaultStatus !== undefined) page.defaultStatus = updates.defaultStatus;
  if (updates.active !== undefined) page.active = updates.active;
  if (updates.linkedFacebookPageId !== undefined) {
    page.linkedFacebookPageId = updates.linkedFacebookPageId || null;
  }
  if (updates.watermarkLogoDataUrl !== undefined) {
    if (updates.watermarkLogoDataUrl && updates.watermarkLogoDataUrl.trim()) {
      try {
        page.watermarkLogoDataUrl = parseWatermarkLogoDataUrl(
          updates.watermarkLogoDataUrl,
        ).normalizedDataUrl;
      } catch (err: any) {
        return Response.json(
          { success: false, message: err?.message || 'Invalid watermark logo image' },
          { status: 400 },
        );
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
  page.updatedAt = new Date().toISOString();
  pages[index] = page;
  await writeStore('fb-pages.enc.json', pages);

  const fbPages = await fetchBackendFacebookPages(extractAuthHeaders(req));
  const fbPageMap = new Map(fbPages.map((p) => [String(p._id), p.name]));
  return Response.json({
    success: true,
    message: 'Facebook page updated successfully',
    data: serializePage(page, fbPageMap, true),
  });
}

export async function fallbackDeleteFbPage(user: SessionUser, id: string) {
  if (user.role !== UserRole.SUPER_ADMIN && user.role !== UserRole.MANAGER) {
    return Response.json(
      { success: false, message: 'Forbidden: Admin or Manager permission required' },
      { status: 403 },
    );
  }
  const pages = await readStore<StoredFacebookPublisherPage[]>('fb-pages.enc.json', []);
  const target = pages.find((p) => p._id === id);
  if (!target) {
    return Response.json({ success: false, message: 'Facebook page not found' }, { status: 404 });
  }
  await writeStore(
    'fb-pages.enc.json',
    pages.filter((p) => p._id !== id),
  );
  return Response.json({ success: true, message: `Removed "${target.name}"` });
}

export async function fallbackTestFbPage(user: SessionUser, id: string) {
  if (user.role !== UserRole.SUPER_ADMIN && user.role !== UserRole.MANAGER) {
    return Response.json(
      { success: false, message: 'Forbidden: Admin or Manager permission required' },
      { status: 403 },
    );
  }
  const pages = await readStore<StoredFacebookPublisherPage[]>('fb-pages.enc.json', []);
  const index = pages.findIndex((p) => p._id === id);
  if (index === -1) {
    return Response.json({ success: false, message: 'Facebook page not found' }, { status: 404 });
  }
  const page = { ...pages[index] };
  const token = await decryptToken(page.encryptedAccessToken);
  const check = await testGraphPageToken(page.fbPageId, token);
  page.lastCheckedAt = new Date().toISOString();
  page.updatedAt = page.lastCheckedAt;
  page.lastStatus = check.connected ? 'connected' : 'error';
  page.lastError = check.connected ? null : check.error || 'Connection test failed';
  if (check.connected && typeof check.followerCount === 'number') {
    page.followerCount = check.followerCount;
  }
  pages[index] = page;
  await writeStore('fb-pages.enc.json', pages);

  return Response.json({
    success: check.connected,
    message: check.connected
      ? `Connected to ${check.pageName || page.name}${typeof check.followerCount === 'number' ? ` (${check.followerCount.toLocaleString()} followers)` : ''}`
      : page.lastError,
    data: {
      connected: check.connected,
      pageName: check.pageName,
      followerCount: check.followerCount ?? null,
      lastStatus: page.lastStatus,
      lastCheckedAt: page.lastCheckedAt,
    },
  });
}

export async function fallbackTestAllFbPages(req: NextRequest, user: SessionUser) {
  if (user.role !== UserRole.SUPER_ADMIN && user.role !== UserRole.MANAGER) {
    return Response.json(
      { success: false, message: 'Forbidden: Admin or Manager permission required' },
      { status: 403 },
    );
  }
  const [pages, fbPages] = await Promise.all([
    readStore<StoredFacebookPublisherPage[]>('fb-pages.enc.json', []),
    fetchBackendFacebookPages(extractAuthHeaders(req)),
  ]);
  const fbPageMap = new Map(fbPages.map((p) => [String(p._id), p.name]));

  let connectedCount = 0;
  let failedCount = 0;

  const updatedPages = await runWithConcurrency(pages, CONCURRENCY, async (item) => {
    const page = { ...item };
    try {
      const token = await decryptToken(page.encryptedAccessToken);
      const check = await testGraphPageToken(page.fbPageId, token);
      page.lastCheckedAt = new Date().toISOString();
      page.updatedAt = page.lastCheckedAt;
      page.lastStatus = check.connected ? 'connected' : 'error';
      page.lastError = check.connected ? null : check.error || 'Connection test failed';
      if (check.connected && typeof check.followerCount === 'number') {
        page.followerCount = check.followerCount;
      }
      if (check.connected) connectedCount += 1;
      else failedCount += 1;
    } catch (err: any) {
      page.lastCheckedAt = new Date().toISOString();
      page.updatedAt = page.lastCheckedAt;
      page.lastStatus = 'error';
      page.lastError = err?.message || 'Connection test failed';
      failedCount += 1;
    }
    return page;
  });

  await writeStore('fb-pages.enc.json', updatedPages);

  return Response.json({
    success: failedCount === 0 && updatedPages.length > 0,
    message:
      updatedPages.length === 0
        ? 'No connected Facebook pages to test.'
        : `Verified ${connectedCount} of ${updatedPages.length} Facebook page(s)${failedCount > 0 ? ` (${failedCount} need attention)` : ''}.`,
    data: {
      connectedCount,
      failedCount,
      pages: updatedPages.map((p) => serializePage(p, fbPageMap, true)),
    },
  });
}

async function resolveOrCreateFbSubmissionPage(
  authHeaders: Record<string, string>,
  userRole: UserRole,
  existingPages: Array<{ _id: string; name: string; pageUrl: string; category: string; active: boolean }>,
  pageConfig: StoredFacebookPublisherPage,
  category: string,
): Promise<{ _id: string; name: string } | null> {
  if (pageConfig.linkedFacebookPageId) {
    const linked = existingPages.find(
      (p) => String(p._id) === pageConfig.linkedFacebookPageId && p.active,
    );
    if (linked) return { _id: String(linked._id), name: linked.name };
  }

  const matched = matchFacebookPageRecord(
    pageConfig.fbPageId,
    pageConfig.pageUrl,
    existingPages,
    { pageName: pageConfig.name },
  );
  if (matched) return { _id: String(matched._id), name: matched.name };

  if (userRole === UserRole.SUPER_ADMIN) {
    try {
      const res = await fetch(`${getBackendOrigin()}/api/facebook-pages`, {
        method: 'POST',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: pageConfig.name,
          pageUrl: pageConfig.pageUrl,
          category: category || pageConfig.category || 'National',
        }),
        signal: AbortSignal.timeout(8000),
      });
      const payload = await res.json().catch(() => null);
      if (res.ok && payload?.success && payload?.data?._id) {
        const created = {
          _id: String(payload.data._id),
          name: String(payload.data.name || pageConfig.name),
          pageUrl: pageConfig.pageUrl,
          category: category || 'National',
          active: true,
        };
        existingPages.push(created);
        return { _id: created._id, name: created.name };
      }
    } catch {
      return null;
    }
  }
  return null;
}

export async function fallbackPublishVideoBroadcast(
  req: NextRequest,
  user: SessionUser,
  options: {
    title: string;
    description: string;
    category: string;
    videoUrl?: string;
    videoFile?: File | null;
    videoDiskFile?: ResolvedSessionVideoFile | null;
    pageVideoFiles?: Map<string, File>;
    pageVideoDiskFiles?: Map<string, ResolvedSessionVideoFile>;
    pageVideoUrls?: Record<string, string>;
    applyPageWatermarks?: boolean;
    thumbnailUrl?: string;
    status: 'publish' | 'draft';
    pageConfigIds: string[];
    autoSubmit: boolean;
    creditWorkerId?: string | null;
    idempotencyKey?: string;
  },
) {
  const pageVideoFilesMap = options.pageVideoFiles ?? new Map<string, File>();
  const pageVideoDiskFilesMap = options.pageVideoDiskFiles ?? new Map<string, ResolvedSessionVideoFile>();
  const sanitizedPageVideoUrls: Record<string, string> = {};
  if (options.pageVideoUrls && typeof options.pageVideoUrls === 'object') {
    for (const [k, raw] of Object.entries(options.pageVideoUrls)) {
      if (typeof raw === 'string' && raw.trim()) {
        try {
          sanitizedPageVideoUrls[k] = assertSafeExternalVideoUrl(raw.trim());
        } catch (err: any) {
          return Response.json(
            { success: false, message: err?.message || 'Invalid page video URL' },
            { status: 400 },
          );
        }
      }
    }
  }

  for (const [, pFile] of pageVideoFilesMap.entries()) {
    if (!isAllowedFacebookVideoFile(pFile.type, pFile.name)) {
      return Response.json(
        { success: false, message: `Unsupported video format for "${pFile.name}". Upload MP4, MOV, WebM, AVI, or 3GP.` },
        { status: 400 },
      );
    }
    if (pFile.size <= 0 || pFile.size > MAX_FACEBOOK_VIDEO_UPLOAD_BYTES) {
      return Response.json(
        { success: false, message: `"${pFile.name}" must be 10 GB or smaller.` },
        { status: 400 },
      );
    }
  }

  for (const [, dFile] of pageVideoDiskFilesMap.entries()) {
    if (!isAllowedFacebookVideoFile(dFile.mimeType, dFile.fileName)) {
      return Response.json(
        { success: false, message: `Unsupported video format for "${dFile.fileName}". Upload MP4, MOV, WebM, AVI, or 3GP.` },
        { status: 400 },
      );
    }
    if (dFile.size <= 0 || dFile.size > MAX_FACEBOOK_VIDEO_UPLOAD_BYTES) {
      return Response.json(
        { success: false, message: `"${dFile.fileName}" must be 10 GB or smaller.` },
        { status: 400 },
      );
    }
  }

  const hasMasterSource = Boolean(
    options.videoFile || options.videoDiskFile || options.videoUrl?.trim(),
  );
  const hasPerPageOverrides =
    pageVideoFilesMap.size > 0 ||
    pageVideoDiskFilesMap.size > 0 ||
    Object.keys(sanitizedPageVideoUrls).length > 0;

  if (!hasMasterSource && !hasPerPageOverrides) {
    return Response.json(
      { success: false, message: 'Provide a video file, a direct HTTPS video URL, or per-page videos.' },
      { status: 400 },
    );
  }

  let safeVideoUrl = '';
  let videoBytes: ArrayBuffer | null = null;
  let videoDiskPath: string | null = null;
  let videoFileName: string | null = null;
  let videoMime = 'video/mp4';

  if (options.videoDiskFile) {
    if (!isAllowedFacebookVideoFile(options.videoDiskFile.mimeType, options.videoDiskFile.fileName)) {
      return Response.json(
        { success: false, message: 'Unsupported video format. Upload MP4, MOV, WebM, AVI, or 3GP.' },
        { status: 400 },
      );
    }
    if (
      options.videoDiskFile.size <= 0 ||
      options.videoDiskFile.size > MAX_FACEBOOK_VIDEO_UPLOAD_BYTES
    ) {
      return Response.json(
        { success: false, message: 'Uploaded video must be 10 GB or smaller.' },
        { status: 400 },
      );
    }
    videoDiskPath = options.videoDiskFile.filePath;
    videoFileName = options.videoDiskFile.fileName || 'video.mp4';
    videoMime = options.videoDiskFile.mimeType || 'video/mp4';
  } else if (options.videoFile) {
    if (!isAllowedFacebookVideoFile(options.videoFile.type, options.videoFile.name)) {
      return Response.json(
        { success: false, message: 'Unsupported video format. Upload MP4, MOV, WebM, AVI, or 3GP.' },
        { status: 400 },
      );
    }
    if (options.videoFile.size <= 0 || options.videoFile.size > MAX_FACEBOOK_VIDEO_UPLOAD_BYTES) {
      return Response.json(
        { success: false, message: 'Uploaded video must be 10 GB or smaller.' },
        { status: 400 },
      );
    }
    videoBytes = await options.videoFile.arrayBuffer();
    videoFileName = options.videoFile.name || 'video.mp4';
    videoMime = options.videoFile.type || 'video/mp4';
  } else if (options.videoUrl?.trim()) {
    try {
      safeVideoUrl = assertSafeExternalVideoUrl(options.videoUrl.trim());
    } catch (err: any) {
      return Response.json({ success: false, message: err?.message || 'Invalid video URL' }, { status: 400 });
    }
  }

  const applyPageWatermarks = options.applyPageWatermarks !== false;

  const parsedMeta = FacebookVideoBroadcastSchema.safeParse({
    title: options.title,
    description: options.description,
    category: options.category,
    videoUrl: safeVideoUrl || undefined,
    thumbnailUrl: options.thumbnailUrl || undefined,
    status: options.status,
    pageConfigIds: options.pageConfigIds,
    autoSubmit: options.autoSubmit,
    applyPageWatermarks,
    pageVideoUrls: sanitizedPageVideoUrls,
    creditWorkerId: options.creditWorkerId || null,
    idempotencyKey: options.idempotencyKey,
  });
  if (!parsedMeta.success) {
    return Response.json(
      { success: false, message: parsedMeta.error.errors[0]?.message || 'Validation failed' },
      { status: 400 },
    );
  }

  const [allPages, upstreamPages] = await Promise.all([
    readStore<StoredFacebookPublisherPage[]>('fb-pages.enc.json', []),
    fetchUpstreamFbPublisherPages(req),
  ]);
  const selectedSet = new Set(parsedMeta.data.pageConfigIds);
  const localById = new Map(allPages.map((p) => [p._id, p]));
  const localByFbId = new Map(allPages.map((p) => [p.fbPageId, p]));

  const resolvedTargetMap = new Map<string, StoredFacebookPublisherPage>();
  for (const p of allPages) {
    if (selectedSet.has(p._id) && p.active) {
      resolvedTargetMap.set(p._id, p);
    }
  }
  for (const up of upstreamPages) {
    if (!selectedSet.has(up._id) || !up.active) continue;
    if (resolvedTargetMap.has(up._id)) continue;
    const localMatch = localById.get(up._id) || localByFbId.get(up.fbPageId);
    if (localMatch) {
      resolvedTargetMap.set(up._id, {
        ...localMatch,
        _id: up._id,
        name: up.name || localMatch.name,
        fbPageId: up.fbPageId || localMatch.fbPageId,
        pageUrl: up.pageUrl || localMatch.pageUrl,
        category: up.category || localMatch.category,
        linkedFacebookPageId: up.linkedFacebookPageId ?? localMatch.linkedFacebookPageId ?? null,
        active: true,
      });
    } else {
      resolvedTargetMap.set(up._id, {
        _id: up._id,
        name: up.name,
        fbPageId: up.fbPageId,
        pageUrl: up.pageUrl,
        category: up.category || 'National',
        encryptedAccessToken: '',
        tokenHint: up.tokenHint || '••••••',
        defaultStatus: up.defaultStatus || 'publish',
        linkedFacebookPageId: up.linkedFacebookPageId || null,
        watermarkLogoDataUrl: up.watermarkLogoDataUrl || null,
        watermarkPosition: up.watermarkPosition || 'top-right',
        watermarkScalePct: up.watermarkScalePct ?? 14,
        watermarkOpacity: up.watermarkOpacity ?? 92,
        active: true,
        lastCheckedAt: up.lastCheckedAt || null,
        lastStatus: up.lastStatus || 'untested',
        lastError: up.lastError || null,
        followerCount: up.followerCount ?? null,
        createdBy: 'upstream',
        createdAt: up.createdAt,
        updatedAt: up.updatedAt,
      });
    }
  }

  const targetPages = Array.from(resolvedTargetMap.values());
  if (targetPages.length === 0) {
    return Response.json(
      { success: false, message: 'No active Facebook pages matched your selection.' },
      { status: 400 },
    );
  }

  const pagesWithLocalToken = targetPages.filter((p) => Boolean(p.encryptedAccessToken));
  if (pagesWithLocalToken.length === 0) {
    const sampleNames = targetPages
      .slice(0, 3)
      .map((p) => p.name)
      .join(', ');
    return Response.json(
      {
        success: false,
        needsTokenSync: true,
        message: `Direct video upload & per-page logo watermarking needs each page's Access Token synced once here (${sampleNames}${targetPages.length > 3 ? ` +${targetPages.length - 3} more` : ''}). Click "Sync Page Tokens" to paste all tokens in one step (or switch to Video URL mode).`,
      },
      { status: 400 },
    );
  }

  if (!hasMasterSource) {
    const missingPage = targetPages.find(
      (p) =>
        !pageVideoFilesMap.has(p._id) &&
        !pageVideoDiskFilesMap.has(p._id) &&
        !sanitizedPageVideoUrls[p._id],
    );
    if (missingPage) {
      return Response.json(
        {
          success: false,
          message: `Select a video file or URL for "${missingPage.name}" (or provide a fallback master video).`,
        },
        { status: 400 },
      );
    }
  }

  const pageVideoSources = new Map<
    string,
    { bytes?: ArrayBuffer; filePath?: string; name: string; mime: string }
  >();
  for (const [pageId, dFile] of pageVideoDiskFilesMap.entries()) {
    pageVideoSources.set(pageId, {
      filePath: dFile.filePath,
      name: dFile.fileName || `${pageId}.mp4`,
      mime: dFile.mimeType || 'video/mp4',
    });
  }
  for (const [pageId, file] of pageVideoFilesMap.entries()) {
    if (!pageVideoSources.has(pageId)) {
      pageVideoSources.set(pageId, {
        bytes: await file.arrayBuffer(),
        name: file.name || `${pageId}.mp4`,
        mime: file.type || 'video/mp4',
      });
    }
  }

  const lockKey = parsedMeta.data.idempotencyKey
    ? `idem:${user.id}:${parsedMeta.data.idempotencyKey}`
    : `fp:${user.id}::${normalizeFacebookPostTitle(parsedMeta.data.title)}::${targetPages.map((p) => p._id).sort().join(',')}`;

  const existingLock = fallbackBroadcastLocks.get(lockKey);
  if (existingLock) {
    const shared = await existingLock;
    return Response.json({
      success: shared.publishedCount > 0,
      message: `Published video to ${shared.publishedCount}/${shared.totalPages} Facebook page(s) (duplicate prevented).`,
      data: shared,
    });
  }

  const authHeaders = extractAuthHeaders(req);
  const backendFbPages = await fetchBackendFacebookPages(authHeaders);

  let downloadedMasterPromise: Promise<{ buffer: Buffer; mimeType: string }> | null = null;
  const getMasterVideoForWatermark = async (): Promise<{
    bytes?: Uint8Array;
    filePath?: string;
    name: string;
    mime: string;
  }> => {
    if (videoDiskPath) {
      return {
        filePath: videoDiskPath,
        name: videoFileName || 'video.mp4',
        mime: videoMime,
      };
    }
    if (videoBytes) {
      return {
        bytes: new Uint8Array(videoBytes),
        name: videoFileName || 'video.mp4',
        mime: videoMime,
      };
    }
    if (!safeVideoUrl) {
      throw new Error('No source video available for this Facebook page.');
    }
    if (!downloadedMasterPromise) {
      downloadedMasterPromise = downloadSafeExternalVideoBuffer(safeVideoUrl);
    }
    const downloaded = await downloadedMasterPromise;
    return {
      bytes: new Uint8Array(downloaded.buffer),
      name: 'video.mp4',
      mime: downloaded.mimeType || 'video/mp4',
    };
  };

  const runBroadcast = async (): Promise<IFacebookVideoBroadcast> => {
    const results = await runWithConcurrency<
      StoredFacebookPublisherPage,
      IFacebookVideoPublishResult
    >(targetPages, CONCURRENCY, async (page) => {
      const customFileEntry = pageVideoSources.get(page._id);
      const customUrl = sanitizedPageVideoUrls[page._id] || '';
      const hasCustomOverride = Boolean(customFileEntry || customUrl);

      const item: IFacebookVideoPublishResult = {
        pageConfigId: page._id,
        pageName: page.name,
        fbPageId: page.fbPageId,
        pageUrl: page.pageUrl,
        publishSuccess: false,
        fbVideoId: null,
        publishedUrl: null,
        fbStatus: null,
        publishError: null,
        logoApplied: false,
        usedCustomPageVideo: hasCustomOverride,
        autoSubmitAttempted: false,
        submitSuccess: false,
        submissionId: null,
        linkedFacebookPageId: page.linkedFacebookPageId || null,
        submitMessage: null,
      };

      try {
        if (!page.encryptedAccessToken) {
          throw new Error(
            'Page Access Token not synced for direct upload yet. Edit this page in Connected Pages and save its token once.',
          );
        }
        const cleanId = normalizeFacebookPageId(page.fbPageId);
        const token = await decryptToken(page.encryptedAccessToken);
        const endpoint = `https://graph-video.facebook.com/${FACEBOOK_GRAPH_API_VERSION}/${encodeURIComponent(cleanId)}/videos`;

        let res: Response;
        if (customFileEntry) {
          const form = new FormData();
          form.append('access_token', token);
          form.append('title', parsedMeta.data.title.trim());
          if (parsedMeta.data.description.trim()) {
            form.append('description', parsedMeta.data.description.trim());
          }
          if (parsedMeta.data.status === 'draft') {
            form.append('published', 'false');
            form.append('unpublished_content_type', 'DRAFT');
          } else {
            form.append('published', 'true');
          }
          const customBlob = customFileEntry.filePath
            ? await openAsBlob(customFileEntry.filePath, { type: customFileEntry.mime })
            : new Blob([customFileEntry.bytes!], { type: customFileEntry.mime });
          form.append('source', customBlob, customFileEntry.name);
          res = await fetch(endpoint, {
            method: 'POST',
            body: form,
            signal: AbortSignal.timeout(GRAPH_VIDEO_TIMEOUT_MS),
          });
        } else if (customUrl) {
          const params = new URLSearchParams();
          params.set('access_token', token);
          params.set('file_url', customUrl);
          params.set('title', parsedMeta.data.title.trim());
          if (parsedMeta.data.description.trim()) {
            params.set('description', parsedMeta.data.description.trim());
          }
          if (parsedMeta.data.thumbnailUrl?.trim()) {
            params.set('thumb', assertSafeExternalVideoUrl(parsedMeta.data.thumbnailUrl.trim()));
          }
          if (parsedMeta.data.status === 'draft') {
            params.set('published', 'false');
            params.set('unpublished_content_type', 'DRAFT');
          } else {
            params.set('published', 'true');
          }
          res = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
            body: params.toString(),
            signal: AbortSignal.timeout(GRAPH_VIDEO_TIMEOUT_MS),
          });
        } else if (applyPageWatermarks && page.watermarkLogoDataUrl) {
          const master = await getMasterVideoForWatermark();
          const branded = await stampWatermarkOnVideoToTempFile({
            videoBuffer: master.bytes,
            videoFilePath: master.filePath,
            logoDataUrl: page.watermarkLogoDataUrl,
            position: page.watermarkPosition || 'top-right',
            scalePct: page.watermarkScalePct || 14,
            opacity: page.watermarkOpacity || 92,
          });
          try {
            item.logoApplied = true;
            const form = new FormData();
            form.append('access_token', token);
            form.append('title', parsedMeta.data.title.trim());
            if (parsedMeta.data.description.trim()) {
              form.append('description', parsedMeta.data.description.trim());
            }
            if (parsedMeta.data.status === 'draft') {
              form.append('published', 'false');
              form.append('unpublished_content_type', 'DRAFT');
            } else {
              form.append('published', 'true');
            }
            const brandedBlob = await openAsBlob(branded.filePath, { type: 'video/mp4' });
            form.append('source', brandedBlob, `${cleanId}_branded.mp4`);
            res = await fetch(endpoint, {
              method: 'POST',
              body: form,
              signal: AbortSignal.timeout(GRAPH_VIDEO_TIMEOUT_MS),
            });
          } finally {
            await branded.cleanup();
          }
        } else if (videoDiskPath || videoBytes) {
          const form = new FormData();
          form.append('access_token', token);
          form.append('title', parsedMeta.data.title.trim());
          if (parsedMeta.data.description.trim()) {
            form.append('description', parsedMeta.data.description.trim());
          }
          if (parsedMeta.data.status === 'draft') {
            form.append('published', 'false');
            form.append('unpublished_content_type', 'DRAFT');
          } else {
            form.append('published', 'true');
          }
          const sourceBlob = videoDiskPath
            ? await openAsBlob(videoDiskPath, { type: videoMime })
            : new Blob([videoBytes!], { type: videoMime });
          form.append('source', sourceBlob, videoFileName || 'video.mp4');
          res = await fetch(endpoint, {
            method: 'POST',
            body: form,
            signal: AbortSignal.timeout(GRAPH_VIDEO_TIMEOUT_MS),
          });
        } else {
          const params = new URLSearchParams();
          params.set('access_token', token);
          params.set('file_url', safeVideoUrl);
          params.set('title', parsedMeta.data.title.trim());
          if (parsedMeta.data.description.trim()) {
            params.set('description', parsedMeta.data.description.trim());
          }
          if (parsedMeta.data.thumbnailUrl?.trim()) {
            params.set('thumb', assertSafeExternalVideoUrl(parsedMeta.data.thumbnailUrl.trim()));
          }
          if (parsedMeta.data.status === 'draft') {
            params.set('published', 'false');
            params.set('unpublished_content_type', 'DRAFT');
          } else {
            params.set('published', 'true');
          }
          res = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
            body: params.toString(),
            signal: AbortSignal.timeout(GRAPH_VIDEO_TIMEOUT_MS),
          });
        }

        const text = await res.text();
        if (!res.ok) {
          const errMsg = formatGraphError(res.status, text);
          item.publishError = errMsg;
          page.lastStatus = 'error';
          page.lastError = errMsg;
          page.lastCheckedAt = new Date().toISOString();
          return item;
        }

        const data = JSON.parse(text) as { id?: string };
        const fbVideoId = data?.id ? String(data.id) : '';
        if (!fbVideoId) {
          throw new Error('Facebook accepted the request without returning a video ID.');
        }
        const statusCheck = await fetchVideoStatusAndPermalink(fbVideoId, token, {
          expectPublished: parsedMeta.data.status === 'publish',
          maxPolls: 2,
          delayMs: 2000,
        });
        if (statusCheck.state === 'error' || statusCheck.state === 'unpublished') {
          const errMsg = statusCheck.error || 'Facebook rejected or hid this video after upload.';
          item.fbVideoId = fbVideoId;
          item.publishError = errMsg;
          page.lastStatus = 'error';
          page.lastError = errMsg;
          page.lastCheckedAt = new Date().toISOString();
          return item;
        }
        const publishedUrl = buildFacebookVideoUrl(cleanId, fbVideoId, statusCheck.permalinkUrl);

        item.publishSuccess = true;
        item.fbVideoId = fbVideoId;
        item.publishedUrl = publishedUrl;
        item.fbStatus = parsedMeta.data.status;

        page.lastStatus = 'connected';
        page.lastError = null;
        page.lastCheckedAt = new Date().toISOString();

        if (parsedMeta.data.autoSubmit && parsedMeta.data.status === 'publish') {
          item.autoSubmitAttempted = true;
          const linkedPage = await resolveOrCreateFbSubmissionPage(
            authHeaders,
            user.role,
            backendFbPages,
            page,
            parsedMeta.data.category,
          );
          if (!linkedPage) {
            item.submitMessage = 'Posted to Facebook, but no matching Facebook Page entry was found in NewsWork.';
          } else {
            item.linkedFacebookPageId = linkedPage._id;
            const subRes = await fetch(`${getBackendOrigin()}/api/submissions/videos`, {
              method: 'POST',
              headers: { ...authHeaders, 'Content-Type': 'application/json' },
              body: JSON.stringify({
                facebookPageId: linkedPage._id,
                title: parsedMeta.data.title.trim(),
                videoUrl: publishedUrl,
                category: parsedMeta.data.category,
                uploadedAt: new Date().toISOString(),
                notes: `Auto-published via Facebook Video Auto-Post (${page.name})`,
              }),
              signal: AbortSignal.timeout(10000),
            });
            const subJson = await subRes.json().catch(() => null);
            if (subRes.ok && subJson?.success) {
              item.submitSuccess = true;
              item.submissionId = subJson.data?._id ? String(subJson.data._id) : null;
              item.submitMessage = `Auto-submitted to ${linkedPage.name}`;
            } else if (subRes.status === 403) {
              item.submitMessage =
                'Posted to Facebook. Auto-submit for Admin requires deploying the latest backend API or posting as a Worker.';
            } else {
              item.submitMessage =
                subJson?.message || 'Posted to Facebook, but auto-submit failed';
            }
          }
        } else if (parsedMeta.data.autoSubmit && parsedMeta.data.status === 'draft') {
          item.submitMessage = 'Saved as draft on Facebook';
        }
      } catch (err: any) {
        const msg = err?.message || 'Failed to publish video to Facebook';
        item.publishError = msg;
        page.lastStatus = 'error';
        page.lastError = msg;
        page.lastCheckedAt = new Date().toISOString();
      }

      return item;
    });

    // Save updated page statuses
    const updatedMap = new Map(targetPages.map((p) => [p._id, p]));
    const updatedByFbId = new Map(targetPages.map((p) => [p.fbPageId, p]));
    await writeStore(
      'fb-pages.enc.json',
      allPages.map((p) => {
        const next = updatedMap.get(p._id) || updatedByFbId.get(p.fbPageId);
        if (!next) return p;
        return {
          ...next,
          encryptedAccessToken: next.encryptedAccessToken || p.encryptedAccessToken,
        };
      }),
    );

    const nowIso = new Date().toISOString();
    const derivedSourceType: IFacebookVideoBroadcast['videoSourceType'] =
      !hasMasterSource && hasPerPageOverrides
        ? 'per-page'
        : videoBytes || videoDiskPath
          ? 'upload'
          : 'url';

    const broadcast: IFacebookVideoBroadcast = {
      _id: crypto.randomUUID(),
      title: parsedMeta.data.title.trim(),
      description: parsedMeta.data.description || '',
      category: parsedMeta.data.category,
      videoSourceType: derivedSourceType,
      videoUrl: safeVideoUrl || null,
      videoFileName,
      thumbnailUrl: parsedMeta.data.thumbnailUrl?.trim() || null,
      applyPageWatermarks,
      status: parsedMeta.data.status,
      autoSubmit: parsedMeta.data.autoSubmit,
      authorId: user.id,
      authorName: user.name,
      creditWorkerId: parsedMeta.data.creditWorkerId || user.id,
      creditWorkerName: user.name,
      totalPages: results.length,
      publishedCount: results.filter((r) => r.publishSuccess).length,
      submittedCount: results.filter((r) => r.submitSuccess).length,
      failedCount: results.filter((r) => !r.publishSuccess).length,
      lastEditedByName: null,
      editCount: 0,
      results,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const history = await readStore<IFacebookVideoBroadcast[]>('fb-history.enc.json', []);
    history.unshift(broadcast);
    await writeStore('fb-history.enc.json', history.slice(0, 100));
    return broadcast;
  };

  const lockPromise = runBroadcast().finally(() => {
    fallbackBroadcastLocks.delete(lockKey);
  });
  fallbackBroadcastLocks.set(lockKey, lockPromise);
  const broadcast = await lockPromise;

  return Response.json(
    {
      success: broadcast.publishedCount > 0,
      message:
        broadcast.publishedCount > 0
          ? `Published video to ${broadcast.publishedCount}/${broadcast.totalPages} Facebook page(s)${broadcast.autoSubmit ? ` and auto-submitted ${broadcast.submittedCount} video link(s)` : ''}.`
          : 'Failed to publish video to selected Facebook pages. Check individual page errors below.',
      data: broadcast,
    },
    { status: 201 },
  );
}

export async function fallbackGetFbHistory(req: NextRequest, user: SessionUser) {
  const limitNum = Math.min(100, Math.max(1, parseInt(req.nextUrl.searchParams.get('limit') || '50', 10) || 50));
  const history = await readStore<IFacebookVideoBroadcast[]>('fb-history.enc.json', []);
  const scoped =
    user.role === UserRole.WORKER
      ? history.filter((item) => item.authorId === user.id || item.creditWorkerId === user.id)
      : history;
  const stats = {
    totalBroadcasts: scoped.length,
    totalSubmittedVideos: scoped.reduce((sum, item) => sum + (item.submittedCount || 0), 0),
    totalPublishedVideos: scoped.reduce((sum, item) => sum + (item.publishedCount || 0), 0),
  };
  return Response.json({ success: true, data: scoped.slice(0, limitNum), stats });
}

export async function fallbackUpdateFbBroadcast(user: SessionUser, id: string, body: any) {
  const parsed = FacebookVideoBroadcastUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { success: false, message: parsed.error.errors[0]?.message || 'Validation failed' },
      { status: 400 },
    );
  }
  const history = await readStore<IFacebookVideoBroadcast[]>('fb-history.enc.json', []);
  const idx = history.findIndex((item) => item._id === id);
  if (idx === -1) {
    return Response.json({ success: false, message: 'Video broadcast not found' }, { status: 404 });
  }
  const target = history[idx];
  if (!canUserEditFacebookVideoBroadcast(user, target)) {
    return Response.json(
      { success: false, message: 'Forbidden: You can only edit videos you published.' },
      { status: 403 },
    );
  }
  const allPages = await readStore<StoredFacebookPublisherPage[]>('fb-pages.enc.json', []);
  const pageMap = new Map(allPages.map((p) => [p._id, p]));

  let updatedCount = 0;
  let failedCount = 0;
  const updatedResults = await runWithConcurrency(target.results, CONCURRENCY, async (resItem) => {
    if (!resItem.publishSuccess && !resItem.fbVideoId) return resItem;
    const page = pageMap.get(resItem.pageConfigId);
    if (!page || !resItem.fbVideoId) {
      failedCount += 1;
      return { ...resItem, publishError: 'Page or video ID missing for update.' };
    }
    try {
      const token = await decryptToken(page.encryptedAccessToken);
      const endpoint = `https://graph.facebook.com/${FACEBOOK_GRAPH_API_VERSION}/${encodeURIComponent(resItem.fbVideoId)}`;
      const form = new URLSearchParams();
      form.set('access_token', token);
      form.set('title', parsed.data.title.trim());
      form.set('description', parsed.data.description.trim());
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body: form.toString(),
        signal: AbortSignal.timeout(GRAPH_TIMEOUT_MS),
      });
      const text = await res.text();
      if (!res.ok) {
        failedCount += 1;
        return { ...resItem, publishError: formatGraphError(res.status, text) };
      }
      updatedCount += 1;
      return {
        ...resItem,
        publishError: null,
        submitMessage: resItem.submitSuccess ? 'Updated on Facebook & synced' : resItem.submitMessage,
      };
    } catch (err: any) {
      failedCount += 1;
      return { ...resItem, publishError: err?.message || 'Failed to update video metadata' };
    }
  });

  if (updatedCount > 0) {
    history[idx] = {
      ...target,
      title: parsed.data.title.trim(),
      description: parsed.data.description || '',
      category: parsed.data.category,
      results: updatedResults,
      lastEditedByName: user.name,
      editCount: (target.editCount || 0) + 1,
      updatedAt: new Date().toISOString(),
    };
    await writeStore('fb-history.enc.json', history);
  }

  return Response.json(
    {
      success: updatedCount > 0,
      message:
        updatedCount > 0
          ? `Updated video title & caption on ${updatedCount} Facebook page(s)${failedCount > 0 ? ` (${failedCount} failed)` : ''}.`
          : 'Could not update video metadata on Facebook.',
      data: history[idx],
    },
    { status: updatedCount > 0 ? 200 : 400 },
  );
}

export async function fallbackDeleteFbBroadcast(user: SessionUser, id: string) {
  const history = await readStore<IFacebookVideoBroadcast[]>('fb-history.enc.json', []);
  const idx = history.findIndex((item) => item._id === id);
  if (idx === -1) {
    return Response.json({ success: false, message: 'Video broadcast not found' }, { status: 404 });
  }
  const target = history[idx];
  if (!canUserEditFacebookVideoBroadcast(user, target)) {
    return Response.json(
      { success: false, message: 'Forbidden: You can only delete videos you published.' },
      { status: 403 },
    );
  }

  const allPages = await readStore<StoredFacebookPublisherPage[]>('fb-pages.enc.json', []);
  const pageMap = new Map(allPages.map((p) => [p._id, p]));

  let deletedCount = 0;
  let alreadyMissingCount = 0;
  let failedCount = 0;

  const processed = await runWithConcurrency(target.results, CONCURRENCY, async (resItem) => {
    if (!resItem.publishSuccess && !resItem.fbVideoId) {
      return { keep: false, item: resItem };
    }
    const page = pageMap.get(resItem.pageConfigId);
    const fbVideoId = resItem.fbVideoId ? String(resItem.fbVideoId).trim() : '';
    if (!page || !/^\d{5,30}$/.test(fbVideoId)) {
      alreadyMissingCount += 1;
      return { keep: false, item: resItem };
    }

    try {
      const token = await decryptToken(page.encryptedAccessToken);
      const endpoint = new URL(
        `https://graph.facebook.com/${FACEBOOK_GRAPH_API_VERSION}/${encodeURIComponent(fbVideoId)}`,
      );
      endpoint.searchParams.set('access_token', token);
      const res = await fetch(endpoint.href, {
        method: 'DELETE',
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(GRAPH_TIMEOUT_MS),
      });
      const text = await res.text();
      if (!res.ok) {
        const formatted = formatGraphError(res.status, text);
        if (isFacebookVideoAlreadyDeletedError(res.status, formatted)) {
          alreadyMissingCount += 1;
          return { keep: false, item: resItem };
        }
        failedCount += 1;
        return { keep: true, item: { ...resItem, publishError: formatted } };
      }
      deletedCount += 1;
      return { keep: false, item: resItem };
    } catch (err: any) {
      failedCount += 1;
      return {
        keep: true,
        item: { ...resItem, publishError: err?.message || 'Failed to delete video from Facebook' },
      };
    }
  });

  const summary = summarizeFacebookVideoDeleteOutcome({
    deletedCount,
    alreadyMissingCount,
    failedCount,
  });

  let updatedBroadcast: IFacebookVideoBroadcast | null = null;
  if (summary.removedBroadcast) {
    history.splice(idx, 1);
  } else {
    const remainingResults = processed.filter((p) => p.keep).map((p) => p.item);
    updatedBroadcast = {
      ...target,
      results: remainingResults,
      totalPages: remainingResults.length,
      publishedCount: remainingResults.filter((r) => r.publishSuccess).length,
      submittedCount: remainingResults.filter((r) => r.submitSuccess).length,
      failedCount: remainingResults.filter((r) => !r.publishSuccess).length,
      updatedAt: new Date().toISOString(),
    };
    history[idx] = updatedBroadcast;
  }

  await writeStore('fb-history.enc.json', history);

  return Response.json(
    {
      success: summary.removedBroadcast || deletedCount + alreadyMissingCount > 0,
      message: summary.message,
      data: {
        deletedId: id,
        removedBroadcast: summary.removedBroadcast,
        deletedCount: summary.deletedCount,
        alreadyMissingCount: summary.alreadyMissingCount,
        failedCount: summary.failedCount,
        broadcast: updatedBroadcast,
      },
    },
    { status: summary.removedBroadcast || deletedCount + alreadyMissingCount > 0 ? 200 : 400 },
  );
}

const MAX_META_PROXY_CHUNK_BYTES = Math.floor(3.5 * 1024 * 1024);

export interface MetaResumableTargetSession {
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

export interface MetaResumableFailedTarget {
  pageConfigId: string;
  pageName: string;
  fbPageId: string;
  pageUrl: string;
  linkedFacebookPageId: string | null;
  error: string;
}

async function resolveSelectedPublisherPages(
  req: NextRequest,
  pageConfigIds: string[],
): Promise<{
  allPages: StoredFacebookPublisherPage[];
  targetPages: StoredFacebookPublisherPage[];
}> {
  const [allPages, upstreamPages] = await Promise.all([
    readStore<StoredFacebookPublisherPage[]>('fb-pages.enc.json', []),
    fetchUpstreamFbPublisherPages(req),
  ]);
  const selectedSet = new Set(pageConfigIds);
  const localById = new Map(allPages.map((p) => [p._id, p]));
  const localByFbId = new Map(allPages.map((p) => [p.fbPageId, p]));

  const resolvedTargetMap = new Map<string, StoredFacebookPublisherPage>();
  for (const p of allPages) {
    if (selectedSet.has(p._id) && p.active) {
      resolvedTargetMap.set(p._id, p);
    }
  }
  for (const up of upstreamPages) {
    if (!selectedSet.has(up._id) || !up.active) continue;
    if (resolvedTargetMap.has(up._id)) continue;
    const localMatch = localById.get(up._id) || localByFbId.get(up.fbPageId);
    if (localMatch) {
      resolvedTargetMap.set(up._id, {
        ...localMatch,
        _id: up._id,
        name: up.name || localMatch.name,
        fbPageId: up.fbPageId || localMatch.fbPageId,
        pageUrl: up.pageUrl || localMatch.pageUrl,
        category: up.category || localMatch.category,
        linkedFacebookPageId: up.linkedFacebookPageId ?? localMatch.linkedFacebookPageId ?? null,
        active: true,
      });
    } else {
      resolvedTargetMap.set(up._id, {
        _id: up._id,
        name: up.name,
        fbPageId: up.fbPageId,
        pageUrl: up.pageUrl,
        category: up.category || 'National',
        encryptedAccessToken: '',
        tokenHint: up.tokenHint || '••••••',
        defaultStatus: up.defaultStatus || 'publish',
        linkedFacebookPageId: up.linkedFacebookPageId || null,
        watermarkLogoDataUrl: up.watermarkLogoDataUrl || null,
        watermarkPosition: up.watermarkPosition || 'top-right',
        watermarkScalePct: up.watermarkScalePct ?? 14,
        watermarkOpacity: up.watermarkOpacity ?? 92,
        active: true,
        lastCheckedAt: up.lastCheckedAt || null,
        lastStatus: up.lastStatus || 'untested',
        lastError: up.lastError || null,
        followerCount: up.followerCount ?? null,
        createdBy: 'upstream',
        createdAt: up.createdAt,
        updatedAt: up.updatedAt,
      });
    }
  }

  return {
    allPages,
    targetPages: Array.from(resolvedTargetMap.values()),
  };
}

export async function startMetaResumableVideoSessions(
  req: NextRequest,
  _user: SessionUser,
  options: {
    pageConfigIds: string[];
    files: Array<{ field: string; name: string; mime: string; size: number }>;
  },
) {
  if (!Array.isArray(options.pageConfigIds) || options.pageConfigIds.length === 0) {
    return Response.json(
      { success: false, message: 'Select at least one active Facebook page.' },
      { status: 400 },
    );
  }
  if (!Array.isArray(options.files) || options.files.length === 0) {
    return Response.json(
      { success: false, message: 'At least one video file descriptor is required.' },
      { status: 400 },
    );
  }

  const fileByField = new Map<
    string,
    { field: string; name: string; mime: string; size: number }
  >();
  for (const f of options.files) {
    const field = String(f.field || '').trim();
    const name = String(f.name || 'video.mp4').trim();
    const mime = String(f.mime || 'video/mp4').split(';')[0].trim().toLowerCase() || 'video/mp4';
    const size = Number(f.size);
    if (!isAllowedFacebookVideoFile(mime, name)) {
      return Response.json(
        { success: false, message: `Unsupported video format for "${name}". Upload MP4, MOV, WebM, AVI, or 3GP.` },
        { status: 400 },
      );
    }
    if (!Number.isInteger(size) || size <= 0 || size > MAX_FACEBOOK_VIDEO_UPLOAD_BYTES) {
      return Response.json(
        { success: false, message: `"${name}" must be 10 GB or smaller.` },
        { status: 400 },
      );
    }
    fileByField.set(field, { field, name, mime, size });
  }

  const { targetPages } = await resolveSelectedPublisherPages(req, options.pageConfigIds);
  if (targetPages.length === 0) {
    return Response.json(
      { success: false, message: 'No active Facebook pages matched your selection.' },
      { status: 400 },
    );
  }

  const pagesWithLocalToken = targetPages.filter((p) => Boolean(p.encryptedAccessToken));
  if (pagesWithLocalToken.length === 0) {
    const sampleNames = targetPages
      .slice(0, 3)
      .map((p) => p.name)
      .join(', ');
    return Response.json(
      {
        success: false,
        needsTokenSync: true,
        message: `Direct video upload needs each page's Access Token synced once here (${sampleNames}${targetPages.length > 3 ? ` +${targetPages.length - 3} more` : ''}). Click "Sync Page Tokens" to paste all tokens in one step (or switch to Video URL mode).`,
      },
      { status: 400 },
    );
  }

  const masterFile = fileByField.get('master') || null;
  const readyTargets: MetaResumableTargetSession[] = [];
  const failedTargets: MetaResumableFailedTarget[] = [];

  await runWithConcurrency(targetPages, 3, async (page) => {
    const fileDesc = fileByField.get(`page:${page._id}`) || masterFile;
    if (!fileDesc) return;

    const cleanId = normalizeFacebookPageId(page.fbPageId);
    if (!page.encryptedAccessToken) {
      failedTargets.push({
        pageConfigId: page._id,
        pageName: page.name,
        fbPageId: cleanId,
        pageUrl: page.pageUrl,
        linkedFacebookPageId: page.linkedFacebookPageId || null,
        error:
          'Page Access Token not synced for direct upload yet. Edit this page in Connected Pages and save its token once.',
      });
      return;
    }

    try {
      const token = await decryptToken(page.encryptedAccessToken);
      const endpoint = `https://graph-video.facebook.com/${FACEBOOK_GRAPH_API_VERSION}/${encodeURIComponent(cleanId)}/videos`;
      const params = new URLSearchParams();
      params.set('access_token', token);
      params.set('upload_phase', 'start');
      params.set('file_size', String(fileDesc.size));

      const encodedStartBody = params.toString();
      const { res, text } = await fetchMetaGraphWithRetry(
        () =>
          fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
            body: encodedStartBody,
            signal: AbortSignal.timeout(30000),
          }),
        { maxRetries: 3 },
      );
      if (!res.ok) {
        failedTargets.push({
          pageConfigId: page._id,
          pageName: page.name,
          fbPageId: cleanId,
          pageUrl: page.pageUrl,
          linkedFacebookPageId: page.linkedFacebookPageId || null,
          error: formatGraphError(res.status, text),
        });
        return;
      }

      const data = JSON.parse(text) as {
        upload_session_id?: string;
        video_id?: string;
        start_offset?: string | number;
        end_offset?: string | number;
      };
      if (!data.upload_session_id) {
        throw new Error('Facebook did not return an upload session ID.');
      }
      readyTargets.push({
        field: fileDesc.field,
        pageConfigId: page._id,
        pageName: page.name,
        fbPageId: cleanId,
        pageUrl: page.pageUrl,
        linkedFacebookPageId: page.linkedFacebookPageId || null,
        uploadSessionId: String(data.upload_session_id),
        videoId: String(data.video_id || ''),
        fileName: fileDesc.name,
        fileSize: fileDesc.size,
        startOffset: Number(data.start_offset ?? 0),
        endOffset: Number(data.end_offset ?? Math.min(fileDesc.size, MAX_META_PROXY_CHUNK_BYTES)),
      });
    } catch (err: any) {
      failedTargets.push({
        pageConfigId: page._id,
        pageName: page.name,
        fbPageId: cleanId,
        pageUrl: page.pageUrl,
        linkedFacebookPageId: page.linkedFacebookPageId || null,
        error: err?.message || 'Could not start Facebook video upload session.',
      });
    }
  });

  if (readyTargets.length === 0) {
    return Response.json(
      {
        success: false,
        message: failedTargets[0]?.error || 'Could not start Facebook video upload session.',
      },
      { status: 400 },
    );
  }

  return Response.json({
    success: true,
    data: {
      readyTargets,
      failedTargets,
      maxChunkBytes: MAX_META_PROXY_CHUNK_BYTES,
    },
  });
}

export async function transferMetaResumableChunk(
  req: NextRequest,
  _user: SessionUser,
  options: {
    targets: MetaResumableTargetSession[];
    offset: number;
    chunkBytes: ArrayBuffer;
  },
) {
  if (!Array.isArray(options.targets) || options.targets.length === 0) {
    return Response.json(
      { success: false, message: 'No target upload sessions provided.' },
      { status: 400 },
    );
  }
  if (
    options.chunkBytes.byteLength <= 0 ||
    options.chunkBytes.byteLength > 4 * 1024 * 1024
  ) {
    return Response.json(
      { success: false, message: 'Chunk size must be between 1 byte and 4 MB.' },
      { status: 400 },
    );
  }

  const pageIds = options.targets.map((t) => t.pageConfigId);
  const { targetPages } = await resolveSelectedPublisherPages(req, pageIds);
  const pageById = new Map(targetPages.map((p) => [p._id, p]));
  const pageByFbId = new Map(targetPages.map((p) => [p.fbPageId, p]));

  const updatedTargets: MetaResumableTargetSession[] = [];
  const failedTargets: MetaResumableFailedTarget[] = [];

  const sharedChunkBlob = new Blob([options.chunkBytes], {
    type: 'application/octet-stream',
  });

  const chunkEnd = options.offset + options.chunkBytes.byteLength;
  const chunkView = new Uint8Array(options.chunkBytes);

  await runWithConcurrency(options.targets, 6, async (target) => {
    const page = pageById.get(target.pageConfigId) || pageByFbId.get(target.fbPageId);
    const resolvedPageName = page?.name || target.pageName || target.fbPageId;
    const resolvedPageUrl = page?.pageUrl || target.pageUrl || '';
    const resolvedLinkedId = page?.linkedFacebookPageId || target.linkedFacebookPageId || null;

    if (!page || !page.encryptedAccessToken) {
      failedTargets.push({
        pageConfigId: target.pageConfigId,
        pageName: resolvedPageName,
        fbPageId: target.fbPageId,
        pageUrl: resolvedPageUrl,
        linkedFacebookPageId: resolvedLinkedId,
        error: 'Page Access Token missing or page inactive.',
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
      const token = await decryptToken(page.encryptedAccessToken);
      const endpoint = `https://graph-video.facebook.com/${FACEBOOK_GRAPH_API_VERSION}/${encodeURIComponent(target.fbPageId)}/videos`;
      const loopStartedAt = Date.now();
      const VERCEL_TRANSFER_BUDGET_MS = 25000;
      let completedSubChunks = 0;
      let stalled = 0;

      while (!isComplete() && cursorStart >= options.offset && cursorStart < chunkEnd) {
        if (completedSubChunks >= 1 && Date.now() - loopStartedAt >= VERCEL_TRANSFER_BUDGET_MS) {
          break;
        }
        const relStart = cursorStart - options.offset;
        const maxSliceEnd = cursorEnd > cursorStart ? Math.min(chunkEnd, cursorEnd) : chunkEnd;
        const relEnd = maxSliceEnd - options.offset;
        if (relEnd <= relStart) break;

        const subBlob =
          relStart === 0 && relEnd === chunkView.byteLength
            ? sharedChunkBlob
            : new Blob([chunkView.slice(relStart, relEnd)], {
                type: 'application/octet-stream',
              });
        const sendOffset = cursorStart;
        const expectedNext = sendOffset + (relEnd - relStart);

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
              signal: AbortSignal.timeout(22000),
            });
          },
          { maxRetries: 1 },
        );
        if (!res.ok) {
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

        const data = JSON.parse(text) as {
          start_offset?: string | number;
          end_offset?: string | number;
        };
        const parsedStart = data.start_offset !== undefined ? Number(data.start_offset) : NaN;
        const parsedEnd = data.end_offset !== undefined ? Number(data.end_offset) : NaN;
        const nextStart = Number.isFinite(parsedStart) ? parsedStart : expectedNext;
        const nextEnd =
          Number.isFinite(parsedEnd) && parsedEnd >= nextStart
            ? parsedEnd
            : Math.min(target.fileSize, nextStart + MAX_META_PROXY_CHUNK_BYTES);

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
        error: err?.message || 'Chunk upload to Facebook failed.',
      });
    }
  });

  if (updatedTargets.length === 0) {
    return Response.json(
      {
        success: false,
        message: failedTargets[0]?.error || 'All Facebook chunk uploads failed.',
      },
      { status: 400 },
    );
  }

  return Response.json({
    success: true,
    data: {
      updatedTargets,
      failedTargets,
    },
  });
}

export async function finishMetaResumableBroadcast(
  req: NextRequest,
  user: SessionUser,
  options: {
    title: string;
    description: string;
    category: string;
    thumbnailUrl?: string;
    status: 'publish' | 'draft';
    pageConfigIds: string[];
    pageVideoUrls?: Record<string, string>;
    autoSubmit: boolean;
    creditWorkerId?: string | null;
    idempotencyKey?: string;
    metaReadyTargets: MetaResumableTargetSession[];
    metaFailedTargets?: MetaResumableFailedTarget[];
    sourceMode?: 'upload' | 'per-page';
  },
) {
  const sanitizedPageVideoUrls: Record<string, string> = {};
  if (options.pageVideoUrls && typeof options.pageVideoUrls === 'object') {
    for (const [k, raw] of Object.entries(options.pageVideoUrls)) {
      if (typeof raw === 'string' && raw.trim()) {
        try {
          sanitizedPageVideoUrls[k] = assertSafeExternalVideoUrl(raw.trim());
        } catch (err: any) {
          return Response.json(
            { success: false, message: err?.message || 'Invalid page video URL' },
            { status: 400 },
          );
        }
      }
    }
  }

  const parsedMeta = FacebookVideoBroadcastSchema.safeParse({
    title: options.title,
    description: options.description,
    category: options.category,
    thumbnailUrl: options.thumbnailUrl || undefined,
    status: options.status,
    pageConfigIds: options.pageConfigIds,
    autoSubmit: options.autoSubmit,
    applyPageWatermarks: false,
    pageVideoUrls: sanitizedPageVideoUrls,
    creditWorkerId: options.creditWorkerId || null,
    idempotencyKey: options.idempotencyKey,
  });
  if (!parsedMeta.success) {
    return Response.json(
      { success: false, message: parsedMeta.error.errors[0]?.message || 'Validation failed' },
      { status: 400 },
    );
  }

  const { allPages, targetPages } = await resolveSelectedPublisherPages(
    req,
    parsedMeta.data.pageConfigIds,
  );
  if (targetPages.length === 0) {
    return Response.json(
      { success: false, message: 'No active Facebook pages matched your selection.' },
      { status: 400 },
    );
  }

  const lockKey = parsedMeta.data.idempotencyKey
    ? `idem:${user.id}:${parsedMeta.data.idempotencyKey}`
    : `meta-fp:${user.id}::${normalizeFacebookPostTitle(parsedMeta.data.title)}::${targetPages.map((p) => p._id).sort().join(',')}`;

  const existingLock = fallbackBroadcastLocks.get(lockKey);
  if (existingLock) {
    const shared = await existingLock;
    return Response.json({
      success: shared.publishedCount > 0,
      message: `Published video to ${shared.publishedCount}/${shared.totalPages} Facebook page(s) (duplicate prevented).`,
      data: shared,
    });
  }

  const readyMap = new Map((options.metaReadyTargets || []).map((t) => [t.pageConfigId, t]));
  const preFailedMap = new Map(
    (options.metaFailedTargets || []).map((f) => [f.pageConfigId, f]),
  );
  const authHeaders = extractAuthHeaders(req);
  const backendFbPages = await fetchBackendFacebookPages(authHeaders);

  const runBroadcast = async (): Promise<IFacebookVideoBroadcast> => {
    const results = await runWithConcurrency<
      StoredFacebookPublisherPage,
      IFacebookVideoPublishResult
    >(targetPages, CONCURRENCY, async (page) => {
      const ready = readyMap.get(page._id);
      const preFailed = preFailedMap.get(page._id);
      const customUrl = sanitizedPageVideoUrls[page._id] || '';
      const isPerPage = options.sourceMode === 'per-page';

      const item: IFacebookVideoPublishResult = {
        pageConfigId: page._id,
        pageName: page.name,
        fbPageId: page.fbPageId,
        pageUrl: page.pageUrl,
        publishSuccess: false,
        fbVideoId: null,
        publishedUrl: null,
        fbStatus: null,
        publishError: null,
        logoApplied: false,
        usedCustomPageVideo: isPerPage,
        autoSubmitAttempted: false,
        submitSuccess: false,
        submissionId: null,
        linkedFacebookPageId: page.linkedFacebookPageId || null,
        submitMessage: null,
      };

      if (preFailed && !ready && !customUrl) {
        item.publishError = preFailed.error;
        page.lastStatus = 'error';
        page.lastError = preFailed.error;
        page.lastCheckedAt = new Date().toISOString();
        return item;
      }

      try {
        if (!page.encryptedAccessToken) {
          throw new Error(
            'Page Access Token not synced for direct upload yet. Edit this page in Connected Pages and save its token once.',
          );
        }
        const cleanId = normalizeFacebookPageId(page.fbPageId);
        const token = await decryptToken(page.encryptedAccessToken);
        const endpoint = `https://graph-video.facebook.com/${FACEBOOK_GRAPH_API_VERSION}/${encodeURIComponent(cleanId)}/videos`;

        let fbVideoId = ready?.videoId || '';
        if (ready) {
          const params = new URLSearchParams();
          params.set('access_token', token);
          params.set('upload_phase', 'finish');
          params.set('upload_session_id', ready.uploadSessionId);
          params.set('title', parsedMeta.data.title.trim());
          if (parsedMeta.data.description.trim()) {
            params.set('description', parsedMeta.data.description.trim());
          }
          if (parsedMeta.data.thumbnailUrl?.trim()) {
            params.set('thumb', assertSafeExternalVideoUrl(parsedMeta.data.thumbnailUrl.trim()));
          }
          if (parsedMeta.data.status === 'draft') {
            params.set('published', 'false');
            params.set('unpublished_content_type', 'DRAFT');
          } else {
            params.set('published', 'true');
          }

          const encodedFinishBody = params.toString();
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
              page.lastStatus = 'error';
              page.lastError = errMsg;
              page.lastCheckedAt = new Date().toISOString();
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
            page.lastStatus = 'error';
            page.lastError = errMsg;
            page.lastCheckedAt = new Date().toISOString();
            return item;
          }
          if (finishJson.id) fbVideoId = String(finishJson.id);
        } else if (customUrl) {
          const params = new URLSearchParams();
          params.set('access_token', token);
          params.set('file_url', customUrl);
          params.set('title', parsedMeta.data.title.trim());
          if (parsedMeta.data.description.trim()) {
            params.set('description', parsedMeta.data.description.trim());
          }
          if (parsedMeta.data.thumbnailUrl?.trim()) {
            params.set('thumb', assertSafeExternalVideoUrl(parsedMeta.data.thumbnailUrl.trim()));
          }
          if (parsedMeta.data.status === 'draft') {
            params.set('published', 'false');
            params.set('unpublished_content_type', 'DRAFT');
          } else {
            params.set('published', 'true');
          }
          const encodedUrlBody = params.toString();
          const { res, text } = await fetchMetaGraphWithRetry(
            () =>
              fetch(endpoint, {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
                body: encodedUrlBody,
                signal: AbortSignal.timeout(GRAPH_VIDEO_TIMEOUT_MS),
              }),
            { maxRetries: 3 },
          );
          if (!res.ok) {
            const errMsg = formatGraphError(res.status, text);
            item.publishError = errMsg;
            if (!isRetryableMetaGraphError(res.status, text)) {
              page.lastStatus = 'error';
              page.lastError = errMsg;
              page.lastCheckedAt = new Date().toISOString();
            }
            return item;
          }
          const data = JSON.parse(text) as { id?: string };
          fbVideoId = data?.id ? String(data.id) : '';
        } else {
          throw new Error('No uploaded video session or custom video URL provided for this page.');
        }

        if (!fbVideoId) {
          throw new Error('Facebook accepted the upload without returning a video ID.');
        }

        const statusCheck = await fetchVideoStatusAndPermalink(fbVideoId, token, {
          expectPublished: parsedMeta.data.status === 'publish',
          maxPolls: 3,
          delayMs: 2500,
        });
        if (statusCheck.state === 'error' || statusCheck.state === 'unpublished') {
          const errMsg = statusCheck.error || 'Facebook rejected or hid this video after upload.';
          item.fbVideoId = fbVideoId;
          item.publishError = errMsg;
          page.lastStatus = 'error';
          page.lastError = errMsg;
          page.lastCheckedAt = new Date().toISOString();
          return item;
        }
        const publishedUrl = buildFacebookVideoUrl(cleanId, fbVideoId, statusCheck.permalinkUrl);
        if (statusCheck.state === 'processing') {
          item.submitMessage =
            'Uploaded to Facebook (still processing — link may take 1–5 min to appear)';
        }

        item.publishSuccess = true;
        item.fbVideoId = fbVideoId;
        item.publishedUrl = publishedUrl;
        item.fbStatus = parsedMeta.data.status;

        page.lastStatus = 'connected';
        page.lastError = null;
        page.lastCheckedAt = new Date().toISOString();

        if (parsedMeta.data.autoSubmit && parsedMeta.data.status === 'publish') {
          item.autoSubmitAttempted = true;
          const linkedPage = await resolveOrCreateFbSubmissionPage(
            authHeaders,
            user.role,
            backendFbPages,
            page,
            parsedMeta.data.category,
          );
          if (!linkedPage) {
            item.submitMessage = 'Posted to Facebook, but no matching Facebook Page entry was found in NewsWork.';
          } else {
            item.linkedFacebookPageId = linkedPage._id;
            const subRes = await fetch(`${getBackendOrigin()}/api/submissions/videos`, {
              method: 'POST',
              headers: { ...authHeaders, 'Content-Type': 'application/json' },
              body: JSON.stringify({
                facebookPageId: linkedPage._id,
                title: parsedMeta.data.title.trim(),
                videoUrl: publishedUrl,
                category: parsedMeta.data.category,
                uploadedAt: new Date().toISOString(),
                notes: `Auto-published via Facebook Video Auto-Post (${page.name})`,
              }),
              signal: AbortSignal.timeout(10000),
            });
            const subJson = await subRes.json().catch(() => null);
            if (subRes.ok && subJson?.success) {
              item.submitSuccess = true;
              item.submissionId = subJson.data?._id ? String(subJson.data._id) : null;
              item.submitMessage = `Auto-submitted to ${linkedPage.name}`;
            } else if (subRes.status === 403) {
              item.submitMessage =
                'Posted to Facebook. Auto-submit for Admin requires deploying the latest backend API or posting as a Worker.';
            } else {
              item.submitMessage =
                subJson?.message || 'Posted to Facebook, but auto-submit failed';
            }
          }
        } else if (parsedMeta.data.autoSubmit && parsedMeta.data.status === 'draft') {
          item.submitMessage = 'Saved as draft on Facebook';
        }
      } catch (err: any) {
        const msg = err?.message || 'Failed to finalize Facebook video upload';
        item.publishError = msg;
        page.lastStatus = 'error';
        page.lastError = msg;
        page.lastCheckedAt = new Date().toISOString();
      }

      return item;
    });

    const updatedMap = new Map(targetPages.map((p) => [p._id, p]));
    const updatedByFbId = new Map(targetPages.map((p) => [p.fbPageId, p]));
    await writeStore(
      'fb-pages.enc.json',
      allPages.map((p) => {
        const next = updatedMap.get(p._id) || updatedByFbId.get(p.fbPageId);
        if (!next) return p;
        return {
          ...next,
          encryptedAccessToken: next.encryptedAccessToken || p.encryptedAccessToken,
        };
      }),
    );

    const nowIso = new Date().toISOString();
    const firstFileName = options.metaReadyTargets[0]?.fileName || null;
    const broadcast: IFacebookVideoBroadcast = {
      _id: crypto.randomUUID(),
      title: parsedMeta.data.title.trim(),
      description: parsedMeta.data.description || '',
      category: parsedMeta.data.category,
      videoSourceType: options.sourceMode === 'per-page' ? 'per-page' : 'upload',
      videoUrl: null,
      videoFileName: firstFileName,
      thumbnailUrl: parsedMeta.data.thumbnailUrl?.trim() || null,
      applyPageWatermarks: false,
      status: parsedMeta.data.status,
      autoSubmit: parsedMeta.data.autoSubmit,
      authorId: user.id,
      authorName: user.name,
      creditWorkerId: parsedMeta.data.creditWorkerId || user.id,
      creditWorkerName: user.name,
      totalPages: results.length,
      publishedCount: results.filter((r) => r.publishSuccess).length,
      submittedCount: results.filter((r) => r.submitSuccess).length,
      failedCount: results.filter((r) => !r.publishSuccess).length,
      lastEditedByName: null,
      editCount: 0,
      results,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const history = await readStore<IFacebookVideoBroadcast[]>('fb-history.enc.json', []);
    history.unshift(broadcast);
    await writeStore('fb-history.enc.json', history.slice(0, 100));
    return broadcast;
  };

  const lockPromise = runBroadcast().finally(() => {
    fallbackBroadcastLocks.delete(lockKey);
  });
  fallbackBroadcastLocks.set(lockKey, lockPromise);
  const broadcast = await lockPromise;

  return Response.json(
    {
      success: broadcast.publishedCount > 0,
      message:
        broadcast.publishedCount > 0
          ? `Published video to ${broadcast.publishedCount}/${broadcast.totalPages} Facebook page(s)${broadcast.autoSubmit ? ` and auto-submitted ${broadcast.submittedCount} video link(s)` : ''}.`
          : 'Failed to publish video to selected Facebook pages. Check individual page errors below.',
      data: broadcast,
    },
    { status: 201 },
  );
}

export interface SyncPageTokenInputItem {
  pageId?: string;
  fbPageId?: string;
  name?: string;
  pageUrl?: string;
  category?: string;
  defaultStatus?: 'publish' | 'draft';
  accessToken: string;
}

export interface SyncPageTokenOutcome {
  syncedCount: number;
  failedCount: number;
  results: Array<{
    pageId: string;
    pageName: string;
    fbPageId: string;
    success: boolean;
    error?: string;
  }>;
  message: string;
}

/**
 * Verifies submitted Page Access Tokens against Meta Graph API, updates upstream
 * Render pages (when present), and encrypts tokens in this server's .data store
 * so direct MP4 uploads and per-page FFmpeg watermarking work across all pages.
 */
export async function syncFacebookPageTokensCore(options: {
  req: NextRequest;
  items: SyncPageTokenInputItem[];
  upstreamPages?: IFacebookPublisherPage[];
}): Promise<SyncPageTokenOutcome> {
  const cleanInputs = options.items
    .map((item) => ({
      ...item,
      accessToken: String(item.accessToken || '').trim(),
    }))
    .filter((item) => item.accessToken.length > 0);

  if (cleanInputs.length === 0) {
    return {
      syncedCount: 0,
      failedCount: 0,
      results: [],
      message: 'Paste at least one Page Access Token to sync.',
    };
  }

  const [localPages, fetchedUpstream] = await Promise.all([
    readStore<StoredFacebookPublisherPage[]>('fb-pages.enc.json', []),
    options.upstreamPages ? Promise.resolve(options.upstreamPages) : fetchUpstreamFbPublisherPages(options.req),
  ]);

  const combinedById = new Map<string, { _id: string; fbPageId: string; name: string; isUpstream: boolean }>();
  for (const l of localPages) {
    combinedById.set(l._id, { _id: l._id, fbPageId: l.fbPageId, name: l.name, isUpstream: false });
  }
  for (const u of fetchedUpstream) {
    combinedById.set(u._id, { _id: u._id, fbPageId: u.fbPageId, name: u.name, isUpstream: true });
  }
  const combinedList = Array.from(combinedById.values());
  const upstreamIdSet = new Set(fetchedUpstream.map((u) => u._id));

  const { matchedExisting, unmatched } = matchSubmittedItemsToExistingPages(cleanInputs, combinedList);
  const results: SyncPageTokenOutcome['results'] = [];
  const shadowItems: Parameters<typeof shadowSyncPagesAfterUpstreamMutation>[0]['submittedItems'] = [];
  const authHeaders = extractAuthHeaders(options.req);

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

    const check = await testGraphPageToken(match.fbPageId, cleanToken).catch((err: any) => ({
      connected: false as const,
      followerCount: null as number | null,
      error: err?.message || 'Unable to verify token with Meta Graph API',
    }));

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

    if (upstreamIdSet.has(match.pageId)) {
      let putError = '';
      const putRes = await fetch(
        `${getBackendOrigin()}/api/facebook-publisher/pages/${encodeURIComponent(match.pageId)}`,
        {
          method: 'PUT',
          headers: { ...authHeaders, 'Content-Type': 'application/json' },
          body: JSON.stringify({ accessToken: cleanToken }),
          signal: AbortSignal.timeout(25000),
        },
      ).catch((err: any) => {
        putError = err?.message || 'Backend server did not respond in time.';
        return null;
      });
      if (!putRes || !putRes.ok) {
        let serverMessage = putError;
        if (putRes) {
          const text = await putRes.text().catch(() => '');
          try {
            const parsed = JSON.parse(text) as { message?: string };
            serverMessage = parsed?.message || `HTTP ${putRes.status}`;
          } catch {
            serverMessage = `HTTP ${putRes.status}`;
          }
        }
        results.push({
          pageId: match.pageId,
          pageName: match.pageName,
          fbPageId: match.fbPageId,
          success: false,
          error: `Token verified with Meta, but failed to save to backend (${serverMessage}).`,
        });
        return;
      }
      await fetch(
        `${getBackendOrigin()}/api/facebook-publisher/pages/${encodeURIComponent(match.pageId)}/test`,
        {
          method: 'POST',
          headers: authHeaders,
          signal: AbortSignal.timeout(25000),
        },
      ).catch(() => null);
    }

    const nowIso = new Date().toISOString();
    shadowItems.push({
      _id: match.pageId,
      name: match.item.name || match.pageName,
      fbPageId: match.fbPageId,
      pageUrl: match.item.pageUrl,
      category: match.item.category,
      defaultStatus: match.item.defaultStatus,
      accessToken: cleanToken,
      active: true,
      lastCheckedAt: nowIso,
      lastStatus: 'connected',
      lastError: null,
      followerCount:
        'followerCount' in check && typeof check.followerCount === 'number'
          ? check.followerCount
          : undefined,
    });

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

  if (shadowItems.length > 0) {
    await shadowSyncPagesAfterUpstreamMutation({
      req: options.req,
      upstreamPages: fetchedUpstream,
      submittedItems: shadowItems,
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

export async function syncFacebookPageTokens(
  req: NextRequest,
  user: SessionUser,
  body: { items?: SyncPageTokenInputItem[]; bulkText?: string },
) {
  if (user.role !== UserRole.SUPER_ADMIN && user.role !== UserRole.MANAGER) {
    return Response.json(
      { success: false, message: 'Forbidden: Admin or Manager permission required' },
      { status: 403 },
    );
  }

  let items: SyncPageTokenInputItem[] = [];
  if (typeof body?.bulkText === 'string' && body.bulkText.trim()) {
    const parsedBulk = parseBulkFacebookPagesText(body.bulkText);
    if (parsedBulk.errors.length > 0 && parsedBulk.pages.length === 0) {
      return Response.json(
        { success: false, message: parsedBulk.errors[0].error, errors: parsedBulk.errors },
        { status: 400 },
      );
    }
    items = parsedBulk.pages.map((p) => ({
      fbPageId: p.fbPageId,
      name: p.name,
      pageUrl: p.pageUrl,
      category: p.category,
      defaultStatus: p.defaultStatus,
      accessToken: p.accessToken,
    }));
  } else if (Array.isArray(body?.items)) {
    items = body.items
      .filter((item) => item && typeof item.accessToken === 'string' && item.accessToken.trim().length > 0)
      .map((item) => ({
        pageId: item.pageId ? String(item.pageId).trim() : undefined,
        fbPageId: item.fbPageId ? String(item.fbPageId).trim() : undefined,
        accessToken: String(item.accessToken).trim(),
      }));
  }

  if (items.length === 0) {
    return Response.json(
      { success: false, message: 'Paste at least one Page Access Token to sync.' },
      { status: 400 },
    );
  }

  const outcome = await syncFacebookPageTokensCore({ req, items });
  return Response.json(
    {
      success: outcome.syncedCount > 0,
      message: outcome.message,
      data: {
        syncedCount: outcome.syncedCount,
        failedCount: outcome.failedCount,
        results: outcome.results,
      },
    },
    { status: outcome.syncedCount > 0 ? 200 : 400 },
  );
}

/**
 * Exchanges a short-lived User Access Token + Meta App ID/Secret for a Long-Lived
 * User Token, then queries `/me/accounts` to obtain Permanent (Never-Expiring)
 * Page Access Tokens for every connected page in one step. App Secret & User Token
 * are used strictly in memory and never logged or saved.
 */
export async function exchangeAndSyncPermanentFacebookTokens(
  req: NextRequest,
  user: SessionUser,
  body: unknown,
) {
  if (user.role !== UserRole.SUPER_ADMIN && user.role !== UserRole.MANAGER) {
    return Response.json(
      { success: false, message: 'Forbidden: Admin or Manager permission required' },
      { status: 403 },
    );
  }

  const parsed = ExchangePermanentFacebookTokensSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      {
        success: false,
        message: parsed.error.errors[0]?.message || 'App ID, App Secret, and User Access Token are required.',
      },
      { status: 400 },
    );
  }

  const { appId, appSecret, userAccessToken } = parsed.data;

  // 1. Exchange short-lived User Access Token for a 60-day Long-Lived User Token
  const exchangeBody = new URLSearchParams({
    grant_type: 'fb_exchange_token',
    client_id: appId,
    client_secret: appSecret,
    fb_exchange_token: userAccessToken,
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
        signal: AbortSignal.timeout(GRAPH_TIMEOUT_MS),
      },
    );
    const exchangeText = await exchangeRes.text();
    if (!exchangeRes.ok) {
      return Response.json(
        {
          success: false,
          message: `${formatGraphError(exchangeRes.status, exchangeText)} — Check that App ID, App Secret, and User Access Token belong to the same Meta App.`,
        },
        { status: 400 },
      );
    }
    const exchangeJson = JSON.parse(exchangeText) as { access_token?: string };
    longLivedUserToken = String(exchangeJson?.access_token || '').trim();
  } catch (err: any) {
    return Response.json(
      {
        success: false,
        message: err?.message || 'Unable to contact Meta Graph API for token exchange.',
      },
      { status: 502 },
    );
  }

  if (!longLivedUserToken) {
    return Response.json(
      { success: false, message: 'Meta Graph API did not return a long-lived user access token.' },
      { status: 400 },
    );
  }

  // 2. Fetch permanent Page Access Tokens for all managed pages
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
        signal: AbortSignal.timeout(GRAPH_TIMEOUT_MS),
      });
      const accText = await accRes.text();
      if (!accRes.ok) {
        return Response.json(
          {
            success: false,
            message: `${formatGraphError(accRes.status, accText)} — Ensure the token includes pages_show_list permission.`,
          },
          { status: 400 },
        );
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
    return Response.json(
      {
        success: false,
        message: err?.message || 'Unable to fetch Facebook Pages from Meta /me/accounts.',
      },
      { status: 502 },
    );
  }

  if (accountEntries.length === 0) {
    return Response.json(
      {
        success: false,
        message:
          'Meta returned 0 Facebook Pages for this User Token. Make sure pages_show_list and pages_manage_posts are selected in Graph API Explorer.',
      },
      { status: 400 },
    );
  }

  const [localPages, fetchedUpstream] = await Promise.all([
    readStore<StoredFacebookPublisherPage[]>('fb-pages.enc.json', []),
    fetchUpstreamFbPublisherPages(req),
  ]);
  const combinedById = new Map<string, { _id: string; fbPageId: string; name: string }>();
  for (const l of localPages) {
    combinedById.set(l._id, { _id: l._id, fbPageId: l.fbPageId, name: l.name });
  }
  for (const u of fetchedUpstream) {
    combinedById.set(u._id, { _id: u._id, fbPageId: u.fbPageId, name: u.name });
  }

  const { matchedItems, unmatchedAccounts } = extractPermanentPageTokensFromAccounts(
    accountEntries,
    Array.from(combinedById.values()),
  );

  if (matchedItems.length === 0) {
    const sampleReturned = accountEntries
      .slice(0, 4)
      .map((a) => `${a.name || 'Page'} (${a.id || '?'})`)
      .join(', ');
    return Response.json(
      {
        success: false,
        message: `Meta returned ${accountEntries.length} page(s) [${sampleReturned}], but none matched your connected Page IDs.`,
        data: { unmatchedAccounts },
      },
      { status: 400 },
    );
  }

  const outcome = await syncFacebookPageTokensCore({
    req,
    items: matchedItems,
    upstreamPages: fetchedUpstream,
  });

  const missingConnectedCount = Math.max(0, combinedById.size - matchedItems.length);
  const fullMessage =
    outcome.syncedCount > 0
      ? `Activated permanent Page Access Tokens for ${outcome.syncedCount} page(s)${missingConnectedCount > 0 ? ` (${missingConnectedCount} page(s) not under this Facebook account)` : ''}.`
      : outcome.message;

  return Response.json(
    {
      success: outcome.syncedCount > 0,
      message: fullMessage,
      data: {
        syncedCount: outcome.syncedCount,
        failedCount: outcome.failedCount,
        results: outcome.results,
        unmatchedAccounts,
      },
    },
    { status: outcome.syncedCount > 0 ? 200 : 400 },
  );
}

export { verifySessionUser };
