/**
 * ==========================================================================
 * SECURITY, SESSION COOKIES, PASSWORD HASHING & ADMIN GUARD
 * ==========================================================================
 */

import crypto from 'node:crypto';

const COOKIE_NAME = 'giet_session';
const SESSION_TTL_SEC = 60 * 60 * 24 * 14; // 14 days
let ephemeralDevSecret = null;

function getSessionSecret() {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16) {
    return process.env.SESSION_SECRET;
  }
  if (!ephemeralDevSecret) {
    ephemeralDevSecret = process.env.TURSO_AUTH_TOKEN
      ? crypto.createHash('sha256').update(process.env.TURSO_AUTH_TOKEN).digest('hex')
      : crypto.randomBytes(32).toString('hex');
  }
  return ephemeralDevSecret;
}

export function hashPassword(plainPassword) {
  const pwd = String(plainPassword ?? '');
  if (!pwd) throw new Error('Password cannot be empty.');
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(pwd, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function hashPasswordAsync(plainPassword) {
  const pwd = String(plainPassword ?? '');
  if (!pwd) return Promise.reject(new Error('Password cannot be empty.'));
  const salt = crypto.randomBytes(16).toString('hex');
  return new Promise((resolve, reject) => {
    crypto.scrypt(pwd, salt, 64, (err, derived) => {
      if (err) reject(err);
      else resolve(`${salt}:${derived.toString('hex')}`);
    });
  });
}

export function verifyPassword(plainPassword, storedHash) {
  if (!plainPassword || !storedHash || !String(storedHash).includes(':')) {
    return false;
  }
  const [salt, keyHex] = String(storedHash).split(':');
  if (!salt || !keyHex) return false;
  try {
    const derived = crypto.scryptSync(String(plainPassword), salt, 64);
    const keyBuf = Buffer.from(keyHex, 'hex');
    if (derived.length !== keyBuf.length) return false;
    return crypto.timingSafeEqual(derived, keyBuf);
  } catch {
    return false;
  }
}

export function signSessionToken(payload) {
  const body = {
    uid: payload.uid,
    isAdmin: Boolean(payload.isAdmin),
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SEC
  };
  const encoded = Buffer.from(JSON.stringify(body), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token) {
  if (!token || !String(token).includes('.')) return null;
  const [encoded, sig] = String(token).split('.');
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');

  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!payload.uid || (payload.exp && payload.exp < Math.floor(Date.now() / 1000))) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export function parseCookies(req) {
  const header = req.headers?.cookie || '';
  const out = {};
  header.split(';').forEach(pair => {
    const eq = pair.indexOf('=');
    if (eq > 0) {
      const k = pair.slice(0, eq).trim();
      const v = pair.slice(eq + 1).trim();
      try {
        out[k] = decodeURIComponent(v);
      } catch {
        out[k] = v;
      }
    }
  });
  return out;
}

export function getSession(req) {
  const cookies = parseCookies(req);
  return verifySessionToken(cookies[COOKIE_NAME]);
}

export function setSessionCookie(res, payload, req) {
  const token = signSessionToken(payload);
  const isHttps =
    req?.headers?.['x-forwarded-proto'] === 'https' ||
    Boolean(req?.socket?.encrypted) ||
    Boolean(process.env.VERCEL);
  const parts = [
    `${COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${SESSION_TTL_SEC}`
  ];
  if (isHttps) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(res, req) {
  const isHttps =
    req?.headers?.['x-forwarded-proto'] === 'https' ||
    Boolean(req?.socket?.encrypted) ||
    Boolean(process.env.VERCEL);
  const parts = [
    `${COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0'
  ];
  if (isHttps) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

/**
 * Single Admin authorization switch.
 * Defaults to unlocked when ADMIN_AUTH_REQUIRED is not "true" (per setup phase requirement).
 */
export function guardAdmin(req) {
  const lockEnabled = String(process.env.ADMIN_AUTH_REQUIRED || 'false').toLowerCase() === 'true';
  if (!lockEnabled) {
    return { ok: true, unlockedMode: true };
  }
  const session = getSession(req);
  if (!session || !session.isAdmin) {
    return { ok: false, status: 401, error: 'Administrator login required.' };
  }
  return { ok: true, unlockedMode: false, session };
}

export async function readJsonBody(req, maxBytes = 2_500_000) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'object') return req.body;
    if (typeof req.body === 'string') {
      return req.body.trim() ? JSON.parse(req.body) : {};
    }
  }
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', chunk => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('Request payload too large.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON payload.'));
      }
    });
    req.on('error', reject);
  });
}

export function sendJson(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(data));
}

export function sanitizeText(value, maxLen = 4000) {
  if (value === null || value === undefined) return '';
  return String(value).trim().slice(0, maxLen);
}

const INVALID_URL_TOKENS = /^(n\/?a|na|none|nil|null|undefined|not available|not applicable|-+|_+|\.+)$/i;

export function sanitizeExternalUrl(raw) {
  const val = sanitizeText(raw, 1000);
  if (!val || INVALID_URL_TOKENS.test(val) || /\s/.test(val)) return '';
  try {
    const normalized = /^https?:\/\//i.test(val) ? val : `https://${val}`;
    const parsed = new URL(normalized);
    if ((parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.hostname.includes('.')) {
      return parsed.href;
    }
  } catch {
    return '';
  }
  return '';
}

export function sanitizeImageUrl(raw) {
  const val = sanitizeText(raw, 2000);
  if (!val || INVALID_URL_TOKENS.test(val)) return '';
  if (val.startsWith('/api/media') || val.startsWith('/images/') || val.startsWith('/assets/')) return val;
  if (/^data:image\/(png|jpeg|jpg|webp|gif|avif);base64,/i.test(val)) return val;
  if (
    /^(images|assets)\/[a-zA-Z0-9._\-\/ %]+\.(png|jpe?g|webp|gif|svg|avif)$/i.test(val) &&
    !val.includes('..')
  ) {
    return val;
  }
  try {
    const parsed = new URL(val);
    if ((parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.hostname.includes('.')) {
      return parsed.href;
    }
  } catch {
    return '';
  }
  return '';
}
