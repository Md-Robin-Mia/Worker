import type { NextRequest } from 'next/server';
import {
  fallbackDeleteSite,
  fallbackUpdateSite,
  proxyWordPressUpstream,
  verifySessionUser,
} from '@/lib/wordpress-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const bodyText = await req.text();
  const proxied = await proxyWordPressUpstream(req, `/sites/${encodeURIComponent(id)}`, bodyText);
  if (proxied) return proxied;

  const user = await verifySessionUser(req);
  if (!user) {
    return Response.json({ success: false, message: 'Authentication required' }, { status: 401 });
  }

  let body: any = {};
  try {
    body = bodyText ? JSON.parse(bodyText) : {};
  } catch {
    return Response.json({ success: false, message: 'Invalid JSON request body' }, { status: 400 });
  }

  return fallbackUpdateSite(req, user, id, body);
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const proxied = await proxyWordPressUpstream(req, `/sites/${encodeURIComponent(id)}`);
  if (proxied) return proxied;

  const user = await verifySessionUser(req);
  if (!user) {
    return Response.json({ success: false, message: 'Authentication required' }, { status: 401 });
  }

  return fallbackDeleteSite(user, id);
}
