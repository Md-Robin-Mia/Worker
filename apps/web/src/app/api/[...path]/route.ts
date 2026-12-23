import type { NextRequest } from 'next/server';
import {
  detectNewsCategory,
  formatDateInBangladesh,
  getDefaultTargetForWorkerName,
  isLegacyDefaultTargetForWorker,
  calculateTargetCompletion,
  aggregateTargetCompletion,
  validateAvatarValue,
  UpdateUserOffDaysSchema,
  diffOffDays,
  isWorkerOffDay,
  normalizeOffDays,
} from '@newswork/shared';
import { applyProfileOverridesToPayload } from '@/lib/profile-override-utils';
import {
  deleteProfileOverride,
  getProfileOverrides,
  setProfileOverride,
} from '@/lib/server-avatar-store';
import { applyOffDayOverridesToPayload } from '@/lib/offday-override-utils';
import {
  deleteWorkerOffDayOverride,
  getOffDayOverrides,
  getWorkerOffDayOverride,
  setWorkerOffDayOverride,
} from '@/lib/server-offday-store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const DEFAULT_BACKEND_URL = 'https://worker-1-wkxs.onrender.com';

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

// Tracks `${YYYY-MM-DD}:${workerId}` already persisted or explicitly set for today (Asia/Dhaka)
const persistedDefaultTargets = new Set<string>();
const healedSuperAdminIds = new Set<string>();
const inFlightTargetSaves = new Map<string, Promise<boolean>>();
let lastPrivilegedAuth: { authorization?: string; cookie?: string } | null = null;
let midnightTimer: ReturnType<typeof setTimeout> | null = null;

function getBackendOrigin(): string {
  const configured = process.env.BACKEND_API_URL?.trim() || DEFAULT_BACKEND_URL;
  return configured.replace(/\/+$/, '').replace(/\/api$/, '');
}

function extractAuthHeaders(headers: Headers): Record<string, string> {
  const result: Record<string, string> = {};
  const auth = headers.get('authorization');
  const cookie = headers.get('cookie');
  if (auth) result.authorization = auth;
  if (cookie) result.cookie = cookie;
  return result;
}

function getMsUntilNextDhakaMidnight(): number {
  const now = new Date();
  const todayDhaka = formatDateInBangladesh(now);
  const [year, month, day] = todayDhaka.split('-').map(Number);
  // Next day 00:00:05 Asia/Dhaka (UTC+6) = day at 18:00:05 UTC
  const nextMidnightUtc = Date.UTC(year, month - 1, day, 18, 0, 5, 0);
  const delta = nextMidnightUtc - now.getTime();
  return delta > 0 ? delta : delta + 24 * 60 * 60 * 1000;
}

function scheduleMidnightDefaultTargets(backendOrigin: string): void {
  if (midnightTimer) return;
  const scheduleNext = () => {
    const delay = getMsUntilNextDhakaMidnight();
    midnightTimer = setTimeout(async () => {
      try {
        if (lastPrivilegedAuth) {
          const authHeaders: Record<string, string> = {};
          if (lastPrivilegedAuth.authorization) {
            authHeaders.authorization = lastPrivilegedAuth.authorization;
          }
          if (lastPrivilegedAuth.cookie) {
            authHeaders.cookie = lastPrivilegedAuth.cookie;
          }
          if (Object.keys(authHeaders).length > 0) {
            const res = await fetch(`${backendOrigin}/api/dashboard/admin`, {
              headers: authHeaders,
            });
            if (res.ok) {
              const payload = await res.json().catch(() => null);
              if (payload?.success && Array.isArray(payload?.data?.dailyWorkersProgress)) {
                await persistMissingDefaultTargets(
                  backendOrigin,
                  authHeaders,
                  formatDateInBangladesh(),
                  payload.data.dailyWorkersProgress.map((w: any) => ({
                    workerId: w.workerId,
                    name: w.name,
                    newsTarget: Number(w.todayNewsTarget) || 0,
                    videoTarget: Number(w.todayVideoTarget) || 0,
                  })),
                );
              }
            }
          }
        }
      } catch {
        // Ignore background midnight check failures
      } finally {
        scheduleNext();
      }
    }, delay);
    midnightTimer.unref?.();
  };
  scheduleNext();
}

async function persistTargetOnce(
  backendOrigin: string,
  authHeaders: Record<string, string>,
  date: string,
  workerId: string,
  newsTarget: number,
  videoTarget: number,
): Promise<boolean> {
  const key = `${date}:${workerId}`;
  if (persistedDefaultTargets.has(key)) return false;

  const existing = inFlightTargetSaves.get(key);
  if (existing) return existing;

  const promise = (async () => {
    try {
      const res = await fetch(`${backendOrigin}/api/targets`, {
        method: 'POST',
        headers: {
          ...authHeaders,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          workerId,
          date,
          newsTarget,
          videoTarget,
        }),
      });
      if (res.ok) {
        persistedDefaultTargets.add(key);
        lastPrivilegedAuth = {
          authorization: authHeaders.authorization,
          cookie: authHeaders.cookie,
        };
        return true;
      }
      return false;
    } catch {
      return false;
    } finally {
      inFlightTargetSaves.delete(key);
    }
  })();

  inFlightTargetSaves.set(key, promise);
  return promise;
}

