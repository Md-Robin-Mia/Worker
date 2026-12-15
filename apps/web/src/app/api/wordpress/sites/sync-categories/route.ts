import type { NextRequest } from 'next/server';
import {
  fallbackSyncSiteCategories,
  proxyWordPressUpstream,
  verifySessionUser,
} from '@/lib/wordpress-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const bodyText = await req.text();
  const proxied = await proxyWordPressUpstream(req, '/sites/sync-categories', bodyText);
  if (proxied) return proxied;

  const user = await verifySessionUser(req);
  if (!user) {
    return Response.json({ success: false, message: 'Authentication required' }, { status: 401 });
  }

  return fallbackSyncSiteCategories(req, user);
}
