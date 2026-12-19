import { MAX_AVATAR_DATA_BYTES, validateAvatarValue } from '@newswork/shared';

const MAX_SOURCE_FILE_BYTES = 15 * 1024 * 1024; // 15 MB raw upload cap
const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
]);

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read the selected image file.'));
      }
    };
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.readAsDataURL(file);
  });
}

export async function optimizeAvatarImageFile(file: File): Promise<string> {
  if (!file) {
    throw new Error('Please choose an image file.');
  }

  const mime = (file.type || '').toLowerCase();
  if (mime === 'image/svg+xml' || !ALLOWED_MIME_TYPES.has(mime)) {
    throw new Error('Please upload a JPG, PNG, WebP, or GIF image.');
  }

  if (file.size > MAX_SOURCE_FILE_BYTES) {
    throw new Error('Selected image file is too large (max 15 MB).');
  }

  const rawDataUrl = await readFileAsDataUrl(file);

  // Preserve small animated GIFs directly if within data budget
  if (mime === 'image/gif') {
    const checked = validateAvatarValue(rawDataUrl);
    if (!checked.valid) {
      throw new Error(
        `GIF files must fit within ${Math.round(MAX_AVATAR_DATA_BYTES / 1024)} KB.`,
      );
    }
    return checked.value;
  }

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new window.Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Could not decode the selected image.'));
    el.src = rawDataUrl;
  });

  const width = img.naturalWidth || img.width || 256;
  const height = img.naturalHeight || img.height || 256;
  const cropSide = Math.max(1, Math.min(width, height));
  const sx = Math.max(0, Math.floor((width - cropSide) / 2));
  const sy = Math.max(0, Math.floor((height - cropSide) / 2));

  const targetSize = 256;
  const canvas = document.createElement('canvas');
  canvas.width = targetSize;
  canvas.height = targetSize;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    const checked = validateAvatarValue(rawDataUrl);
    if (!checked.valid) {
      throw new Error('Browser canvas is unavailable for image resizing.');
    }
    return checked.value;
  }

  // Fill clean white background behind transparent PNG/WebP avatars
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, targetSize, targetSize);
  ctx.drawImage(img, sx, sy, cropSide, cropSide, 0, 0, targetSize, targetSize);

  for (const quality of [0.88, 0.78, 0.66, 0.54]) {
    const dataUrl = canvas.toDataURL('image/jpeg', quality);
    const checked = validateAvatarValue(dataUrl);
    if (checked.valid && checked.value) {
      return checked.value;
    }
  }

  throw new Error('Could not optimize this image. Please try another JPG or PNG file.');
}
