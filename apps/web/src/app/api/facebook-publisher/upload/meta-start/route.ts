import type { NextRequest } from 'next/server';
import {
  startMetaResumableVideoSessions,
  verifySessionUser,
} from '@/lib/facebook-publisher-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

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

  return startMetaResumableVideoSessions(req, user, {
    pageConfigIds: Array.isArray(body.pageConfigIds) ? body.pageConfigIds.map(String) : [],
    files: Array.isArray(body.files) ? body.files : [],
  });
}
