import type { NextRequest } from 'next/server';
import {
  fallbackDeleteFbBroadcast,
  hasLocalFbBroadcast,
  proxyFacebookPublisherUpstream,
  verifySessionUser,
} from '@/lib/facebook-publisher-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!/^[a-zA-Z0-9_-]{8,80}$/.test(id)) {
    return Response.json({ success: false, message: 'Invalid broadcast ID' }, { status: 400 });
  }
  const isLocal = await hasLocalFbBroadcast(id).catch(() => false);
  if (!isLocal) {
    const proxied = await proxyFacebookPublisherUpstream(
      req,
      `/history/${encodeURIComponent(id)}/delete`,
      '',
      { timeoutMs: 90000, fallbackOnlyOn404: true },
    );
    if (proxied) return proxied;
  }

  const user = await verifySessionUser(req);
  if (!user) {
    return Response.json({ success: false, message: 'Authentication required' }, { status: 401 });
  }
  return fallbackDeleteFbBroadcast(user, id);
}
