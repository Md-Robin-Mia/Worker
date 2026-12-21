import type { NextRequest } from 'next/server';
import {
  fallbackDeleteFbPage,
  fallbackUpdateFbPage,
  proxyFacebookPublisherUpstream,
  verifySessionUser,
} from '@/lib/facebook-publisher-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function isValidId(rawId: string): boolean {
  return /^[a-zA-Z0-9_-]{8,80}$/.test(rawId);
}

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!isValidId(id)) {
    return Response.json({ success: false, message: 'Invalid page ID' }, { status: 400 });
  }
  const bodyText = await req.text();
  const proxied = await proxyFacebookPublisherUpstream(
    req,
    `/pages/${encodeURIComponent(id)}`,
    bodyText,
  );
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
  return fallbackUpdateFbPage(req, user, id, body);
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!isValidId(id)) {
    return Response.json({ success: false, message: 'Invalid page ID' }, { status: 400 });
  }
  const proxied = await proxyFacebookPublisherUpstream(req, `/pages/${encodeURIComponent(id)}`);
  if (proxied) return proxied;

  const user = await verifySessionUser(req);
  if (!user) {
    return Response.json({ success: false, message: 'Authentication required' }, { status: 401 });
  }
  return fallbackDeleteFbPage(user, id);
}
