import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { NextRequest } from 'next/server';
import {
  CreateFacebookPublisherPageSchema,
  FACEBOOK_GRAPH_API_VERSION,
  FacebookVideoBroadcastSchema,
  FacebookVideoBroadcastUpdateSchema,
  MAX_FACEBOOK_VIDEO_UPLOAD_BYTES,
  UpdateFacebookPublisherPageSchema,
  UserRole,
  assertSafeExternalVideoUrl,
  buildFacebookVideoUrl,
  canUserEditFacebookVideoBroadcast,
  isAllowedFacebookVideoFile,
  maskFacebookTokenHint,
  matchFacebookPageRecord,
  normalizeFacebookPageId,
  normalizeFacebookPageUrl,
  normalizeFacebookPostTitle,
  parseBulkFacebookPagesText,
  type IFacebookPublisherPage,
  type IFacebookVideoBroadcast,
  type IFacebookVideoPublishResult,
} from '@newswork/shared';
import {
  extractAuthHeaders,
  getBackendOrigin,
  verifySessionUser,
  type SessionUser,
} from './wordpress-server';

const GRAPH_TIMEOUT_MS = 20000;
const GRAPH_VIDEO_TIMEOUT_MS = 300000;
const CONCURRENCY = 3;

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
  active: boolean;
  lastCheckedAt?: string | null;
  lastStatus: 'connected' | 'error' | 'untested';
  lastError?: string | null;
  followerCount?: number | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

let ephemeralKeyBytes: Buffer | null = null;
const memoryFallbackFiles = new Map<string, string>();

function getEncryptionKeyBytes(): Buffer {
  const configured = (
    process.env.FB_ENCRYPTION_KEY ||
    process.env.WP_ENCRYPTION_KEY ||
    process.env.JWT_SECRET ||
    ''
  ).trim();
  if (configured) {
    return crypto.createHash('sha256').update(configured).digest();
  }
  if (!ephemeralKeyBytes) {
    ephemeralKeyBytes = crypto.randomBytes(32);
  }
  return ephemeralKeyBytes;
}

