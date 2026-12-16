import type { NextRequest } from 'next/server';
import {
  detectNewsCategory,
  formatDateInBangladesh,
  getDefaultTargetForWorkerName,
  calculateTargetCompletion,
  aggregateTargetCompletion,
} from '@newswork/shared';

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

function isLegacyMishuPreset(
  name: string | undefined,
  newsTarget: number,
  videoTarget: number,
): boolean {
  if (!name) return false;
  const normalized = name.trim().toLowerCase().replace(/\s+/g, ' ');
  const isMishu =
    normalized.includes('mishu nusrat') ||
    (normalized.includes('mishu') && normalized.includes('nusrat'));
  return isMishu && newsTarget === 102 && videoTarget === 130;
}

async function persistMissingDefaultTargets(
  backendOrigin: string,
  authHeaders: Record<string, string>,
  date: string,
  workers: Array<{ workerId?: string; name?: string; newsTarget: number; videoTarget: number }>,
): Promise<boolean> {
  if (Object.keys(authHeaders).length === 0) return false;

  const missing = workers
    .map((w) => {
      const preset = getDefaultTargetForWorkerName(w.name);
      if (!w.workerId || !preset) return null;
      const isUnset = w.newsTarget === 0 && w.videoTarget === 0;
      const isLegacy = isLegacyMishuPreset(w.name, w.newsTarget, w.videoTarget);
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
      const isLegacy = isLegacyMishuPreset(w.name, currentNewsTarget, currentVideoTarget);
      const preset = getDefaultTargetForWorkerName(w.name);

      if (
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
    const isLegacy = isLegacyMishuPreset(workerUser.name, currentNewsTarget, currentVideoTarget);
    const preset = getDefaultTargetForWorkerName(workerUser.name);
    const newsCount = Number(data.todayNewsCount) || 0;
    const videoCount = Number(data.todayVideoCount) || 0;

    if (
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
    const currentNewsTarget = Number(w.newsTarget) || 0;
    const currentVideoTarget = Number(w.videoTarget) || 0;
    const isUnset = currentNewsTarget === 0 && currentVideoTarget === 0;
    const isLegacy = isLegacyMishuPreset(w.name, currentNewsTarget, currentVideoTarget);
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

  // Track explicit manual target assignment so we never override a manual 0/0 target for that day
  if (req.method === 'POST' && pathname === '/api/targets' && body) {
    try {
      const parsed = JSON.parse(Buffer.from(body).toString('utf8'));
      if (parsed?.workerId) {
        const targetDate = parsed.date || formatDateInBangladesh();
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

  const isDashboardStatsRoute =
    req.method === 'GET' &&
    (pathname === '/api/dashboard/stats' ||
      pathname === '/api/dashboard/admin' ||
      pathname === '/api/dashboard/manager' ||
      pathname === '/api/dashboard/worker');

  const isDailyReportRoute =
    req.method === 'GET' && pathname === '/api/reports/daily-performance';

  const contentType = upstreamRes.headers.get('content-type') || '';
  if (
    upstreamRes.ok &&
    contentType.includes('application/json') &&
    (isDashboardStatsRoute || isDailyReportRoute || isMetadataRoute)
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
            patchDashboardPayloadInPlace(refreshedPayload);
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
            ((workerNewsTarget === 0 && workerVideoTarget === 0) ||
              (workerNewsTarget === 102 && workerVideoTarget === 130)) &&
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
          patchDashboardPayloadInPlace(payload, workerUser);
        }

        return new Response(JSON.stringify(payload), {
          status: upstreamRes.status,
          statusText: upstreamRes.statusText,
          headers: buildFilteredResponseHeaders(upstreamRes),
        });
      }

      if (
        isDailyReportRoute &&
        payload?.success &&
        Array.isArray(payload?.data?.workers) &&
        (!payload.data.date || payload.data.date === todayDhaka)
      ) {
        const persistedAny = await persistMissingDefaultTargets(
          backendOrigin,
          authHeaders,
          todayDhaka,
          payload.data.workers.map((w: any) => ({
            workerId: w.workerId,
            name: w.name,
            newsTarget: Number(w.newsTarget) || 0,
            videoTarget: Number(w.videoTarget) || 0,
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
          patchDailyReportPayloadInPlace(refreshedPayload);
          return new Response(JSON.stringify(refreshedPayload), {
            status: upstreamRes.status,
            statusText: upstreamRes.statusText,
            headers: buildFilteredResponseHeaders(upstreamRes),
          });
        }

        patchDailyReportPayloadInPlace(payload);
        return new Response(JSON.stringify(payload), {
          status: upstreamRes.status,
          statusText: upstreamRes.statusText,
          headers: buildFilteredResponseHeaders(upstreamRes),
        });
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
