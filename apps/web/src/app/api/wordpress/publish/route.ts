import type { NextRequest } from 'next/server';
import {
  fallbackPublishBroadcast,
  proxyWordPressUpstream,
  verifySessionUser,
} from '@/lib/wordpress-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const bodyText = await req.text();
  const proxied = await proxyWordPressUpstream(req, '/publish', bodyText, {
    timeoutMs: 120000,
    fallbackOnlyOn404: true,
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

  return fallbackPublishBroadcast(req, user, body);
}
