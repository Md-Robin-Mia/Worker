export const MAX_AVATAR_URL_LENGTH = 720_000;
export const MAX_AVATAR_HTTP_URL_LENGTH = 2048;
export const MAX_AVATAR_DATA_BYTES = 512 * 1024; // 512 KB

const SAFE_RASTER_DATA_URL_RE =
  /^data:image\/(jpeg|jpg|png|webp|gif);base64,([A-Za-z0-9+/=]+)$/i;

export interface AvatarValidationResult {
  valid: boolean;
  value: string;
  error?: string;
}

export function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return 0;
  const b64 = dataUrl.slice(commaIdx + 1).replace(/\s+/g, '');
  const padding = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((b64.length * 3) / 4) - padding);
}

export function validateAvatarValue(raw: unknown): AvatarValidationResult {
  if (raw === null || raw === undefined) {
    return { valid: true, value: '' };
  }

  if (typeof raw !== 'string') {
    return { valid: false, value: '', error: 'Avatar URL must be a string' };
  }

  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: true, value: '' };
  }

  if (trimmed.length > MAX_AVATAR_URL_LENGTH) {
    return {
      valid: false,
      value: '',
      error: 'Profile picture is too large. Please upload a smaller image (max 512 KB).',
    };
  }

  // Handle data URLs strictly: only raster images (no SVG, no HTML, no scripts)
  if (trimmed.toLowerCase().startsWith('data:')) {
    const match = trimmed.match(SAFE_RASTER_DATA_URL_RE);
    if (!match) {
      return {
        valid: false,
        value: '',
        error: 'Only JPG, PNG, WebP, or GIF image uploads are supported.',
      };
    }
    const byteLength = estimateDataUrlBytes(trimmed);
    if (byteLength <= 0 || byteLength > MAX_AVATAR_DATA_BYTES) {
      return {
        valid: false,
        value: '',
        error: 'Uploaded profile picture must be 512 KB or smaller.',
      };
    }
    return { valid: true, value: trimmed };
  }

  // Handle HTTP(S) URLs strictly
  if (trimmed.length > MAX_AVATAR_HTTP_URL_LENGTH) {
    return {
      valid: false,
      value: '',
      error: 'Image URL is too long.',
    };
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return {
        valid: false,
        value: '',
        error: 'Only HTTPS or HTTP image URLs are allowed.',
      };
    }
    if (!parsed.hostname || parsed.username || parsed.password) {
      return {
        valid: false,
        value: '',
        error: 'Please enter a valid image URL.',
      };
    }
    return { valid: true, value: parsed.href };
  } catch {
    return {
      valid: false,
      value: '',
      error: 'Please enter a valid image URL or upload an image file.',
    };
  }
}

export function isSafeAvatarSrc(src?: string | null): boolean {
  if (!src || typeof src !== 'string') return false;
  const trimmed = src.trim();
  if (!trimmed) return false;
  return validateAvatarValue(trimmed).valid;
}

export function getAvatarInitials(name?: string | null): string {
  if (!name || typeof name !== 'string') return 'W';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'W';
  return parts
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}
