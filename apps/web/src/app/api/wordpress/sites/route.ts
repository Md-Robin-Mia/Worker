import type { NextRequest } from 'next/server';
import {
  applyCachedSiteCategories,
  fallbackCreateSites,
  fallbackListSites,
  proxyWordPressUpstream,
  verifySessionUser,
} from '@/lib/wordpress-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const proxied = await proxyWordPressUpstream(req, '/sites');
  if (proxied) {
    const contentType = proxied.headers.get('content-type') || '';
    if (proxied.ok && contentType.includes('application/json')) {
      try {
        const payload = await proxied.clone().json();
        if (payload?.success && Array.isArray(payload.data)) {
          const enriched = await applyCachedSiteCategories(payload.data);
          return Response.json(
            { ...payload, data: enriched },
            { status: proxied.status },
          );
        }
      } catch {
        // Fall back to original upstream response
      }
    }
    return proxied;
  }

  const user = await verifySessionUser(req);
  if (!user) {
    return Response.json({ success: false, message: 'Authentication required' }, { status: 401 });
  }

  return fallbackListSites(req, user);
}

export async function POST(req: NextRequest) {
  const bodyText = await req.text();
  const proxied = await proxyWordPressUpstream(req, '/sites', bodyText);
  if (proxied) return proxied;

  const user = await verifySessionUser(req);
  if (!user) {
    return Response.json({ success: false, message: 'Authentication required' }, { status: 401 });
  }

  let body: any = {};
  try {
    body = bodyText ? JSON.parse(bodyText) : {};
  } catch {
    return Response.json({ success: false, message: 'Invalid JSON request body' }, { status: 400 });
  }

  return fallbackCreateSites(req, user, body);
}
