import type { NextRequest } from 'next/server';
import {
  fallbackDeleteBroadcast,
  fallbackGetBroadcastById,
  fallbackUpdateBroadcast,
  proxyWordPressUpstream,
  verifySessionUser,
} from '@/lib/wordpress-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function isValidBroadcastId(rawId: string): boolean {
  return /^[a-zA-Z0-9_-]{8,80}$/.test(rawId);
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!isValidBroadcastId(id)) {
    return Response.json({ success: false, message: 'Invalid broadcast ID' }, { status: 400 });
  }

  const proxied = await proxyWordPressUpstream(req, `/history/${encodeURIComponent(id)}`);
  if (proxied) return proxied;

  const user = await verifySessionUser(req);
  if (!user) {
    return Response.json({ success: false, message: 'Authentication required' }, { status: 401 });
  }

  return fallbackGetBroadcastById(user, id);
}

async function handleUpdate(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!isValidBroadcastId(id)) {
    return Response.json({ success: false, message: 'Invalid broadcast ID' }, { status: 400 });
  }

  const bodyText = await req.text();
  const proxied = await proxyWordPressUpstream(
    req,
    `/history/${encodeURIComponent(id)}`,
    bodyText,
    {
      timeoutMs: 120000,
      fallbackOnlyOn404: true,
    },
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

  return fallbackUpdateBroadcast(req, user, id, body);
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
  if (!isValidBroadcastId(id)) {
    return Response.json({ success: false, message: 'Invalid broadcast ID' }, { status: 400 });
  }

  const proxied = await proxyWordPressUpstream(
    req,
    `/history/${encodeURIComponent(id)}`,
    undefined,
    {
      timeoutMs: 120000,
      fallbackOnlyOn404: true,
    },
  );
  if (proxied) return proxied;

  const user = await verifySessionUser(req);
  if (!user) {
    return Response.json({ success: false, message: 'Authentication required' }, { status: 401 });
  }

  return fallbackDeleteBroadcast(user, id);
}
