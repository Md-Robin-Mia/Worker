import type { NextRequest } from 'next/server';
import {
  fallbackGetHistory,
  proxyWordPressUpstream,
  verifySessionUser,
} from '@/lib/wordpress-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const proxied = await proxyWordPressUpstream(req, '/history');
  if (proxied) return proxied;

  const user = await verifySessionUser(req);
  if (!user) {
    return Response.json({ success: false, message: 'Authentication required' }, { status: 401 });
  }

  return fallbackGetHistory(req, user);
}