async function persistMissingDefaultTargets(
  backendOrigin: string,
  authHeaders: Record<string, string>,
  date: string,
  workers: Array<{
    workerId?: string;
    name?: string;
    newsTarget: number;
    videoTarget: number;
    isOffDay?: boolean;
  }>,
): Promise<boolean> {
  if (Object.keys(authHeaders).length === 0) return false;

  const missing = workers
    .map((w) => {
      if (w.isOffDay) return null;
      const preset = getDefaultTargetForWorkerName(w.name);
      if (!w.workerId || !preset) return null;
      const isUnset = w.newsTarget === 0 && w.videoTarget === 0;
      const isLegacy = isLegacyDefaultTargetForWorker(w.name, w.newsTarget, w.videoTarget);
      if (!isUnset && !isLegacy) return null;
      if (persistedDefaultTargets.has(`${date}:${w.workerId}`)) return null;
      return {
        workerId: w.workerId,
        newsTarget: preset.newsTarget,
        videoTarget: preset.videoTarget,
      };
    })
    .filter((item): item is { workerId: string; newsTarget: number; videoTarget: number } => item !== null);

  if (missing.length === 0) return false;

  const results = await Promise.all(
    missing.map((item) =>
      persistTargetOnce(
        backendOrigin,
        authHeaders,
        date,
        item.workerId,
        item.newsTarget,
        item.videoTarget,
      ),
    ),
  );

  return results.some(Boolean);
}

function patchDashboardPayloadInPlace(
  payload: any,
  workerUser?: { id?: string; name?: string } | null,
): boolean {
  if (!payload?.success || !payload?.data) return false;
  const data = payload.data;
  const todayDhaka = formatDateInBangladesh();
  let targetDeltaTotal = 0;
  let normalizedCompletion = false;

  if (Array.isArray(data.dailyWorkersProgress)) {
    data.dailyWorkersProgress.forEach((w: any) => {
      const currentNewsTarget = Number(w.todayNewsTarget) || 0;
      const currentVideoTarget = Number(w.todayVideoTarget) || 0;
      const isUnset = currentNewsTarget === 0 && currentVideoTarget === 0;
      const isLegacy = isLegacyDefaultTargetForWorker(w.name, currentNewsTarget, currentVideoTarget);
      const preset = getDefaultTargetForWorkerName(w.name);

      if (
        !w.isOffDay &&
        (isUnset || isLegacy) &&
        preset &&
        !(w.workerId && persistedDefaultTargets.has(`${todayDhaka}:${w.workerId}`))
      ) {
        const previousTotal = currentNewsTarget + currentVideoTarget;
        w.todayNewsTarget = preset.newsTarget;
        w.todayVideoTarget = preset.videoTarget;
        targetDeltaTotal += preset.newsTarget + preset.videoTarget - previousTotal;
      }

      const completion = calculateTargetCompletion({
        newsCount: Number(w.todayNewsCount) || 0,
        newsTarget: Number(w.todayNewsTarget) || 0,
        videoCount: Number(w.todayVideoCount) || 0,
        videoTarget: Number(w.todayVideoTarget) || 0,
      });
      if (
        w.targetCompletionPercentage !== completion.completionPercentage ||
        w.status !== completion.status ||
        w.targetMet !== completion.targetMet
      ) {
        w.targetCompletionPercentage = completion.completionPercentage;
        w.status = completion.status;
        w.targetMet = completion.targetMet;
        normalizedCompletion = true;
      }
    });

    const agg = aggregateTargetCompletion(
      data.dailyWorkersProgress.map((w: any) => ({
        newsCount: Number(w.todayNewsCount) || 0,
        newsTarget: Number(w.todayNewsTarget) || 0,
        videoCount: Number(w.todayVideoCount) || 0,
        videoTarget: Number(w.todayVideoTarget) || 0,
      })),
    );
    if (data.targetCompletionRate !== agg.completionPercentage) {
      data.targetCompletionRate = agg.completionPercentage;
      normalizedCompletion = true;
    }
  } else if (workerUser) {
    const currentNewsTarget = Number(data.todayNewsTarget) || 0;
    const currentVideoTarget = Number(data.todayVideoTarget) || 0;
    const isUnset = currentNewsTarget === 0 && currentVideoTarget === 0;
    const isLegacy = isLegacyDefaultTargetForWorker(workerUser.name, currentNewsTarget, currentVideoTarget);
    const preset = getDefaultTargetForWorkerName(workerUser.name);
    const newsCount = Number(data.todayNewsCount) || 0;
    const videoCount = Number(data.todayVideoCount) || 0;

    if (
      !data.isOffDay &&
      (isUnset || isLegacy) &&
      preset &&
      !(workerUser.id && persistedDefaultTargets.has(`${todayDhaka}:${workerUser.id}`))
    ) {
      const previousTotal = currentNewsTarget + currentVideoTarget;
      data.todayNewsTarget = preset.newsTarget;
      data.todayVideoTarget = preset.videoTarget;
      targetDeltaTotal += preset.newsTarget + preset.videoTarget - previousTotal;
    }

    const completion = calculateTargetCompletion({
      newsCount,
      newsTarget: Number(data.todayNewsTarget) || 0,
      videoCount,
      videoTarget: Number(data.todayVideoTarget) || 0,
    });
    if (
      data.remainingNews !== completion.remainingNews ||
      data.remainingVideos !== completion.remainingVideos ||
      data.newsCompletionPercentage !== completion.newsCompletionPercentage ||
      data.videoCompletionPercentage !== completion.videoCompletionPercentage ||
      data.targetCompletionRate !== completion.completionPercentage
    ) {
      data.remainingNews = completion.remainingNews;
      data.remainingVideos = completion.remainingVideos;
      data.newsCompletionPercentage = completion.newsCompletionPercentage;
      data.videoCompletionPercentage = completion.videoCompletionPercentage;
      data.targetCompletionRate = completion.completionPercentage;
      normalizedCompletion = true;
    }
  }

  if (targetDeltaTotal !== 0 && data.overviewAnalytics) {
    (['daily', 'weekly', 'monthly', 'yearly'] as const).forEach((key) => {
      const arr = data.overviewAnalytics?.[key];
      if (Array.isArray(arr) && arr.length > 0) {
        const last = arr[arr.length - 1];
        last.target = Math.max(0, (Number(last.target) || 0) + targetDeltaTotal);
      }
    });
  }

  return targetDeltaTotal !== 0 || normalizedCompletion;
}

