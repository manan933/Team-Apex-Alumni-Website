/**
 * ==========================================================================
 * VERCEL API: /api/upload
 * Uploads alumni profile pictures or admin CMS post images.
 * Primary: Vercel Blob CDN when BLOB_READ_WRITE_TOKEN is configured.
 * Fallback: Turso media_blobs table served cleanly via /api/media?id=...
 * ==========================================================================
 */

import crypto from 'node:crypto';
import { getDb, ensureSchema } from '../lib/db.mjs';
import {
  getSession,
  getVerifiedSession,
  clearSessionCookie,
  verifySameOrigin,
  guardAdminVerified,
  readJsonBody,
  sendJson,
  sanitizeText
} from '../lib/security.mjs';

const ALLOWED_MIMES = new Set(['image/webp', 'image/jpeg', 'image/png', 'image/gif']);
const MAX_RAW_BYTES = 2 * 1024 * 1024; // 2 MB

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method not allowed.' });
  }

  try {
    const db = getDb();
    await ensureSchema(db);
    const originCheck = verifySameOrigin(req);
    if (!originCheck.ok) {
      return sendJson(res, 403, { error: originCheck.error });
    }
    const body = await readJsonBody(req, 3_500_000);

    const folder = sanitizeText(body.folder, 40) === 'cms' ? 'cms' : 'alumni';
    if (folder === 'cms') {
      const guard = await guardAdminVerified(req, db);
      if (!guard.ok) return sendJson(res, guard.status || 401, { error: guard.error || 'Unauthorized' });
    } else {
      const rawSession = getSession(req);
      const session = await getVerifiedSession(req, db);
      if (!session?.uid) {
        const adminGuard = await guardAdminVerified(req, db);
        if (!adminGuard.ok) {
          if (rawSession?.uid) clearSessionCookie(res, req);
          return sendJson(res, 401, { error: 'Please sign in to upload your profile picture.' });
        }
      }
    }

    const rawDataUrl = String(body.dataUrl || body.dataBase64 || '');
    let mime = sanitizeText(body.mimeType, 60).toLowerCase();
    let base64 = rawDataUrl;

    const match = rawDataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
    if (match) {
      mime = match[1].toLowerCase();
      base64 = match[2];
    }

    if (mime === 'image/jpg') mime = 'image/jpeg';
    if (!ALLOWED_MIMES.has(mime)) {
      return sendJson(res, 400, { error: 'Unsupported image type. Use WebP, JPG, or PNG.' });
    }

    const buffer = Buffer.from(base64, 'base64');
    if (!buffer.length || buffer.length > MAX_RAW_BYTES) {
      return sendJson(res, 400, { error: 'Image must be non-empty and under 2 MB.' });
    }

    const ext = mime.split('/')[1].replace('jpeg', 'jpg');
    const safeName = sanitizeText(body.filename, 80).replace(/[^a-zA-Z0-9_-]/g, '') || folder;
    const objectKey = `${folder}/${safeName}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`;

    // Primary storage: Vercel Blob CDN
    if (process.env.BLOB_READ_WRITE_TOKEN) {
      const { put } = await import('@vercel/blob');
      const blob = await put(objectKey, buffer, {
        access: 'public',
        contentType: mime,
        addRandomSuffix: true
      });
      return sendJson(res, 200, { url: blob.url, provider: 'vercel-blob' });
    }

    // Fallback storage: Turso media_blobs served at /api/media?id=...
    const id = `${folder}-${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;
    await db.execute({
      sql: 'INSERT INTO media_blobs (id, mime, data_base64, size, created_at) VALUES (?, ?, ?, ?, ?)',
      args: [id, mime, buffer.toString('base64'), buffer.length, new Date().toISOString()]
    });

    return sendJson(res, 200, {
      url: `/api/media?id=${encodeURIComponent(id)}`,
      provider: 'turso-media'
    });
  } catch (err) {
    console.error('[/api/upload] Error:', err);
    return sendJson(res, 500, { error: err.message || 'Image upload failed.' });
  }
}
