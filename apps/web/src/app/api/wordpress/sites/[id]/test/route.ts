import type { NextRequest } from 'next/server';
import {
  fallbackTestSiteConnection,
  proxyWordPressUpstream,
  verifySessionUser,
} from '@/lib/wordpress-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const bodyText = await req.text();
  const proxied = await proxyWordPressUpstream(
    req,
    `/sites/${encodeURIComponent(id)}/test`,
    bodyText,
  );
  if (proxied) return proxied;

  const user = await verifySessionUser(req);
  if (!user) {
    return Response.json({ success: false, message: 'Authentication required' }, { status: 401 });
  }

  return fallbackTestSiteConnection(user, id);
}
