const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Readable } = require('node:stream');
const env = require('../../config/env');
const { query } = require('../../config/db');
const { ApiError } = require('./http');
const { detectFileType } = require('../middleware/common');

if (!env.supabaseStorage.enabled) {
  fs.mkdirSync(env.upload.dir, { recursive: true });
}

function supabaseHeaders(extra = {}) {
  const { key } = env.supabaseStorage;
  const headers = { apikey: key, ...extra };
  if (!key.startsWith('sb_secret_')) {
    headers.Authorization = `Bearer ${key}`;
  }
  return headers;
}

function objectUrl(storedName) {
  const { url, bucket } = env.supabaseStorage;
  return `${url}/storage/v1/object/${encodeURIComponent(bucket)}/${encodeURIComponent(path.basename(storedName))}`;
}

function applyResponseHeaders(res, row) {
  res.setHeader('Content-Type', row.mime_type);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox");
  const inline = row.mime_type.startsWith('image/') ? 'inline' : 'attachment';
  res.setHeader('Content-Disposition', `${inline}; filename="${row.original_name.replace(/"/g, '')}"`);
}

/**
 * Validate uploaded buffers by their real file signature, then return metadata.
 * Throws before anything is written if any file is not an allowed type.
 */
function inspect(files = []) {
  return files.map((f) => {
    const type = detectFileType(f.buffer);
    if (!type) throw ApiError.badRequest(`"${f.originalname}" is not a valid JPG, PNG, WEBP or PDF file.`);
    const storedName = `${crypto.randomUUID()}.${type.ext}`; // never derived from user input
    const safeOriginal = path.basename(f.originalname).replace(/[^\w.\- ()]/g, '_').slice(0, 200) || `evidence.${type.ext}`;
    return { file: f, type, storedName, safeOriginal };
  });
}

/** Write files to private storage (outside any public/static folder) and record them. */
async function save(inspected, reportId, userId, conn) {
  const written = [];
  try {
    for (const item of inspected) {
      if (env.supabaseStorage.enabled) {
        const response = await fetch(objectUrl(item.storedName), {
          method: 'POST',
          headers: supabaseHeaders({
            'Content-Type': item.type.mime,
            'x-upsert': 'false',
          }),
          body: item.file.buffer,
          signal: AbortSignal.timeout(20000),
        });
        if (!response.ok) {
          throw new ApiError(502, 'Could not store evidence file. Please try again.');
        }
        written.push(item.storedName);
      } else {
        const target = path.join(env.upload.dir, item.storedName);
        await fs.promises.writeFile(target, item.file.buffer, { flag: 'wx', mode: 0o600 });
        written.push(target);
      }
      await query(
        `INSERT INTO driver_report_evidence (report_id, stored_name, original_name, mime_type, size_bytes, uploaded_by)
         VALUES (?, ?, ?, ?, ?, ?) RETURNING id`,
        [reportId, item.storedName, item.safeOriginal, item.type.mime, item.file.size, userId], conn
      );
    }
  } catch (err) {
    await removeFiles(written);
    throw err;
  }
  return written;
}

async function removeFiles(refs) {
  if (env.supabaseStorage.enabled) {
    await Promise.all(refs.map((ref) =>
      fetch(objectUrl(ref), {
        method: 'DELETE',
        headers: supabaseHeaders(),
        signal: AbortSignal.timeout(10000),
      }).catch(() => {})
    ));
    return;
  }
  await Promise.all(refs.map((p) => fs.promises.unlink(p).catch(() => {})));
}

async function sendFromSupabase(res, row) {
  let upstream;
  try {
    upstream = await fetch(objectUrl(row.stored_name), {
      headers: supabaseHeaders(),
      signal: AbortSignal.timeout(20000),
    });
  } catch {
    throw new ApiError(502, 'Evidence file is unavailable.');
  }
  if (upstream.status === 404 || upstream.status === 400) {
    throw ApiError.notFound('Evidence file is missing from storage.');
  }
  if (!upstream.ok || !upstream.body) {
    throw new ApiError(502, 'Evidence file is unavailable.');
  }
  applyResponseHeaders(res, row);
  const stream = Readable.fromWeb(upstream.body);
  stream.once('error', () => {
    if (res.headersSent) return res.destroy();
    res.removeHeader('Content-Disposition');
    res.type('application/json').status(502).json({ success: false, message: 'Evidence file is unavailable.' });
  });
  res.once('close', () => stream.destroy());
  stream.pipe(res);
}

/** Stream a stored file as a download with safe headers. */
function send(res, row) {
  if (env.supabaseStorage.enabled) {
    return sendFromSupabase(res, row);
  }
  const filePath = path.join(env.upload.dir, path.basename(row.stored_name));
  if (!fs.existsSync(filePath)) throw ApiError.notFound('Evidence file is missing from storage.');
  applyResponseHeaders(res, row);
  const stream = fs.createReadStream(filePath);
  stream.once('error', () => {
    if (res.headersSent) return res.destroy();
    res.removeHeader('Content-Disposition');
    res.type('application/json').status(404).json({ success: false, message: 'Evidence file is unavailable.' });
  });
  res.once('close', () => stream.destroy());
  stream.pipe(res);
}

module.exports = { inspect, save, send, removeFiles };
