import type { NextRequest } from 'next/server';
import { appendUploadChunk } from '@/lib/fb-chunk-upload';
import { verifySessionUser } from '@/lib/facebook-publisher-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

export async function POST(req: NextRequest) {
  const user = await verifySessionUser(req);
  if (!user) {
    return Response.json({ success: false, message: 'Authentication required' }, { status: 401 });
  }

  const uploadId = (req.headers.get('x-upload-id') || '').trim();
  const field = (req.headers.get('x-upload-field') || '').trim();
  const chunkIndexRaw = req.headers.get('x-chunk-index') || '';
  const totalChunksRaw = req.headers.get('x-total-chunks') || '';

  const chunkIndex = Number(chunkIndexRaw);
  const totalChunks = Number(totalChunksRaw);

  if (!uploadId || !field || !Number.isInteger(chunkIndex) || !Number.isInteger(totalChunks)) {
    return Response.json(
      { success: false, message: 'Missing or invalid chunk upload headers.' },
      { status: 400 },
    );
  }

  const fileNameHeader = (req.headers.get('x-file-name') || '').trim();
  const fileMimeHeader = (req.headers.get('x-file-mime') || '').trim();
  const fileSizeHeader = Number(req.headers.get('x-file-size') || '0');
  const initFileFallback =
    chunkIndex === 0 && Number.isInteger(fileSizeHeader) && fileSizeHeader > 0
      ? {
          fileName: decodeURIComponent(fileNameHeader || 'video.mp4'),
          mimeType: fileMimeHeader || 'video/mp4',
          expectedSize: fileSizeHeader,
        }
      : undefined;

  try {
    const buf = await req.arrayBuffer();
    const result = await appendUploadChunk({
      uploadId,
      userId: user.id,
      field,
      chunkIndex,
      totalChunks,
      chunkBytes: new Uint8Array(buf),
      initFileFallback,
    });

    return Response.json({
      success: true,
      data: result,
    });
  } catch (err: any) {
    return Response.json(
      { success: false, message: err?.message || 'Failed to save uploaded video chunk.' },
      { status: 400 },
    );
  }
}
