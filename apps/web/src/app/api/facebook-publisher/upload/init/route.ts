import type { NextRequest } from 'next/server';
import { createUploadSession } from '@/lib/fb-chunk-upload';
import { verifySessionUser } from '@/lib/facebook-publisher-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const user = await verifySessionUser(req);
  if (!user) {
    return Response.json({ success: false, message: 'Authentication required' }, { status: 401 });
  }

  let body: { files?: unknown };
  try {
    body = await req.json();
  } catch {
    return Response.json({ success: false, message: 'Invalid JSON request body' }, { status: 400 });
  }

  try {
    const session = await createUploadSession(user.id, body?.files);
    return Response.json({
      success: true,
      data: session,
    });
  } catch (err: any) {
    return Response.json(
      { success: false, message: err?.message || 'Could not initialize video upload session.' },
      { status: 400 },
    );
  }
}
