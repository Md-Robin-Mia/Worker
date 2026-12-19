import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getAvatarInitials,
  isSafeAvatarSrc,
  MAX_AVATAR_DATA_BYTES,
  validateAvatarValue,
} from '../../../../packages/shared/src/avatar-utils';

test('validateAvatarValue accepts empty values for clearing photo', () => {
  assert.deepEqual(validateAvatarValue(''), { valid: true, value: '' });
  assert.deepEqual(validateAvatarValue('   '), { valid: true, value: '' });
  assert.deepEqual(validateAvatarValue(null), { valid: true, value: '' });
  assert.deepEqual(validateAvatarValue(undefined), { valid: true, value: '' });
});

test('validateAvatarValue accepts valid https/http URLs and raster image data URLs', () => {
  const httpsRes = validateAvatarValue('https://example.com/avatar.png');
  assert.equal(httpsRes.valid, true);
  assert.equal(httpsRes.value, 'https://example.com/avatar.png');

  const samplePngBase64 =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const dataRes = validateAvatarValue(samplePngBase64);
  assert.equal(dataRes.valid, true);
  assert.equal(dataRes.value, samplePngBase64);
});

test('validateAvatarValue rejects SVG data URLs, javascript URLs, credentials, and oversized payloads', () => {
  assert.equal(
    validateAvatarValue('data:image/svg+xml;base64,PHN2Zy8+').valid,
    false,
  );
  assert.equal(
    validateAvatarValue('data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==').valid,
    false,
  );
  assert.equal(validateAvatarValue('javascript:alert(1)').valid, false);
  assert.equal(validateAvatarValue('https://user:pass@example.com/a.png').valid, false);

  const oversizedB64 = 'A'.repeat(Math.ceil(((MAX_AVATAR_DATA_BYTES + 2048) * 4) / 3));
  assert.equal(
    validateAvatarValue(`data:image/jpeg;base64,${oversizedB64}`).valid,
    false,
  );
});

test('isSafeAvatarSrc and getAvatarInitials return expected values', () => {
  assert.equal(isSafeAvatarSrc('https://cdn.example.com/pic.jpg'), true);
  assert.equal(isSafeAvatarSrc('javascript:alert(1)'), false);
  assert.equal(isSafeAvatarSrc(''), false);

  assert.equal(getAvatarInitials('Mishu Nusrat'), 'MN');
  assert.equal(getAvatarInitials('Nasim'), 'N');
  assert.equal(getAvatarInitials(''), 'W');
});
