/**
 * ==========================================================================
 * VERCEL API: /api/media?id=...
 * Serves fallback Turso-stored uploaded images with aggressive HTTP caching.
 * ==========================================================================
 */

import { getDb, ensureSchema } from '../lib/db.mjs';
import { sanitizeText } from '../lib/security.mjs';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.statusCode = 405;
    return res.end('Method not allowed');
  }

  try {
    const db = getDb();
    await ensureSchema(db);
    const url = new URL(req.url, 'http://localhost');
    const id = sanitizeText(url.searchParams.get('id'), 120);

    if (!id) {
      res.statusCode = 400;
      return res.end('Missing media id');
    }

    const rs = await db.execute({
      sql: 'SELECT mime, data_base64 FROM media_blobs WHERE id = ? LIMIT 1',
      args: [id]
    });

    if (!rs.rows.length) {
      res.statusCode = 404;
      return res.end('Media not found');
    }

    const row = rs.rows[0];
    const buf = Buffer.from(row.data_base64, 'base64');
    res.statusCode = 200;
    res.setHeader('Content-Type', row.mime || 'image/webp');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('Content-Length', String(buf.length));
    res.end(buf);
  } catch (err) {
    console.error('[/api/media] Error:', err);
    res.statusCode = 500;
    res.end('Media fetch error');
  }
}
