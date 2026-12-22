import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import {
  MAX_FACEBOOK_VIDEO_UPLOAD_BYTES,
  MAX_FACEBOOK_WATERMARK_VIDEO_BYTES,
  assertSafeExternalVideoUrl,
  buildFfmpegWatermarkFilterComplex,
  parseWatermarkLogoDataUrl,
  type FacebookWatermarkPosition,
} from '@newswork/shared';

const execFileAsync = promisify(execFile);
const FFMPEG_TIMEOUT_MS = 300_000;

function ensureConfinedPath(baseDir: string, fileName: string): string {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, fileName);
  if (!resolvedTarget.startsWith(`${resolvedBase}${path.sep}`)) {
    throw new Error('Invalid temporary file path.');
  }
  return resolvedTarget;
}

/**
 * Stamps a page's logo onto a video while preserving the exact input resolution,
 * aspect ratio, and audio track. Returns a temp file path for streaming uploads
 * without loading large videos into Node heap memory.
 */
export async function stampWatermarkOnVideoToTempFile(params: {
  videoBuffer?: Uint8Array;
  videoFilePath?: string;
  logoDataUrl: string;
  position?: FacebookWatermarkPosition;
  scalePct?: number;
  opacity?: number;
}): Promise<{ filePath: string; size: number; cleanup: () => Promise<void> }> {
  if (!params.videoBuffer && !params.videoFilePath) {
    throw new Error('Video source buffer or file path is required.');
  }
  const parsedLogo = parseWatermarkLogoDataUrl(params.logoDataUrl);
  const filterComplex = buildFfmpegWatermarkFilterComplex({
    position: params.position,
    scalePct: params.scalePct,
    opacity: params.opacity,
  });

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'newswork-fb-wm-'));
  const cleanup = async () => {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => null);
  };

  try {
    const inputPath = params.videoFilePath
      ? path.resolve(params.videoFilePath)
      : ensureConfinedPath(tmpDir, 'input.video');
    const logoPath = ensureConfinedPath(tmpDir, `logo.${parsedLogo.extension}`);
    const outputPath = ensureConfinedPath(tmpDir, 'output.mp4');

    if (params.videoFilePath) {
      await fs.writeFile(logoPath, parsedLogo.bytes);
    } else if (params.videoBuffer) {
      await Promise.all([
        fs.writeFile(inputPath, params.videoBuffer),
        fs.writeFile(logoPath, parsedLogo.bytes),
      ]);
    }

    const args = [
      '-y',
      '-hide_banner',
      '-loglevel',
      'error',
      '-i',
      inputPath,
      '-i',
      logoPath,
      '-filter_complex',
      filterComplex,
      '-map',
      '0:v:0',
      '-map',
      '0:a?',
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      '20',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-b:a',
      '128k',
      '-movflags',
      '+faststart',
      outputPath,
    ];

    await execFileAsync('ffmpeg', args, {
      timeout: FFMPEG_TIMEOUT_MS,
      maxBuffer: 4 * 1024 * 1024,
    });

    const stat = await fs.stat(outputPath);
    if (stat.size === 0) {
      throw new Error('FFmpeg produced an empty video file.');
    }
    if (stat.size > MAX_FACEBOOK_VIDEO_UPLOAD_BYTES) {
      throw new Error('Branded video exceeds Facebook’s 10 GB upload limit.');
    }
    return { filePath: outputPath, size: stat.size, cleanup };
  } catch (err) {
    await cleanup();
    throw err;
  }
}

export async function stampWatermarkOnVideoBuffer(params: {
  videoBuffer?: Uint8Array;
  videoFilePath?: string;
  logoDataUrl: string;
  position?: FacebookWatermarkPosition;
  scalePct?: number;
  opacity?: number;
}): Promise<Buffer> {
  const result = await stampWatermarkOnVideoToTempFile(params);
  try {
    return await fs.readFile(result.filePath);
  } finally {
    await result.cleanup();
  }
}

export async function downloadSafeExternalVideoBuffer(
  rawUrl: string,
  maxBytes: number = MAX_FACEBOOK_WATERMARK_VIDEO_BYTES,
): Promise<{ buffer: Buffer; mimeType: string }> {
  let currentUrl = assertSafeExternalVideoUrl(rawUrl);

  for (let hop = 0; hop < 4; hop += 1) {
    const res = await fetch(currentUrl, {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(180_000),
    });

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location) {
        throw new Error('Video CDN returned an incomplete redirect.');
      }
      const nextHref = new URL(location, currentUrl).href;
      currentUrl = assertSafeExternalVideoUrl(nextHref);
      continue;
    }

    if (!res.ok) {
      throw new Error(`Could not download source video URL (HTTP ${res.status}).`);
    }

    const declaredLength = Number(res.headers.get('content-length') || '0');
    if (declaredLength > maxBytes) {
      throw new Error('Source video exceeds the 500 MB limit for automatic server logo stamping. Turn off auto-watermarking to post the original URL directly.');
    }

    const mimeType =
      res.headers.get('content-type')?.split(';')[0].trim().toLowerCase() || 'video/mp4';

    if (!res.body) {
      throw new Error('Source video URL returned an empty response body.');
    }

    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel().catch(() => null);
          throw new Error('Source video exceeds the 500 MB limit for automatic server logo stamping. Turn off auto-watermarking to post the original URL directly.');
        }
        chunks.push(value);
      }
    }

    return { buffer: Buffer.concat(chunks, total), mimeType };
  }

  throw new Error('Too many redirects while fetching source video.');
}
