import type { NextRequest } from 'next/server';
import {
  syncFacebookPageTokens,
  verifySessionUser,
} from '@/lib/facebook-publisher-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const user = await verifySessionUser(req);
  if (!user) {
    return Response.json({ success: false, message: 'Authentication required' }, { status: 401 });
  }

  let body: any = {};
  try {
    body = await req.json();
  } catch {
    return Response.json({ success: false, message: 'Invalid JSON request body' }, { status: 400 });
  }

  return syncFacebookPageTokens(req, user, {
    items: Array.isArray(body?.items) ? body.items : undefined,
    bulkText: typeof body?.bulkText === 'string' ? body.bulkText : undefined,
  });
}
