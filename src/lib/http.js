'use strict';
// Small HTTP helpers: errors, body parsing (JSON + multipart), cookies. No third-party packages.

class HttpError extends Error {
  constructor(status, message, code, extra) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}
const bad = (msg, code, extra) => new HttpError(400, msg, code, extra);

function readRaw(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', c => {
      size += c.length;
      if (size > limit) { reject(new HttpError(413, 'Request is too large.', 'TOO_LARGE')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

/** Parse multipart/form-data into { fields, files }. */
function parseMultipart(buf, boundary) {
  const fields = {};
  const files = [];
  const delim = Buffer.from('--' + boundary);
  let pos = buf.indexOf(delim);
  while (pos !== -1) {
    const next = buf.indexOf(delim, pos + delim.length);
    if (next === -1) break;
    let part = buf.slice(pos + delim.length, next);
    if (part.slice(0, 2).toString() === '\r\n') part = part.slice(2);
    if (part.slice(-2).toString() === '\r\n') part = part.slice(0, -2);
    const split = part.indexOf('\r\n\r\n');
    if (split !== -1) {
      const head = part.slice(0, split).toString('utf8');
      const data = part.slice(split + 4);
      const name = (head.match(/name="([^"]*)"/i) || [])[1];
      const filename = (head.match(/filename="([^"]*)"/i) || [])[1];
      const type = (head.match(/content-type:\s*([^\r\n]+)/i) || [])[1];
      if (name !== undefined) {
        if (filename !== undefined) { if (filename) files.push({ name, filename, type, data }); }
        else fields[name] = data.toString('utf8');
      }
    }
    pos = next;
  }
  return { fields, files };
}

async function readBody(req) {
  const type = req.headers['content-type'] || '';
  if (type.startsWith('multipart/form-data')) {
    const boundary = (type.match(/boundary=(?:"([^"]+)"|([^;]+))/i) || []).slice(1).find(Boolean);
    if (!boundary) throw bad('Malformed upload.');
    const raw = await readRaw(req, 16 * 1024 * 1024);
    const { fields, files } = parseMultipart(raw, boundary);
    return { body: fields, files };
  }
  const raw = await readRaw(req, 1024 * 1024);
  if (!raw.length) return { body: {}, files: [] };
  if (type.includes('application/json')) {
    try { return { body: JSON.parse(raw.toString('utf8')), files: [] }; }
    catch { throw bad('Request body is not valid JSON.'); }
  }
  throw new HttpError(415, 'Unsupported content type.');
}

function parseCookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

module.exports = { HttpError, bad, readBody, parseCookies, parseMultipart };
