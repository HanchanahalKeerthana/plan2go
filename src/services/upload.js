
'use strict';

// Converts uploaded images into Base64 data URLs for PostgreSQL.
const { bad } = require('../lib/http');

const MAX_BYTES = 700 * 1024; // 700 KB per image

function sniff(buf) {
  if (
    buf.length > 3 &&
    buf[0] === 0xff &&
    buf[1] === 0xd8 &&
    buf[2] === 0xff
  ) return 'jpeg';

  if (
    buf.length > 8 &&
    buf.slice(0, 8).equals(
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    )
  ) return 'png';

  if (
    buf.length > 12 &&
    buf.slice(0, 4).toString() === 'RIFF' &&
    buf.slice(8, 12).toString() === 'WEBP'
  ) return 'webp';

  return null;
}

function saveImage(file, folder) {
  if (!file || !file.data) {
    throw bad('Please choose an image.', 'IMAGE_REQUIRED');
  }

  if (file.data.length > MAX_BYTES) {
    throw bad('Each image must be 700 KB or smaller.', 'IMAGE_TOO_LARGE');
  }

  const ext = sniff(file.data);

  if (!ext) {
    throw bad('Images must be JPG, PNG or WebP files.', 'IMAGE_TYPE');
  }

  const mime = ext === 'jpeg' ? 'image/jpeg' : `image/${ext}`;

  return `data:${mime};base64,${file.data.toString('base64')}`;
}

// Images are stored in PostgreSQL, so no local file needs deletion.
function removeImage(url) {
  return;
}

module.exports = { saveImage, removeImage };
