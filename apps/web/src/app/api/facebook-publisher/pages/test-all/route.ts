import type { NextRequest } from 'next/server';
import {
  enrichUpstreamPagesWithLocalWatermarks,
  fallbackTestAllFbPages,
  proxyFacebookPublisherUpstream,
  verifySessionUser,
} from '@/lib/facebook-publisher-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const proxied = await proxyFacebookPublisherUpstream(req, '/pages/test-all', '', {
    timeoutMs: 60000,
    fallbackOnlyOn404: true,
  });
  if (proxied) {
    if (!proxied.ok) return proxied;
    try {
      const payload = await proxied.json();
      if (payload?.data && Array.isArray(payload.data.pages)) {
        payload.data.pages = await enrichUpstreamPagesWithLocalWatermarks(payload.data.pages);
      }
      return Response.json(payload, { status: proxied.status });
    } catch {
      return proxied;
    }
  }

  const user = await verifySessionUser(req);
  if (!user) {
    return Response.json({ success: false, message: 'Authentication required' }, { status: 401 });
  }
  return fallbackTestAllFbPages(req, user);
}