function patchDailyReportPayloadInPlace(payload: any): boolean {
  if (!payload?.success || !Array.isArray(payload?.data?.workers)) return false;
  const todayDhaka = formatDateInBangladesh();
  if (payload.data.date && payload.data.date !== todayDhaka) return false;

  let changed = false;
  payload.data.workers.forEach((w: any) => {
    if (w.isOffDay) return;
    const currentNewsTarget = Number(w.newsTarget) || 0;
    const currentVideoTarget = Number(w.videoTarget) || 0;
    const isUnset = currentNewsTarget === 0 && currentVideoTarget === 0;
    const isLegacy = isLegacyDefaultTargetForWorker(w.name, currentNewsTarget, currentVideoTarget);
    if (!isUnset && !isLegacy) return;
    if (w.workerId && persistedDefaultTargets.has(`${todayDhaka}:${w.workerId}`)) return;

    const preset = getDefaultTargetForWorkerName(w.name);
    if (!preset) return;

    w.newsTarget = preset.newsTarget;
    w.videoTarget = preset.videoTarget;
    w.hasTargets = true;
    w.targetMet =
      (Number(w.newsCount) || 0) >= preset.newsTarget &&
      (Number(w.videoCount) || 0) >= preset.videoTarget;
    changed = true;
  });

  return changed;
}

