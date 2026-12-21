import type { NextRequest } from 'next/server';
import {
  transferMetaResumableChunk,
  verifySessionUser,
  type MetaResumableTargetSession,
} from '@/lib/facebook-publisher-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

export async function POST(req: NextRequest) {
  const user = await verifySessionUser(req);
  if (!user) {
    return Response.json({ success: false, message: 'Authentication required' }, { status: 401 });
  }

  const rawTargets = req.headers.get('x-meta-targets') || '';
  const offset = Number(req.headers.get('x-meta-offset') || 'NaN');

  if (!rawTargets || !Number.isInteger(offset) || offset < 0) {
    return Response.json(
      { success: false, message: 'Missing or invalid Meta resumable chunk headers.' },
      { status: 400 },
    );
  }

  let targets: MetaResumableTargetSession[] = [];
  try {
    const decoded = decodeURIComponent(rawTargets);
    const parsed = JSON.parse(decoded);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      throw new Error('Empty targets list');
    }
    targets = parsed;
  } catch {
    return Response.json(
      { success: false, message: 'Malformed target session metadata.' },
      { status: 400 },
    );
  }

  try {
    const buf = await req.arrayBuffer();
    return await transferMetaResumableChunk(req, user, {
      targets,
      offset,
      chunkBytes: buf,
    });
  } catch (err: any) {
    return Response.json(
      { success: false, message: err?.message || 'Failed to upload chunk to Facebook.' },
      { status: 400 },
    );
  }
}
