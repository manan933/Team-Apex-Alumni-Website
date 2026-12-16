/**
 * ==========================================================================
 * LOCAL FULL-STACK DEV SERVER (Static Frontend + Vercel /api/* Serverless Router)
 * Usage: node scripts/dev-server.mjs [--port 3000]
 * ==========================================================================
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const PORT = (() => {
  const idx = process.argv.indexOf('--port');
  return idx >= 0 && process.argv[idx + 1] ? parseInt(process.argv[idx + 1], 10) : 3000;
})();

const ROOT = process.cwd();

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.xml': 'application/xml',
  '.txt': 'text/plain; charset=utf-8',
  '.pdf': 'application/pdf'
};

const apiCache = new Map();

async function routeApi(req, res, pathname) {
  const name = pathname.replace(/^\/api\//, '').replace(/[^a-zA-Z0-9_-]/g, '');
  const handlerPath = path.join(ROOT, 'api', `${name}.js`);
  if (!fs.existsSync(handlerPath)) {
    res.statusCode = 404;
    res.setHeader('Content-Type', 'application/json');
    return res.end(JSON.stringify({ error: `Unknown API route: /api/${name}` }));
  }

  let mod = apiCache.get(handlerPath);
  if (!mod) {
    mod = await import(`${pathToFileURL(handlerPath).href}?t=${Date.now()}`);
    apiCache.set(handlerPath, mod);
  }
  return mod.default(req, res);
}

const server = http.createServer(async (req, res) => {
  try {
    const parsed = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
    let pathname = decodeURIComponent(parsed.pathname);

    if (pathname.startsWith('/api/')) {
      return await routeApi(req, res, pathname);
    }

    if (pathname === '/') pathname = '/index.html';
    const relPath = pathname.replace(/^\/+/, '');
    const fullPath = path.resolve(ROOT, relPath);

    if (!fullPath.startsWith(ROOT)) {
      res.statusCode = 403;
      return res.end('Forbidden');
    }

    let target = fullPath;
    if (!fs.existsSync(target) || fs.statSync(target).isDirectory()) {
      const notFound = path.join(ROOT, '404.html');
      res.statusCode = 404;
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.end(fs.existsSync(notFound) ? fs.readFileSync(notFound) : 'Not Found');
    }

    const ext = path.extname(target).toLowerCase();
    res.statusCode = 200;
    res.setHeader('Content-Type', MIME_TYPES[ext] || 'application/octet-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    fs.createReadStream(target).pipe(res);
  } catch (err) {
    console.error('[DevServer Error]:', err);
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: err.message || 'Server error' }));
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`GIET Alumni Dev Server running at http://127.0.0.1:${PORT}`);
});
