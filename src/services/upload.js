'use strict';
// Saves uploaded images to uploads/. The type is verified from the file's own bytes, not its filename.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { bad } = require('../lib/http');

const ROOT = path.join(__dirname, '..', '..', 'uploads');
const MAX_BYTES = 5 * 1024 * 1024;

function sniff(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length > 8 && buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.length > 12 && buf.slice(0, 4).toString() === 'RIFF' && buf.slice(8, 12).toString() === 'WEBP') return 'webp';
  return null;
}

/** Returns the public URL path, e.g. uploads/posts/abc.jpg */
function saveImage(file, folder) {
  if (file.data.length > MAX_BYTES) throw bad('Each image must be 5 MB or smaller.', 'IMAGE_TOO_LARGE');
  const ext = sniff(file.data);
  if (!ext) throw bad('Images must be JPG, PNG or WebP files.', 'IMAGE_TYPE');
  const dir = path.join(ROOT, folder);
  fs.mkdirSync(dir, { recursive: true });
  const name = crypto.randomBytes(12).toString('hex') + '.' + ext;
  fs.writeFileSync(path.join(dir, name), file.data);
  return `uploads/${folder}/${name}`;
}

function removeImage(url) {
  if (typeof url !== 'string' || !url.startsWith('uploads/')) return;   // never touch seed placeholders
  const full = path.normalize(path.join(ROOT, '..', url));
  if (full.startsWith(ROOT + path.sep)) fs.unlink(full, () => {});
}

module.exports = { saveImage, removeImage };