function readMetaAttribute(tag: string, attrName: string): string {
  const regex = new RegExp(`\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
  const match = tag.match(regex);
  return (match?.[1] ?? match?.[2] ?? match?.[3] ?? '').trim();
}

function extractHtmlSignals(html: string): {
  title: string;
  section: string;
  description: string;
  siteName: string;
  canonicalUrl: string;
} {
  let ogTitle = '';
  let twitterTitle = '';
  let section = '';
  let description = '';
  let siteName = '';
  let ogUrl = '';
  let canonicalUrl = '';

  for (const match of html.matchAll(/<meta\b[^>]*>/gi)) {
    const tag = match[0];
    const key = (
      readMetaAttribute(tag, 'property') ||
      readMetaAttribute(tag, 'name') ||
      readMetaAttribute(tag, 'itemprop')
    ).toLowerCase();
    const content = readMetaAttribute(tag, 'content');
    if (!content) continue;

    if (!ogTitle && key === 'og:title') ogTitle = content;
    else if (!twitterTitle && key === 'twitter:title') twitterTitle = content;
    else if (!siteName && (key === 'og:site_name' || key === 'application-name')) {
      siteName = content;
    } else if (!ogUrl && key === 'og:url') {
      ogUrl = content;
    } else if (
      !section &&
      (key === 'article:section' ||
        key === 'section' ||
        key === 'category' ||
        key === 'og:section' ||
        key === 'parsely-section')
    ) {
      section = content;
    } else if (
      !description &&
      (key === 'og:description' || key === 'twitter:description' || key === 'description')
    ) {
      description = content;
    }
  }

  for (const match of html.matchAll(/<link\b[^>]*>/gi)) {
    const tag = match[0];
    const rel = readMetaAttribute(tag, 'rel').toLowerCase();
    if (rel === 'canonical') {
      const href = readMetaAttribute(tag, 'href');
      if (href) {
        canonicalUrl = href;
        break;
      }
    }
  }

  if (!section) {
    for (const match of html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
      const jsonMatch = match[1].match(/"articleSection"\s*:\s*"([^"]+)"/i);
      if (jsonMatch?.[1]) {
        section = jsonMatch[1].trim();
        break;
      }
    }
  }

  let fallbackTitle = ogTitle || twitterTitle;
  if (!fallbackTitle) {
    const h1 = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i);
    const titleTag = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
    fallbackTitle = (h1?.[1] || titleTag?.[1] || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  }

  return {
    title: fallbackTitle,
    section,
    description,
    siteName,
    canonicalUrl: canonicalUrl || ogUrl,
  };
}

async function fetchPageSignals(rawUrl: string): Promise<{
  finalUrl: string;
  title: string;
  section: string;
  description: string;
  siteName: string;
  canonicalUrl: string;
} | null> {
  try {
    const parsed = new URL(rawUrl);
    if (!['http:', 'https:'].includes(parsed.protocol)) return null;

    const res = await fetch(parsed.href, {
      headers: {
        'user-agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'accept-language': 'en-US,en;q=0.9,bn;q=0.8',
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(4500),
    });

    if (!res.ok) {
      return {
        finalUrl: res.url || parsed.href,
        title: '',
        section: '',
        description: '',
        siteName: '',
        canonicalUrl: '',
      };
    }
    const ct = res.headers.get('content-type') || '';
    if (ct && !/text\/html|application\/xhtml\+xml/i.test(ct)) {
      return {
        finalUrl: res.url || parsed.href,
        title: '',
        section: '',
        description: '',
        siteName: '',
        canonicalUrl: '',
      };
    }

    const html = await res.text();
    const extracted = extractHtmlSignals(html);
    return {
      finalUrl: res.url || parsed.href,
      ...extracted,
    };
  } catch {
    return null;
  }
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

async function handleProxy(req: NextRequest) {
  const backendOrigin = getBackendOrigin();
  scheduleMidnightDefaultTargets(backendOrigin);

  const pathname = req.nextUrl.pathname;
  const targetUrl = `${backendOrigin}${pathname}${req.nextUrl.search}`;

  const headers = new Headers();
  req.headers.forEach((value, key) => {
    if (!HOP_BY_HOP_HEADERS.has(key.toLowerCase())) {
      headers.set(key, value);
    }
  });

  const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
  const body = hasBody ? await req.arrayBuffer() : undefined;

  // Track explicit manual target assignment & block nonzero targets on saved offday overrides
  if (req.method === 'POST' && pathname === '/api/targets' && body) {
    try {
      const parsed = JSON.parse(Buffer.from(body).toString('utf8'));
      if (parsed?.workerId) {
        const targetDate = parsed.date || formatDateInBangladesh();
        const overrideOffDays = await getWorkerOffDayOverride(String(parsed.workerId));
        if (
          isWorkerOffDay(overrideOffDays, targetDate) &&
          (Number(parsed.newsTarget) > 0 || Number(parsed.videoTarget) > 0)
        ) {
          return Response.json(
            {
              success: false,
              message: `Cannot assign a daily target on ${targetDate} because it is marked as an offday.`,
            },
            { status: 400 },
          );
        }
        persistedDefaultTargets.add(`${targetDate}:${parsed.workerId}`);
        const auth = extractAuthHeaders(headers);
        if (Object.keys(auth).length > 0) {
          lastPrivilegedAuth = auth;
        }
      }
    } catch {
      // Ignore malformed JSON body here; backend validates it
    }
  }

  // Handle PUT /api/users/:id/offdays with fallback persistence when remote Render API returns 404/405
  const offdaysRouteMatch =
    req.method === 'PUT' ? pathname.match(/^\/api\/users\/([^/]+)\/offdays$/) : null;
  if (offdaysRouteMatch) {
    const workerId = decodeURIComponent(offdaysRouteMatch[1]);
    if (!/^[a-fA-F0-9]{24}$/.test(workerId)) {
      return Response.json({ success: false, message: 'Invalid worker ID' }, { status: 400 });
    }

    let parsedBody: unknown = null;
    try {
      parsedBody = body ? JSON.parse(Buffer.from(body).toString('utf8')) : {};
    } catch {
      return Response.json(
        { success: false, message: 'Invalid JSON request body.' },
        { status: 400 },
      );
    }

    const validation = UpdateUserOffDaysSchema.safeParse(parsedBody);
    if (!validation.success) {
      return Response.json(
        {
          success: false,
          message: validation.error.issues[0]?.message || 'Invalid offdays payload.',
        },
        { status: 400 },
      );
    }

    const normalizedOffDays = normalizeOffDays(validation.data.offDays);
    const authHeaders = extractAuthHeaders(headers);
    if (Object.keys(authHeaders).length === 0) {
      return Response.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }

    // Try upstream /api/users/:id/offdays first (works directly once Render API is redeployed)
    try {
      const upstreamOffdaysRes = await fetch(targetUrl, {
        method: 'PUT',
        headers,
        body: JSON.stringify({ offDays: normalizedOffDays }),
        redirect: 'manual',
      });

      if (upstreamOffdaysRes.ok) {
        await deleteWorkerOffDayOverride(workerId);
        const cloned = upstreamOffdaysRes.clone();
        const resJson = await cloned.json().catch(() => null);
        if (resJson?.success && resJson?.data) {
          const added: string[] = Array.isArray(resJson.data.added) ? resJson.data.added : [];
          const removed: string[] = Array.isArray(resJson.data.removed) ? resJson.data.removed : [];
          added.forEach((d) => persistedDefaultTargets.add(`${d}:${workerId}`));
          removed.forEach((d) => persistedDefaultTargets.delete(`${d}:${workerId}`));
        }
        return new Response(upstreamOffdaysRes.body, {
          status: upstreamOffdaysRes.status,
          statusText: upstreamOffdaysRes.statusText,
          headers: buildFilteredResponseHeaders(upstreamOffdaysRes),
        });
      }

      if (upstreamOffdaysRes.status !== 404 && upstreamOffdaysRes.status !== 405) {
        return new Response(upstreamOffdaysRes.body, {
          status: upstreamOffdaysRes.status,
          statusText: upstreamOffdaysRes.statusText,
          headers: buildFilteredResponseHeaders(upstreamOffdaysRes),
        });
      }
    } catch {
      // Fall through to remote-compatible persistence fallback
    }

    // Verify caller identity & role (SUPER_ADMIN or MANAGER only) against upstream backend
    let meUser: any = null;
    try {
      const meRes = await fetch(`${backendOrigin}/api/auth/me`, { headers: authHeaders });
      if (!meRes.ok) {
        return Response.json(
          { success: false, message: 'Unauthorized' },
          { status: meRes.status === 401 ? 401 : 403 },
        );
      }
      const meJson = await meRes.json().catch(() => null);
      if (meJson?.success && meJson?.data) {
        meUser = meJson.data;
      }
    } catch {
      return Response.json(
        { success: false, message: 'Could not verify account session.' },
        { status: 502 },
      );
    }

    if (!meUser || (meUser.role !== 'SUPER_ADMIN' && meUser.role !== 'MANAGER')) {
      return Response.json(
        { success: false, message: 'Only Admin or Manager can update worker offdays.' },
        { status: 403 },
      );
    }

    // Verify target user exists, is a WORKER, and respects manager department scoping
    let targetWorker: any = null;
    try {
      const workerRes = await fetch(
        `${backendOrigin}/api/users/${encodeURIComponent(workerId)}/profile`,
        { headers: authHeaders },
      );
      if (!workerRes.ok) {
        return Response.json(
          { success: false, message: workerRes.status === 404 ? 'Worker not found' : 'Could not verify worker.' },
          { status: workerRes.status === 404 ? 404 : 502 },
        );
      }
      const workerJson = await workerRes.json().catch(() => null);
      targetWorker = workerJson?.data?.worker || null;
    } catch {
      return Response.json(
        { success: false, message: 'Could not verify worker.' },
        { status: 502 },
      );
    }

    if (!targetWorker || targetWorker.role !== 'WORKER') {
      return Response.json(
        { success: false, message: 'Offdays can only be configured for workers' },
        { status: 400 },
      );
    }

    if (meUser.role === 'MANAGER') {
      const managerDeptId = meUser.department?.id || meUser.department?._id || meUser.departmentId;
      const workerDeptId =
        targetWorker.department?.id || targetWorker.department?._id || targetWorker.departmentId;
      if (managerDeptId && workerDeptId && String(managerDeptId) !== String(workerDeptId)) {
        return Response.json(
          {
            success: false,
            message: 'You can only manage offdays for workers in your department',
          },
          { status: 403 },
        );
      }
    }

    const previousOffDays = (await getWorkerOffDayOverride(workerId)) ?? [];
    const { added, removed } = diffOffDays(previousOffDays, normalizedOffDays);
    const savedOffDays = await setWorkerOffDayOverride(workerId, normalizedOffDays);

    // Sync 0/0 daily targets directly into MongoDB on upstream Render API for added offdays
    if (added.length > 0) {
      await Promise.all(
        added.map(async (dateStr) => {
          persistedDefaultTargets.add(`${dateStr}:${workerId}`);
          await fetch(`${backendOrigin}/api/targets`, {
            method: 'POST',
            headers: {
              ...authHeaders,
              'content-type': 'application/json',
            },
            body: JSON.stringify({
              workerId,
              date: dateStr,
              newsTarget: 0,
              videoTarget: 0,
            }),
          }).catch(() => {});
        }),
      );
    }

    // Clear cache for removed offdays and restore today's preset target if applicable
    if (removed.length > 0) {
      const todayDhaka = formatDateInBangladesh();
      const preset = getDefaultTargetForWorkerName(targetWorker.name);
      await Promise.all(
        removed.map(async (dateStr) => {
          persistedDefaultTargets.delete(`${dateStr}:${workerId}`);
          if (dateStr === todayDhaka && preset) {
            await fetch(`${backendOrigin}/api/targets`, {
              method: 'POST',
              headers: {
                ...authHeaders,
                'content-type': 'application/json',
              },
              body: JSON.stringify({
                workerId,
                date: dateStr,
                newsTarget: preset.newsTarget,
                videoTarget: preset.videoTarget,
              }),
            }).catch(() => {});
            persistedDefaultTargets.add(`${dateStr}:${workerId}`);
          }
        }),
      );
    }

    return Response.json({
      success: true,
      message: `Offdays updated for ${targetWorker.name}`,
      data: {
        id: workerId,
        offDays: savedOffDays,
        added,
        removed,
      },
    });
  }

  const isAuthProfileUpdate =
    (req.method === 'PUT' || req.method === 'PATCH') &&
    pathname === '/api/auth/profile';

  if (isAuthProfileUpdate) {
    let parsedBody: { name?: unknown; avatarUrl?: unknown } = {};
    try {
      parsedBody = body ? JSON.parse(Buffer.from(body).toString('utf8')) : {};
    } catch {
      return Response.json(
        { success: false, message: 'Invalid JSON request body.' },
        { status: 400 },
      );
    }

    const authHeaders = extractAuthHeaders(headers);
    if (Object.keys(authHeaders).length === 0) {
      return Response.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }

    // Verify authenticated identity from upstream backend before updating anything
    let meUser: any = null;
    try {
      const meRes = await fetch(`${backendOrigin}/api/auth/me`, {
        headers: authHeaders,
      });
      if (!meRes.ok) {
        return Response.json(
          { success: false, message: 'Unauthorized' },
          { status: meRes.status === 401 ? 401 : 403 },
        );
      }
      const meJson = await meRes.json().catch(() => null);
      if (meJson?.success && meJson?.data && (meJson.data.id || meJson.data._id)) {
        meUser = meJson.data;
      }
    } catch {
      return Response.json(
        { success: false, message: 'Could not verify account session.' },
        { status: 502 },
      );
    }

    if (!meUser) {
      return Response.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }

    const meId = String(meUser.id || meUser._id);
    const updatePayload: { name?: string; avatarUrl?: string } = {};

    if (parsedBody.name !== undefined) {
      const trimmedName = typeof parsedBody.name === 'string' ? parsedBody.name.trim() : '';
      if (trimmedName.length < 2 || trimmedName.length > 80) {
        return Response.json(
          { success: false, message: 'Name must be between 2 and 80 characters.' },
          { status: 400 },
        );
      }
      updatePayload.name = trimmedName;
    }

    if (parsedBody.avatarUrl !== undefined) {
      const validation = validateAvatarValue(parsedBody.avatarUrl);
      if (!validation.valid) {
        return Response.json(
          { success: false, message: validation.error || 'Invalid profile picture.' },
          { status: 400 },
        );
      }
      updatePayload.avatarUrl = validation.value;
    }

    // Try upstream /api/auth/profile first (works on updated/local apps/api)
    try {
      const upstreamProfileRes = await fetch(targetUrl, {
        method: req.method,
        headers,
        body: JSON.stringify(updatePayload),
        redirect: 'manual',
      });

      if (upstreamProfileRes.ok) {
        await deleteProfileOverride(meId);
        return new Response(upstreamProfileRes.body, {
          status: upstreamProfileRes.status,
          statusText: upstreamProfileRes.statusText,
          headers: buildFilteredResponseHeaders(upstreamProfileRes),
        });
      }

      if (upstreamProfileRes.status !== 404 && upstreamProfileRes.status !== 405) {
        return new Response(upstreamProfileRes.body, {
          status: upstreamProfileRes.status,
          statusText: upstreamProfileRes.statusText,
          headers: buildFilteredResponseHeaders(upstreamProfileRes),
        });
      }
    } catch {
      // Fall through to remote-compatible persistence fallback
    }

    // Remote Render backend does not yet expose /api/auth/profile:
    // If Admin/Manager updates their own name or non-empty URL, sync with /api/users/:id too
    const nextAvatar =
      updatePayload.avatarUrl !== undefined ? updatePayload.avatarUrl : meUser.avatarUrl || '';
    const nextName = updatePayload.name ?? meUser.name;
    let persistedUpstream = false;

    if (
      (meUser.role === 'SUPER_ADMIN' || meUser.role === 'MANAGER') &&
      updatePayload.avatarUrl !== ''
    ) {
      try {
        const adminSelfRes = await fetch(`${backendOrigin}/api/users/${encodeURIComponent(meId)}`, {
          method: 'PUT',
          headers: {
            ...authHeaders,
            'content-type': 'application/json',
          },
          body: JSON.stringify(updatePayload),
        });
        if (adminSelfRes.ok) {
          const adminJson = await adminSelfRes.json().catch(() => null);
          if (
            adminJson?.success &&
            adminJson?.data &&
            (updatePayload.avatarUrl === undefined ||
              adminJson.data.avatarUrl === updatePayload.avatarUrl)
          ) {
            persistedUpstream = true;
          }
        }
      } catch {
        // Fallback to local override store below
      }
    }

    if (persistedUpstream) {
      await deleteProfileOverride(meId);
    } else {
      await setProfileOverride(meId, {
        avatarUrl: nextAvatar,
        name: updatePayload.name,
        updatedAt: new Date().toISOString(),
      });
    }

    return Response.json({
      success: true,
      message: 'Profile updated successfully',
      data: {
        ...meUser,
        id: meId,
        name: nextName,
        avatarUrl: nextAvatar,
      },
    });
  }

  let requestedUserAvatarUpdate: { userId: string; avatarUrl: string; name?: string } | null = null;
  if (req.method === 'PUT' && /^\/api\/users\/[^/]+$/.test(pathname) && body) {
    try {
      const parsed = JSON.parse(Buffer.from(body).toString('utf8'));
      const userIdMatch = pathname.match(/^\/api\/users\/([^/]+)$/);
      const targetUserId = userIdMatch ? decodeURIComponent(userIdMatch[1]) : '';
      if (targetUserId && parsed && parsed.active === false) {
        if (parsed.role === 'SUPER_ADMIN') {
          return Response.json(
            { success: false, message: 'Super Admin account cannot be deactivated' },
            { status: 400 },
          );
        }
        const authHeaders = extractAuthHeaders(headers);
        if (Object.keys(authHeaders).length > 0 && /^[a-fA-F0-9]{24}$/.test(targetUserId)) {
          const checkRes = await fetch(
            `${backendOrigin}/api/users/${encodeURIComponent(targetUserId)}/profile`,
            { headers: authHeaders },
          ).catch(() => null);
          if (checkRes?.ok) {
            const checkJson = await checkRes.json().catch(() => null);
            if (checkJson?.data?.worker?.role === 'SUPER_ADMIN') {
              return Response.json(
                { success: false, message: 'Super Admin account cannot be deactivated' },
                { status: 400 },
              );
            }
          }
        }
      }
      if (userIdMatch && parsed && parsed.avatarUrl !== undefined) {
        const validation = validateAvatarValue(parsed.avatarUrl);
        if (!validation.valid) {
          return Response.json(
            { success: false, message: validation.error || 'Invalid profile picture.' },
            { status: 400 },
          );
        }
        requestedUserAvatarUpdate = {
          userId: targetUserId,
          avatarUrl: validation.value,
          name: typeof parsed.name === 'string' ? parsed.name.trim() : undefined,
        };
      }
    } catch {
      // Ignore malformed JSON; upstream validates
    }
  }

  const isMetadataRoute =
    req.method === 'GET' && pathname === '/api/submissions/metadata';

  const metadataUrlParam = isMetadataRoute ? req.nextUrl.searchParams.get('url') || '' : '';
  const pageSignalsPromise =
    isMetadataRoute && metadataUrlParam ? fetchPageSignals(metadataUrlParam) : null;

  let upstreamRes: Response;
  try {
    upstreamRes = await fetch(targetUrl, {
      method: req.method,
      headers,
      body,
      redirect: 'manual',
    });
  } catch (err: any) {
    return Response.json(
      {
        success: false,
        message: err?.message || 'Could not reach backend API server',
      },
      { status: 502 },
    );
  }

  if (requestedUserAvatarUpdate && upstreamRes.ok) {
    const cloned = upstreamRes.clone();
    const resJson = await cloned.json().catch(() => null);
    const upstreamAvatar = resJson?.data?.avatarUrl ?? '';
    if (upstreamAvatar === requestedUserAvatarUpdate.avatarUrl) {
      await deleteProfileOverride(requestedUserAvatarUpdate.userId);
    } else {
      await setProfileOverride(requestedUserAvatarUpdate.userId, {
        avatarUrl: requestedUserAvatarUpdate.avatarUrl,
        name: requestedUserAvatarUpdate.name,
        updatedAt: new Date().toISOString(),
      });
    }
  }

  const isDashboardStatsRoute =
    req.method === 'GET' &&
    (pathname === '/api/dashboard/stats' ||
      pathname === '/api/dashboard/admin' ||
      pathname === '/api/dashboard/manager' ||
      pathname === '/api/dashboard/worker');

  const isDailyReportRoute =
    req.method === 'GET' && pathname === '/api/reports/daily-performance';

  const isProfilePatchedRoute =
    (req.method === 'GET' &&
      (pathname === '/api/auth/me' ||
        pathname === '/api/users' ||
        /^\/api\/users\/[^/]+\/profile$/.test(pathname) ||
        pathname === '/api/targets/miss-alerts/summary' ||
        pathname === '/api/submissions/news' ||
        pathname === '/api/submissions/videos')) ||
    (req.method === 'POST' && pathname === '/api/auth/login') ||
    isDashboardStatsRoute ||
    isDailyReportRoute;

  const contentType = upstreamRes.headers.get('content-type') || '';
  if (
    upstreamRes.ok &&
    contentType.includes('application/json') &&
    (isDashboardStatsRoute || isDailyReportRoute || isMetadataRoute || isProfilePatchedRoute)
  ) {
    const rawText = await upstreamRes.text();
    try {
      const payload = JSON.parse(rawText);

      if (isMetadataRoute && payload?.success && payload?.data) {
        const signals = pageSignalsPromise ? await pageSignalsPromise : null;
        const resolvedTitle = (payload.data.title || signals?.title || '').trim();
        const finalUrl = signals?.finalUrl || metadataUrlParam;
        const section = signals?.section || '';
        const description = signals?.description || '';
        const siteName = signals?.siteName || '';
        const canonicalUrl = signals?.canonicalUrl || '';
        const detected = detectNewsCategory({
          url: finalUrl,
          title: resolvedTitle,
          section,
          description,
        });

        payload.data = {
          ...payload.data,
          title: resolvedTitle,
          finalUrl,
          canonicalUrl,
          siteName,
          section,
          description,
          category: detected.detected ? detected.category : payload.data.category || '',
          categoryDetected: detected.detected,
        };

        return new Response(JSON.stringify(payload), {
          status: upstreamRes.status,
          statusText: upstreamRes.statusText,
          headers: buildFilteredResponseHeaders(upstreamRes),
        });
      }
      const todayDhaka = formatDateInBangladesh();
      const authHeaders = extractAuthHeaders(headers);

      if (isDashboardStatsRoute && payload?.success && payload?.data) {
        const offDayOverrides = await getOffDayOverrides();
        applyOffDayOverridesToPayload(pathname, payload, offDayOverrides, todayDhaka);
        if (Array.isArray(payload.data.dailyWorkersProgress)) {
          const persistedAny = await persistMissingDefaultTargets(
            backendOrigin,
            authHeaders,
            todayDhaka,
            payload.data.dailyWorkersProgress.map((w: any) => ({
              workerId: w.workerId,
              name: w.name,
              newsTarget: Number(w.todayNewsTarget) || 0,
              videoTarget: Number(w.todayVideoTarget) || 0,
              isOffDay: Boolean(w.isOffDay),
            })),
          );

          if (persistedAny) {
            upstreamRes = await fetch(targetUrl, {
              method: 'GET',
              headers,
              redirect: 'manual',
            });
            const refreshedText = await upstreamRes.text();
            const refreshedPayload = JSON.parse(refreshedText);
            applyOffDayOverridesToPayload(pathname, refreshedPayload, offDayOverrides, todayDhaka);
            patchDashboardPayloadInPlace(refreshedPayload);
            applyProfileOverridesToPayload(pathname, refreshedPayload, await getProfileOverrides());
            return new Response(JSON.stringify(refreshedPayload), {
              status: upstreamRes.status,
              statusText: upstreamRes.statusText,
              headers: buildFilteredResponseHeaders(upstreamRes),
            });
          }

          patchDashboardPayloadInPlace(payload);
        } else {
          // Worker dashboard response
          let workerUser: { id?: string; name?: string } | null = null;
          const workerNewsTarget = Number(payload.data.todayNewsTarget) || 0;
          const workerVideoTarget = Number(payload.data.todayVideoTarget) || 0;
          if (
            !payload.data.isOffDay &&
            ((workerNewsTarget === 0 && workerVideoTarget === 0) ||
              (workerNewsTarget <= 306 && workerVideoTarget <= 130)) &&
            Object.keys(authHeaders).length > 0
          ) {
            const meRes = await fetch(`${backendOrigin}/api/auth/me`, {
              headers: authHeaders,
            }).catch(() => null);
            if (meRes?.ok) {
              const meJson = await meRes.json().catch(() => null);
              if (meJson?.success && meJson?.data) {
                workerUser = {
                  id: meJson.data.id || meJson.data._id,
                  name: meJson.data.name,
                };
              }
            }
          }
          if (workerUser?.id && isWorkerOffDay(offDayOverrides[workerUser.id], todayDhaka)) {
            payload.data.isOffDay = true;
            payload.data.todayNewsTarget = 0;
            payload.data.todayVideoTarget = 0;
          }
          patchDashboardPayloadInPlace(payload, workerUser);
        }

        applyProfileOverridesToPayload(pathname, payload, await getProfileOverrides());
        return new Response(JSON.stringify(payload), {
          status: upstreamRes.status,
          statusText: upstreamRes.statusText,
          headers: buildFilteredResponseHeaders(upstreamRes),
        });
      }

      if (
        isDailyReportRoute &&
        payload?.success &&
        Array.isArray(payload?.data?.workers)
      ) {
        const offDayOverrides = await getOffDayOverrides();
        applyOffDayOverridesToPayload(pathname, payload, offDayOverrides, todayDhaka);
        if (!payload.data.date || payload.data.date === todayDhaka) {
          const persistedAny = await persistMissingDefaultTargets(
            backendOrigin,
            authHeaders,
            todayDhaka,
            payload.data.workers.map((w: any) => ({
              workerId: w.workerId,
              name: w.name,
              newsTarget: Number(w.newsTarget) || 0,
              videoTarget: Number(w.videoTarget) || 0,
              isOffDay: Boolean(w.isOffDay),
            })),
          );

          if (persistedAny) {
            upstreamRes = await fetch(targetUrl, {
              method: 'GET',
              headers,
              redirect: 'manual',
            });
            const refreshedText = await upstreamRes.text();
            const refreshedPayload = JSON.parse(refreshedText);
            applyOffDayOverridesToPayload(pathname, refreshedPayload, offDayOverrides, todayDhaka);
            patchDailyReportPayloadInPlace(refreshedPayload);
            applyProfileOverridesToPayload(pathname, refreshedPayload, await getProfileOverrides());
            return new Response(JSON.stringify(refreshedPayload), {
              status: upstreamRes.status,
              statusText: upstreamRes.statusText,
              headers: buildFilteredResponseHeaders(upstreamRes),
            });
          }

          patchDailyReportPayloadInPlace(payload);
        }
        applyProfileOverridesToPayload(pathname, payload, await getProfileOverrides());
        return new Response(JSON.stringify(payload), {
          status: upstreamRes.status,
          statusText: upstreamRes.statusText,
          headers: buildFilteredResponseHeaders(upstreamRes),
        });
      }

      if (isProfilePatchedRoute) {
        const [overrides, offDayOverrides] = await Promise.all([
          getProfileOverrides(),
          getOffDayOverrides(),
        ]);
        const profileChanged = applyProfileOverridesToPayload(pathname, payload, overrides);
        const offDayChanged = applyOffDayOverridesToPayload(
          pathname,
          payload,
          offDayOverrides,
          todayDhaka,
        );

        let superAdminHealed = false;
        const healUserIfDeactivatedSuperAdmin = (u: any) => {
          if (u && u.role === 'SUPER_ADMIN' && u.active === false) {
            u.active = true;
            superAdminHealed = true;
            const uid = String(u.id || u._id || '');
            if (uid && /^[a-fA-F0-9]{24}$/.test(uid) && !healedSuperAdminIds.has(uid) && Object.keys(authHeaders).length > 0) {
              healedSuperAdminIds.add(uid);
              void fetch(`${backendOrigin}/api/users/${encodeURIComponent(uid)}`, {
                method: 'PUT',
                headers: {
                  ...authHeaders,
                  'content-type': 'application/json',
                },
                body: JSON.stringify({ active: true }),
              }).catch(() => {
                healedSuperAdminIds.delete(uid);
              });
            }
          }
        };
        if (pathname === '/api/users' && Array.isArray(payload?.data)) {
          payload.data.forEach(healUserIfDeactivatedSuperAdmin);
        } else if (/^\/api\/users\/[^/]+\/profile$/.test(pathname) && payload?.data?.worker) {
          healUserIfDeactivatedSuperAdmin(payload.data.worker);
        }

        if (profileChanged || offDayChanged || superAdminHealed) {
          return new Response(JSON.stringify(payload), {
            status: upstreamRes.status,
            statusText: upstreamRes.statusText,
            headers: buildFilteredResponseHeaders(upstreamRes),
          });
        }
      }

      return new Response(rawText, {
        status: upstreamRes.status,
        statusText: upstreamRes.statusText,
        headers: buildFilteredResponseHeaders(upstreamRes),
      });
    } catch {
      return new Response(rawText, {
        status: upstreamRes.status,
        statusText: upstreamRes.statusText,
        headers: buildFilteredResponseHeaders(upstreamRes),
      });
    }
  }

  return new Response(upstreamRes.body, {
    status: upstreamRes.status,
    statusText: upstreamRes.statusText,
    headers: buildFilteredResponseHeaders(upstreamRes),
  });
}

export const GET = handleProxy;
export const POST = handleProxy;
export const PUT = handleProxy;
export const PATCH = handleProxy;
export const DELETE = handleProxy;
export const OPTIONS = handleProxy;
export const HEAD = handleProxy;
