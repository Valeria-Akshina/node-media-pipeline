function isJpeg(buf) {
  return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
}

function isPng(buf) {
  return (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  );
}

function isWebp(buf) {
  if (buf.length < 12) return false;
  const riffHeader = buf.subarray(0, 4).toString('ascii');
  const webpHeader = buf.subarray(8, 12).toString('ascii');
  return riffHeader === 'RIFF' && webpHeader === 'WEBP';
}

/**
 * Определяет формат изображения по magic bytes ('jpeg' | 'png' | 'webp')
 * или возвращает null, если буфер пустой, слишком короткий или формат не поддерживается.
 */
function detectImageFormat(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) {
    return null;
  }

  if (isJpeg(buffer)) return 'jpeg';
  if (isPng(buffer)) return 'png';
  if (isWebp(buffer)) return 'webp';

  return null;
}

module.exports = {
  detectImageFormat,
};
