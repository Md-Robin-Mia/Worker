import crypto from 'node:crypto';
import type { NextRequest } from 'next/server';
import {
  normalizeWordPressSiteUrl,
  resolveSafeWordPressRedirectUrl,
} from '@newswork/shared';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ALLOWED_METHODS = new Set(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE']);
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const MAX_RELAY_TIMEOUT_MS = 45000;
const DEFAULT_RELAY_TIMEOUT_MS = 15000;
const MAX_BINARY_BODY_BYTES = 12 * 1024 * 1024;
const MAX_RESPONSE_BODY_BYTES = 5 * 1024 * 1024;
const RELAY_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const ALLOWED_FORWARD_HEADERS = new Set([
  'accept',
  'accept-language',
  'authorization',
  'connection',
  'content-disposition',
  'content-type',
]);

function secretsMatch(provided: string, expected: string): boolean {
  const providedBuf = Buffer.from(provided, 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');
  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(providedBuf, expectedBuf);
}

function isWordPressRestEndpoint(rawUrl: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return false;
  }
  if (parsed.username || parsed.password) {
    return false;
  }

  // Validate host/IP against SSRF rules using the shared normalizer
  try {
    normalizeWordPressSiteUrl(rawUrl);
  } catch {
    return false;
  }

  const lowerPath = parsed.pathname.toLowerCase();
  if (lowerPath.includes('/wp-json/') || lowerPath.endsWith('/wp-json')) {
    return true;
  }

  const restRoute = parsed.searchParams.get('rest_route');
  if (restRoute && restRoute.startsWith('/')) {
    return true;
  }

  return false;
}

function filterForwardHeaders(rawHeaders: unknown): Record<string, string> {
  const headers: Record<string, string> = {
    accept: 'application/json, text/plain;q=0.9, */*;q=0.8',
    'accept-language': 'en-US,en;q=0.9',
    'user-agent': RELAY_USER_AGENT,
  };

  if (!rawHeaders || typeof rawHeaders !== 'object') {
    return headers;
  }

  for (const [key, value] of Object.entries(rawHeaders as Record<string, unknown>)) {
    const lower = key.toLowerCase();
    if (!ALLOWED_FORWARD_HEADERS.has(lower)) continue;
    if (typeof value !== 'string') continue;
    const trimmed = value.replace(/[\r\n]/g, '').trim();
    if (!trimmed) continue;
    headers[lower] = trimmed;
  }

  // Ensure standard browser User-Agent is preserved
  headers['user-agent'] = RELAY_USER_AGENT;
  return headers;
}

export async function POST(req: NextRequest) {
  const configuredSecret = (process.env.WP_RELAY_SECRET || '').trim();
  if (configuredSecret.length < 16) {
    return Response.json(
      { success: false, message: 'WordPress relay is not configured on this server.' },
      { status: 503 },
    );
  }

  const providedSecret = (req.headers.get('x-wp-relay-secret') || '').trim();
  if (!providedSecret || !secretsMatch(providedSecret, configuredSecret)) {
    return Response.json(
      { success: false, message: 'Unauthorized relay request.' },
      { status: 401 },
    );
  }

  let payload: {
    url?: unknown;
    method?: unknown;
    headers?: unknown;
    body?: unknown;
    bodyBase64?: unknown;
    timeoutMs?: unknown;
  };
  try {
    payload = await req.json();
  } catch {
    return Response.json(
      { success: false, message: 'Invalid JSON relay payload.' },
      { status: 400 },
    );
  }

  const rawUrl = typeof payload.url === 'string' ? payload.url.trim() : '';
  if (!rawUrl || !isWordPressRestEndpoint(rawUrl)) {
    return Response.json(
      { success: false, message: 'Target URL must be a valid public WordPress REST endpoint.' },
      { status: 400 },
    );
  }

  const method =
    typeof payload.method === 'string' ? payload.method.trim().toUpperCase() : 'GET';
  if (!ALLOWED_METHODS.has(method)) {
    return Response.json(
      { success: false, message: 'Unsupported HTTP method.' },
      { status: 400 },
    );
  }

  const rawTimeout = Number(payload.timeoutMs);
  const timeoutMs = Number.isFinite(rawTimeout)
    ? Math.max(2000, Math.min(MAX_RELAY_TIMEOUT_MS, Math.round(rawTimeout)))
    : DEFAULT_RELAY_TIMEOUT_MS;

  let bodyToSend: BodyInit | undefined;
  if (method !== 'GET' && method !== 'HEAD') {
    if (typeof payload.bodyBase64 === 'string' && payload.bodyBase64.length > 0) {
      const estimatedBytes = Math.floor((payload.bodyBase64.length * 3) / 4);
      if (estimatedBytes > MAX_BINARY_BODY_BYTES) {
        return Response.json(
          { success: false, message: 'Relay payload exceeds maximum binary size.' },
          { status: 413 },
        );
      }
      const bytes = Buffer.from(payload.bodyBase64, 'base64');
      if (bytes.byteLength > MAX_BINARY_BODY_BYTES) {
        return Response.json(
          { success: false, message: 'Relay payload exceeds maximum binary size.' },
          { status: 413 },
        );
      }
      bodyToSend = bytes;
    } else if (typeof payload.body === 'string') {
      if (Buffer.byteLength(payload.body, 'utf8') > MAX_BINARY_BODY_BYTES) {
        return Response.json(
          { success: false, message: 'Relay body exceeds maximum size.' },
          { status: 413 },
        );
      }
      bodyToSend = payload.body;
    }
  }

  const forwardHeaders = filterForwardHeaders(payload.headers);
  let currentUrl = rawUrl;

  try {
    let finalRes: Response | null = null;

    for (let hop = 0; hop < 5; hop += 1) {
      const res = await fetch(currentUrl, {
        method,
        headers: forwardHeaders,
        body: bodyToSend,
        redirect: 'manual',
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (REDIRECT_STATUSES.has(res.status)) {
        const location = res.headers.get('location');
        if (!location) {
          finalRes = res;
          break;
        }
        const nextUrl = resolveSafeWordPressRedirectUrl(currentUrl, location);
        if (!nextUrl || !isWordPressRestEndpoint(nextUrl)) {
          return Response.json(
            {
              success: false,
              message: 'WordPress redirected to an external or disallowed URL.',
            },
            { status: 502 },
          );
        }
        currentUrl = nextUrl;
        continue;
      }

      finalRes = res;
      break;
    }

    if (!finalRes) {
      return Response.json(
        { success: false, message: 'Too many redirects from WordPress site.' },
        { status: 502 },
      );
    }

    const arrayBuf = await finalRes.arrayBuffer();
    const limitedBytes =
      arrayBuf.byteLength > MAX_RESPONSE_BODY_BYTES
        ? arrayBuf.slice(0, MAX_RESPONSE_BODY_BYTES)
        : arrayBuf;
    const responseBodyText = new TextDecoder('utf-8').decode(limitedBytes);

    return Response.json({
      success: true,
      ok: finalRes.ok,
      status: finalRes.status,
      statusText: finalRes.statusText,
      finalUrl: currentUrl,
      headers: {
        'content-type': finalRes.headers.get('content-type') || 'text/plain',
        server: finalRes.headers.get('server') || '',
        'cf-mitigated': finalRes.headers.get('cf-mitigated') || '',
        'retry-after': finalRes.headers.get('retry-after') || '',
      },
      body: responseBodyText,
    });
  } catch (err: unknown) {
    const errorObj = err as {
      name?: string;
      message?: string;
      cause?: { code?: string; message?: string };
    } | null;
    return Response.json(
      {
        success: false,
        networkError: true,
        name: errorObj?.name || 'Error',
        message: errorObj?.message || 'Relay fetch failed',
        causeCode: errorObj?.cause?.code || '',
        causeMessage: errorObj?.cause?.message || '',
      },
      { status: 502 },
    );
  }
}