function encryptToken(plaintext: string): string {
  const key = getEncryptionKeyBytes();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

function decryptToken(payload: string): string {
  const parts = payload.split(':');
  if (parts.length !== 4 || parts[0] !== 'v1') {
    throw new Error('Invalid encrypted token');
  }
  const key = getEncryptionKeyBytes();
  const iv = Buffer.from(parts[1], 'base64');
  const tag = Buffer.from(parts[2], 'base64');
  const ciphertext = Buffer.from(parts[3], 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}

async function resolveStoragePath(filename: string): Promise<string> {
  const candidates = [
    path.join(process.cwd(), '.data', filename),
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
    return JSON.parse(decryptToken(parsed.payload)) as T;
  } catch {
    return fallback;
  }
}

async function writeStore<T>(filename: string, value: T): Promise<void> {
  const filePath = await resolveStoragePath(filename);
  const envelope = JSON.stringify({
    v: 1,
    updatedAt: new Date().toISOString(),
    payload: encryptToken(JSON.stringify(value)),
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
    defaultStatus: page.defaultStatus || 'publish',
    linkedFacebookPageId: page.linkedFacebookPageId || null,
    linkedFacebookPageName: page.linkedFacebookPageId
      ? fbPageMap.get(page.linkedFacebookPageId) || null
      : null,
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

async function fetchVideoPermalink(videoId: string, accessToken: string): Promise<string | null> {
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

    const cleanToken = item.accessToken.trim();
    const doc: StoredFacebookPublisherPage = {
      _id: crypto.randomUUID(),
      name: item.name.trim(),
      fbPageId,
      pageUrl,
      category: item.category || 'National',
      encryptedAccessToken: encryptToken(cleanToken),
      tokenHint: maskFacebookTokenHint(cleanToken),
      defaultStatus: item.defaultStatus || 'publish',
      linkedFacebookPageId: item.linkedFacebookPageId || null,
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
    page.encryptedAccessToken = encryptToken(cleanToken);
    page.tokenHint = maskFacebookTokenHint(cleanToken);
  }
  if (updates.defaultStatus !== undefined) page.defaultStatus = updates.defaultStatus;
  if (updates.active !== undefined) page.active = updates.active;
  if (updates.linkedFacebookPageId !== undefined) {
    page.linkedFacebookPageId = updates.linkedFacebookPageId || null;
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
  const token = decryptToken(page.encryptedAccessToken);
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
    thumbnailUrl?: string;
    status: 'publish' | 'draft';
    pageConfigIds: string[];
    autoSubmit: boolean;
    idempotencyKey?: string;
  },
) {
  if (!options.videoFile && !options.videoUrl?.trim()) {
    return Response.json(
      { success: false, message: 'Provide either a video file or a public HTTPS video URL.' },
      { status: 400 },
    );
  }

  let safeVideoUrl = '';
  let videoBytes: ArrayBuffer | null = null;
  let videoFileName: string | null = null;
  let videoMime = 'video/mp4';

  if (options.videoFile) {
    if (!isAllowedFacebookVideoFile(options.videoFile.type, options.videoFile.name)) {
      return Response.json(
        { success: false, message: 'Unsupported video format. Upload MP4, MOV, WebM, AVI, or 3GP.' },
        { status: 400 },
      );
    }
    if (options.videoFile.size <= 0 || options.videoFile.size > MAX_FACEBOOK_VIDEO_UPLOAD_BYTES) {
      return Response.json(
        { success: false, message: 'Uploaded video must be 200 MB or smaller. Use Video URL for larger files.' },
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

  const parsedMeta = FacebookVideoBroadcastSchema.safeParse({
    title: options.title,
    description: options.description,
    category: options.category,
    videoUrl: safeVideoUrl || undefined,
    thumbnailUrl: options.thumbnailUrl || undefined,
    status: options.status,
    pageConfigIds: options.pageConfigIds,
    autoSubmit: options.autoSubmit,
    idempotencyKey: options.idempotencyKey,
  });
  if (!parsedMeta.success) {
    return Response.json(
      { success: false, message: parsedMeta.error.errors[0]?.message || 'Validation failed' },
      { status: 400 },
    );
  }

  const allPages = await readStore<StoredFacebookPublisherPage[]>('fb-pages.enc.json', []);
  const selectedSet = new Set(parsedMeta.data.pageConfigIds);
  const targetPages = allPages.filter((p) => selectedSet.has(p._id) && p.active);
  if (targetPages.length === 0) {
    return Response.json(
      { success: false, message: 'No active Facebook pages matched your selection.' },
      { status: 400 },
    );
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

  const runBroadcast = async (): Promise<IFacebookVideoBroadcast> => {
    const results = await runWithConcurrency<
      StoredFacebookPublisherPage,
      IFacebookVideoPublishResult
    >(targetPages, CONCURRENCY, async (page) => {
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
        autoSubmitAttempted: false,
        submitSuccess: false,
        submissionId: null,
        linkedFacebookPageId: page.linkedFacebookPageId || null,
        submitMessage: null,
      };

      try {
        const cleanId = normalizeFacebookPageId(page.fbPageId);
        const token = decryptToken(page.encryptedAccessToken);
        const endpoint = `https://graph-video.facebook.com/${FACEBOOK_GRAPH_API_VERSION}/${encodeURIComponent(cleanId)}/videos`;

        let res: Response;
        if (videoBytes) {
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
          form.append('source', new Blob([videoBytes], { type: videoMime }), videoFileName || 'video.mp4');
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
        const permalink = await fetchVideoPermalink(fbVideoId, token);
        const publishedUrl = buildFacebookVideoUrl(cleanId, fbVideoId, permalink);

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
    await writeStore(
      'fb-pages.enc.json',
      allPages.map((p) => updatedMap.get(p._id) || p),
    );

    const nowIso = new Date().toISOString();
    const broadcast: IFacebookVideoBroadcast = {
      _id: crypto.randomUUID(),
      title: parsedMeta.data.title.trim(),
      description: parsedMeta.data.description || '',
      category: parsedMeta.data.category,
      videoSourceType: videoBytes ? 'upload' : 'url',
      videoUrl: safeVideoUrl || null,
      videoFileName,
      thumbnailUrl: parsedMeta.data.thumbnailUrl?.trim() || null,
      status: parsedMeta.data.status,
      autoSubmit: parsedMeta.data.autoSubmit,
      authorId: user.id,
      authorName: user.name,
      creditWorkerId: user.id,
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
  const limitNum = Math.min(50, Math.max(1, parseInt(req.nextUrl.searchParams.get('limit') || '20', 10) || 20));
  const history = await readStore<IFacebookVideoBroadcast[]>('fb-history.enc.json', []);
  const scoped =
    user.role === UserRole.WORKER
      ? history.filter((item) => item.authorId === user.id || item.creditWorkerId === user.id)
      : history;
  return Response.json({ success: true, data: scoped.slice(0, limitNum) });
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
      const token = decryptToken(page.encryptedAccessToken);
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

export { verifySessionUser };
