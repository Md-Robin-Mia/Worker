import type { NextRequest } from 'next/server';
import {
  fallbackGetFbHistory,
  proxyFacebookPublisherUpstream,
  verifySessionUser,
} from '@/lib/facebook-publisher-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const proxied = await proxyFacebookPublisherUpstream(req, '/history');
  if (proxied) return proxied;

  const user = await verifySessionUser(req);
  if (!user) {
    return Response.json({ success: false, message: 'Authentication required' }, { status: 401 });
  }
  return fallbackGetFbHistory(req, user);
}
