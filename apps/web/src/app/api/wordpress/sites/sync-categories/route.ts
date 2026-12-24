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
  if (proxied) {
    // If upstream returned success or auth error, return it directly.
    // Only fall back when upstream could not sync any sites (e.g. Render IP blocked by host firewall).
    if (proxied.status === 401 || proxied.status === 403) {
      return proxied;
    }
    const cloneJson = await proxied
      .clone()
      .json()
      .catch(() => null);
    if (
      cloneJson &&
      typeof cloneJson === 'object' &&
      (cloneJson as { success?: boolean }).success === true
    ) {
      return proxied;
    }

    const user = await verifySessionUser(req);
    if (!user) return proxied;
    const fallbackRes = await fallbackSyncSiteCategories(req, user);
    const fallbackJson = await fallbackRes
      .clone()
      .json()
      .catch(() => null);
    if (
      fallbackJson &&
      typeof fallbackJson === 'object' &&
      (fallbackJson as { success?: boolean }).success === true
    ) {
      return fallbackRes;
    }
    return proxied;
  }

  const user = await verifySessionUser(req);
  if (!user) {
    return Response.json({ success: false, message: 'Authentication required' }, { status: 401 });
  }

  return fallbackSyncSiteCategories(req, user);
}
