import type { NextRequest } from 'next/server';
import {
  fallbackDeleteFbBroadcast,
  fallbackUpdateFbBroadcast,
  hasLocalFbBroadcast,
  proxyFacebookPublisherUpstream,
  verifySessionUser,
} from '@/lib/facebook-publisher-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function handleUpdate(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!/^[a-zA-Z0-9_-]{8,80}$/.test(id)) {
    return Response.json({ success: false, message: 'Invalid broadcast ID' }, { status: 400 });
  }
  const bodyText = await req.text();
  let body: any = {};
  try {
    body = bodyText ? JSON.parse(bodyText) : {};
  } catch {
    return Response.json({ success: false, message: 'Invalid JSON request body' }, { status: 400 });
  }

  const isLocal = await hasLocalFbBroadcast(id).catch(() => false);
  if (!isLocal) {
    const proxied = await proxyFacebookPublisherUpstream(
      req,
      `/history/${encodeURIComponent(id)}`,
      bodyText,
      { timeoutMs: 60000, fallbackOnlyOn404: true },
    );
    if (proxied) return proxied;
  }

  const user = await verifySessionUser(req);
  if (!user) {
    return Response.json({ success: false, message: 'Authentication required' }, { status: 401 });
  }
  return fallbackUpdateFbBroadcast(user, id, body);
}

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  return handleUpdate(req, context);
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  return handleUpdate(req, context);
}

export async function DELETE(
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
