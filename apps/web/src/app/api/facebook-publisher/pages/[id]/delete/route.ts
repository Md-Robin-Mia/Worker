import type { NextRequest } from 'next/server';
import {
  fallbackDeleteFbPage,
  proxyFacebookPublisherUpstream,
  shadowRemovePageFromLocalStore,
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
    return Response.json({ success: false, message: 'Invalid page ID' }, { status: 400 });
  }
  const proxied = await proxyFacebookPublisherUpstream(
    req,
    `/pages/${encodeURIComponent(id)}/delete`,
    '',
    { fallbackOnlyOn404: true },
  );
  if (proxied) {
    if (proxied.ok) {
      await shadowRemovePageFromLocalStore(id).catch(() => null);
    }
    return proxied;
  }

  const user = await verifySessionUser(req);
  if (!user) {
    return Response.json({ success: false, message: 'Authentication required' }, { status: 401 });
  }
  return fallbackDeleteFbPage(user, id);
}
