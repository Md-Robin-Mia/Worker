import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { NextRequest } from 'next/server';
import {
  CreateWordPressSiteSchema,
  UpdateWordPressSiteSchema,
  UserRole,
  WordPressBroadcastSchema,
  assertSafeExternalImageUrl,
  buildWordPressBasicAuthHeader,
  formatPostContentToWordPressHtml,
  maskSecretHint,
  matchNewspaperByUrl,
  normalizeWordPressSiteUrl,
  parseBulkWordPressSitesText,
  resolveWordPressCategoryMatch,
  type IWordPressBroadcast,
  type IWordPressSite,
  type IWordPressSitePublishResult,
  type WordPressCategoryLike,
} from '@newswork/shared';

const DEFAULT_BACKEND_URL = 'https://worker-1-wkxs.onrender.com';
const REQUEST_TIMEOUT_MS = 15000;
const PUBLISH_CONCURRENCY = 5;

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
      signal: AbortSignal.timeout(25000),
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
  } catch {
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
      signal: AbortSignal.timeout(8000),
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

function formatWpError(status: number, bodyText: string): string {
  try {
    const parsed = JSON.parse(bodyText);
    if (parsed?.message) return `WP ${status}: ${String(parsed.message)}`;
  } catch {
    // Non-JSON error body
  }
  if (status === 401 || status === 403) {
    return `Authentication failed (HTTP ${status}). Verify username & Application Password.`;
  }
  if (status === 404) {
    return 'WordPress REST API (/wp-json/wp/v2) was not found on this site.';
  }
  return `WordPress returned HTTP ${status}`;
}

async function fetchWpJson<T>(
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
  if (!res.ok) throw new Error(formatWpError(res.status, text));
  return JSON.parse(text) as T;
}

async function uploadFeaturedMedia(
  safeBaseUrl: string,
  authHeader: string,
  imageUrl: string,
  title: string,
): Promise<number | null> {
  const safeUrl = assertSafeExternalImageUrl(imageUrl);
  const imgRes = await fetch(safeUrl, {
    headers: { Accept: 'image/*' },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!imgRes.ok) return null;
  const contentType = imgRes.headers.get('content-type') || 'image/jpeg';
  if (!contentType.startsWith('image/')) return null;

  const bytes = await imgRes.arrayBuffer();
  if (bytes.byteLength === 0 || bytes.byteLength > 10 * 1024 * 1024) return null;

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
    body: Buffer.from(bytes),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!uploadRes.ok) return null;
  const mediaJson = (await uploadRes.json().catch(() => null)) as { id?: number } | null;
  return typeof mediaJson?.id === 'number' ? mediaJson.id : null;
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

  for (const item of candidateSites) {
    let normalizedUrl: string;
    try {
      normalizedUrl = normalizeWordPressSiteUrl(item.siteUrl);
    } catch (err: any) {
      skipped.push({ siteUrl: item.siteUrl, reason: err?.message || 'Invalid URL' });
      continue;
    }

    if (existingSites.some((s) => s.siteUrl === normalizedUrl)) {
      skipped.push({ siteUrl: normalizedUrl, reason: 'WordPress site is already added' });
      continue;
    }

    const newSite: StoredWordPressSite = {
      _id: crypto.randomUUID(),
      name: item.name.trim(),
      siteUrl: normalizedUrl,
      username: item.username.trim(),
      encryptedAppPassword: encryptText(item.appPassword.trim()),
      passwordHint: maskSecretHint(item.appPassword),
      defaultStatus: item.defaultStatus || 'publish',
      linkedNewspaperId: item.linkedNewspaperId || null,
      active: item.active ?? true,
      lastCheckedAt: null,
      lastStatus: 'untested',
      lastError: null,
      createdBy: user.id,
      createdAt: now,
      updatedAt: now,
    };

    existingSites.unshift(newSite);
    created.push(serializeStoredSite(newSite, newspaperMap, true));
  }

  if (created.length === 0 && skipped.length > 0) {
    return Response.json(
      { success: false, message: skipped[0].reason, data: { created, skipped } },
      { status: 400 },
    );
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
  const authHeader = buildWordPressBasicAuthHeader(
    site.username,
    decryptText(site.encryptedAppPassword),
  );

  let connected = false;
  let wpUser: { id?: number; name?: string } | undefined;
  let categoryCount = 0;
  let errorMsg = '';

  try {
    wpUser = await fetchWpJson<{ id?: number; name?: string }>(
      `${safeBaseUrl}/wp-json/wp/v2/users/me?context=edit`,
      authHeader,
    );
    connected = true;
    try {
      const cats = await fetchWpJson<WordPressCategoryLike[]>(
        `${safeBaseUrl}/wp-json/wp/v2/categories?per_page=100`,
        authHeader,
      );
      if (Array.isArray(cats)) categoryCount = cats.length;
    } catch {
      // Categories informational only
    }
  } catch (err: any) {
    connected = false;
    errorMsg = err?.message || 'Connection test failed';
  }

  site.lastCheckedAt = new Date().toISOString();
  site.lastStatus = connected ? 'connected' : 'error';
  site.lastError = connected ? null : errorMsg;
  site.updatedAt = site.lastCheckedAt;
  sites[index] = site;
  await writeEncryptedJsonStore('wp-sites.enc.json', sites);

  return Response.json({
    success: connected,
    message: connected
      ? `Connected as ${wpUser?.name || site.username} (${categoryCount} categories found)`
      : errorMsg,
    data: {
      connected,
      wpUser,
      categoryCount,
      lastStatus: site.lastStatus,
      lastCheckedAt: site.lastCheckedAt,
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
  const targetSites = allSites.filter((s) => selectedIds.has(s._id) && s.active);

  if (targetSites.length === 0) {
    return Response.json(
      { success: false, message: 'No active WordPress sites matched your selection.' },
      { status: 400 },
    );
  }

  const authHeaders = extractAuthHeaders(req);
  const newspapers = await fetchBackendNewspapers(authHeaders);
  const htmlContent = formatPostContentToWordPressHtml(input.content);

  const results = await runWithConcurrency<StoredWordPressSite, IWordPressSitePublishResult>(
    targetSites,
    PUBLISH_CONCURRENCY,
    async (site) => {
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
        const safeBaseUrl = normalizeWordPressSiteUrl(site.siteUrl);
        const appPassword = decryptText(site.encryptedAppPassword);
        const authHeader = buildWordPressBasicAuthHeader(site.username, appPassword);

        let categoryId: number | null = null;
        try {
          const cats = await fetchWpJson<WordPressCategoryLike[]>(
            `${safeBaseUrl}/wp-json/wp/v2/categories?per_page=100`,
            authHeader,
          );
          categoryId = resolveWordPressCategoryMatch(input.category, cats);
        } catch {
          // Optional
        }

        let featuredMediaId: number | null = null;
        if (input.featuredImageUrl?.trim()) {
          try {
            featuredMediaId = await uploadFeaturedMedia(
              safeBaseUrl,
              authHeader,
              input.featuredImageUrl.trim(),
              input.title,
            );
          } catch {
            // Optional
          }
        }

        let tagIds: number[] = [];
        if (Array.isArray(input.tags) && input.tags.length > 0) {
          tagIds = await resolveTagIds(safeBaseUrl, authHeader, input.tags);
        }

        const wpBody: Record<string, unknown> = {
          title: input.title.trim(),
          content: htmlContent,
          status: input.status || site.defaultStatus || 'publish',
        };
        if (categoryId) wpBody.categories = [categoryId];
        if (featuredMediaId) wpBody.featured_media = featuredMediaId;
        if (tagIds.length > 0) wpBody.tags = tagIds;

        const createdPost = await fetchWpJson<{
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
          throw new Error('WordPress did not return a published post URL');
        }

        itemResult.publishSuccess = true;
        itemResult.wpPostId = createdPost.id ?? null;
        itemResult.publishedUrl = publishedUrl;
        itemResult.wpStatus = createdPost.status || (wpBody.status as string);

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
    },
  );

  // Persist updated site health timestamps/statuses
  const updatedMap = new Map(targetSites.map((s) => [s._id, s]));
  const savedSites = allSites.map((s) => updatedMap.get(s._id) || s);
  await writeEncryptedJsonStore('wp-sites.enc.json', savedSites);

  const publishedCount = results.filter((r) => r.publishSuccess).length;
  const submittedCount = results.filter((r) => r.submitSuccess).length;
  const failedCount = results.filter((r) => !r.publishSuccess).length;

  const broadcast: IWordPressBroadcast = {
    _id: crypto.randomUUID(),
    title: input.title.trim(),
    category: input.category,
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
    createdAt: new Date().toISOString(),
  };

  const history = await readEncryptedJsonStore<IWordPressBroadcast[]>('wp-history.enc.json', []);
  history.unshift(broadcast);
  await writeEncryptedJsonStore('wp-history.enc.json', history.slice(0, 100));

  return Response.json(
    {
      success: publishedCount > 0,
      message:
        publishedCount > 0
          ? `Published to ${publishedCount}/${results.length} WordPress sites${input.autoSubmit ? ` and auto-submitted ${submittedCount} links` : ''}.`
          : 'Failed to publish to selected WordPress sites. Check individual errors below.',
      data: broadcast,
    },
    { status: 201 },
  );
}

export async function fallbackGetHistory(req: NextRequest, user: SessionUser) {
  const limitNum = Math.min(50, Math.max(1, parseInt(req.nextUrl.searchParams.get('limit') || '20', 10) || 20));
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
