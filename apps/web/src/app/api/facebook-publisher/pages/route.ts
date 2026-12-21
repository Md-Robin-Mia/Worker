import type { NextRequest } from 'next/server';
import {
  fallbackCreateFbPages,
  fallbackListFbPages,
  proxyFacebookPublisherUpstream,
  verifySessionUser,
} from '@/lib/facebook-publisher-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const proxied = await proxyFacebookPublisherUpstream(req, '/pages');
  if (proxied) return proxied;

  const user = await verifySessionUser(req);
  if (!user) {
    return Response.json({ success: false, message: 'Authentication required' }, { status: 401 });
  }
  return fallbackListFbPages(req, user);
}

export async function POST(req: NextRequest) {
  const bodyText = await req.text();
  const proxied = await proxyFacebookPublisherUpstream(req, '/pages', bodyText, {
    timeoutMs: 60000,
  });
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
  return fallbackCreateFbPages(req, user, body);
}
