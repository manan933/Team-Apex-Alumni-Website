/**
 * ==========================================================================
 * SECURITY, SESSION COOKIES, PASSWORD HASHING & ADMIN GUARD
 * ==========================================================================
 */

import crypto from 'node:crypto';
import { ROLE_SUPER_ADMIN, ROLE_DEPT_ADMIN, ROLE_ALUMNI, normalizeDepartmentKey } from './departments.mjs';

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
  const nowSec = Math.floor(Date.now() / 1000);
  const role = payload.role === ROLE_SUPER_ADMIN || payload.role === ROLE_DEPT_ADMIN
    ? payload.role
    : (payload.isAdmin ? ROLE_SUPER_ADMIN : ROLE_ALUMNI);
  const adminDept = role === ROLE_DEPT_ADMIN ? normalizeDepartmentKey(payload.adminDept) : '';
  const body = {
    uid: payload.uid,
    isAdmin: role === ROLE_SUPER_ADMIN || role === ROLE_DEPT_ADMIN,
    role,
    adminDept,
    tv: Number(payload.tv || 1),
    iat: nowSec,
    exp: nowSec + SESSION_TTL_SEC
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

/**
 * Verifies the cookie signature/expiry AND confirms token_version against DB
 * so password resets/changes immediately revoke stolen or older sessions.
 */
export async function getVerifiedSession(req, db) {
  const tokenSession = getSession(req);
  if (!tokenSession?.uid) return null;
  try {
    const rs = await db.execute({
      sql: `SELECT uid, roll_no, name, is_admin,
                   COALESCE(role, 'alumni') AS role,
                   COALESCE(admin_dept, '') AS admin_dept,
                   COALESCE(is_system_account, 0) AS is_system_account,
                   COALESCE(is_active, 1) AS is_active,
                   COALESCE(token_version, 1) AS token_version
            FROM alumni WHERE uid = ? LIMIT 1`,
      args: [tokenSession.uid]
    });
    if (!rs.rows.length) return null;
    const row = rs.rows[0];
    if (Number(row.is_active ?? 1) === 0) return null;
    const dbVersion = Number(row.token_version || 1);
    const tokenVersion = Number(tokenSession.tv || 1);
    if (dbVersion !== tokenVersion) return null;

    const rawRole = String(row.role || '').trim().toLowerCase();
    const adminDept = normalizeDepartmentKey(row.admin_dept);
    let role = ROLE_ALUMNI;
    if (rawRole === ROLE_SUPER_ADMIN || (Number(row.is_admin) === 1 && (!rawRole || rawRole === ROLE_ALUMNI))) {
      role = ROLE_SUPER_ADMIN;
    } else if (rawRole === ROLE_DEPT_ADMIN && adminDept) {
      role = ROLE_DEPT_ADMIN;
    }
    const isAdmin = role === ROLE_SUPER_ADMIN || role === ROLE_DEPT_ADMIN;

    return {
      uid: row.uid,
      rollNo: row.roll_no || '',
      name: row.name || '',
      isAdmin,
      isSuperAdmin: role === ROLE_SUPER_ADMIN,
      role,
      adminDept: role === ROLE_DEPT_ADMIN ? adminDept : '',
      isSystemAccount: Boolean(Number(row.is_system_account)),
      tokenVersion: dbVersion
    };
  } catch {
    return null;
  }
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
  const envLock = String(process.env.ADMIN_AUTH_REQUIRED ?? '').trim().toLowerCase();
  const devBypass = !process.env.VERCEL && envLock === 'false';
  const session = getSession(req);
  if (session?.uid) {
    if (!session.isAdmin) {
      return { ok: false, status: 403, error: 'Administrator privileges are required.' };
    }
    const role = session.role || ROLE_SUPER_ADMIN;
    return {
      ok: true,
      unlockedMode: false,
      session,
      role,
      adminDept: role === ROLE_DEPT_ADMIN ? (session.adminDept || '') : '',
      isSuperAdmin: role === ROLE_SUPER_ADMIN
    };
  }
  if (devBypass) {
    return {
      ok: true,
      unlockedMode: true,
      role: ROLE_SUPER_ADMIN,
      adminDept: '',
      isSuperAdmin: true,
      session: null
    };
  }
  return { ok: false, status: 401, error: 'Administrator sign-in required.' };
}

/**
 * Async admin guard enforcing RBAC + DB token_version verification.
 * Blocks unauthenticated visitors (401) and non-admin alumni (403).
 */
export async function guardAdminVerified(req, db, { requireSuperAdmin = false } = {}) {
  const rawSession = getSession(req);
  const session = rawSession?.uid ? await getVerifiedSession(req, db) : null;
  const envLock = String(process.env.ADMIN_AUTH_REQUIRED ?? '').trim().toLowerCase();
  const devBypass = !process.env.VERCEL && envLock === 'false';

  if (!session?.uid) {
    if (devBypass) {
      return {
        ok: true,
        unlockedMode: true,
        role: ROLE_SUPER_ADMIN,
        adminDept: '',
        isSuperAdmin: true,
        session: null
      };
    }
    return { ok: false, status: 401, error: 'Administrator sign-in required. Please log in with an Admin ID.' };
  }

  if (!session.isAdmin) {
    return { ok: false, status: 403, error: 'Administrator access required. Regular alumni accounts are not permitted here.' };
  }

  if (requireSuperAdmin && session.role !== ROLE_SUPER_ADMIN) {
    return { ok: false, status: 403, error: 'Super Admin privileges are required for this action.' };
  }

  return {
    ok: true,
    unlockedMode: false,
    session,
    role: session.role,
    adminDept: session.adminDept || '',
    isSuperAdmin: session.role === ROLE_SUPER_ADMIN
  };
}

export async function readJsonBody(req, maxBytes = 2_500_000) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'object') return req.body;
    if (typeof req.body === 'string') {
      if (!req.body.trim()) return {};
      try {
        return JSON.parse(req.body);
      } catch {
        const err = new Error('Invalid JSON payload.');
        err.statusCode = 400;
        throw err;
      }
    }
  }
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', chunk => {
      total += chunk.length;
      if (total > maxBytes) {
        const err = new Error('Request payload too large.');
        err.statusCode = 413;
        reject(err);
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
        const err = new Error('Invalid JSON payload.');
        err.statusCode = 400;
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

export function sendJson(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('X-Content-Type-Options', 'nosniff');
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

export function sanitizeContentLink(raw) {
  const val = sanitizeText(raw, 400);
  if (!val || INVALID_URL_TOKENS.test(val) || /[\u0000-\u001F\u007F]/.test(val)) return '';
  if (/^(javascript|vbscript|data):/i.test(val)) return '';
  if (val.startsWith('/') || /^#[\w-]+$/.test(val)) return val;
  if (/^[a-zA-Z0-9_-]+\.html(?:[?#][^\s]*)?$/i.test(val) && !val.includes('..')) {
    return val;
  }
  if (/^assets\/[a-zA-Z0-9._\-\/]+\.(pdf|html)(?:[?#][^\s]*)?$/i.test(val) && !val.includes('..')) {
    return val;
  }
  if (/^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/i.test(val)) return val;
  return sanitizeExternalUrl(val);
}

export function sanitizeImageUrl(raw) {
  const val = sanitizeText(raw, 2000);
  if (!val || INVALID_URL_TOKENS.test(val)) return '';
  if (val.startsWith('/api/media') || val.startsWith('/images/') || val.startsWith('/assets/')) return val;
  if (/^data:image\/(png|jpeg|jpg|webp|gif|avif);base64,/i.test(val)) return val;
  if (/^(giet-logo\.webp|hero-convocation-[12]\.webp|favicon\.png)$/i.test(val)) return val;
  if (
    /^(images|assets|eventImages|donateImages|icons|videos images)\/[a-zA-Z0-9._\-\/ %]+\.(png|jpe?g|webp|gif|svg|avif)$/i.test(val) &&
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

const COMMON_WEAK_PASSWORDS = new Set([
  'password', 'password1', 'password123', 'pass1234', 'pass@123',
  '12345678', '123456789', '1234567890', 'qwerty123', 'qwerty1234',
  'admin123', 'admin1234', 'welcome123', 'letmein123', 'iloveyou1',
  'giet1234', 'giet@123', 'giet@alumni123', 'alumni123', 'alumni1234',
  'india1234', 'abc12345', 'Test@123', 'test1234'
].map(p => p.toLowerCase()));

/**
 * Validates new passwords consistently across signup, password change, and reset.
 */
export function validatePasswordStrength(password, context = {}) {
  const pwd = typeof password === 'string' ? password : '';
  if (!pwd || !pwd.trim()) {
    return { ok: false, error: 'Password cannot be empty.' };
  }
  if (pwd.length < 8) {
    return { ok: false, error: 'Password must be at least 8 characters long.' };
  }
  if (pwd.length > 128) {
    return { ok: false, error: 'Password must not exceed 128 characters.' };
  }
  if (!/[A-Z]/.test(pwd)) {
    return { ok: false, error: 'Password must include at least one uppercase letter (A-Z).' };
  }
  if (!/[a-z]/.test(pwd)) {
    return { ok: false, error: 'Password must include at least one lowercase letter (a-z).' };
  }
  if (!/[0-9]/.test(pwd)) {
    return { ok: false, error: 'Password must include at least one number (0-9).' };
  }

  const lower = pwd.toLowerCase();
  if (COMMON_WEAK_PASSWORDS.has(lower)) {
    return { ok: false, error: 'That password is too common. Choose a stronger combination.' };
  }

  const alumniId = sanitizeText(context.alumniId || context.rollNo, 80).toLowerCase();
  if (alumniId.length >= 4 && lower.includes(alumniId)) {
    return { ok: false, error: 'Password cannot contain your Alumni ID.' };
  }

  const emailLocal = sanitizeText(context.email, 200).toLowerCase().split('@')[0];
  if (emailLocal && emailLocal.length >= 4 && lower.includes(emailLocal)) {
    return { ok: false, error: 'Password cannot contain your email username.' };
  }

  return { ok: true };
}

/**
 * Computes SHA-256 hex digest for reset tokens and anonymized rate-limit/audit keys.
 */
export function hashTokenSha256(value) {
  return crypto.createHash('sha256').update(String(value ?? '')).digest('hex');
}

/**
 * Compares two strings in constant time without leaking length differences.
 */
export function constantTimeEqual(a, b) {
  const digestA = crypto.createHash('sha256').update(String(a ?? '')).digest();
  const digestB = crypto.createHash('sha256').update(String(b ?? '')).digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

/**
 * Runs fixed scrypt work on nonexistent lookups to flatten auth timing responses.
 */
export function runDummyPasswordCheck() {
  verifyPassword('__giet_timing_padding__', '00112233445566778899aabbccddeeff:' + '0'.repeat(128));
}

/**
 * Extracts canonical 10-digit/full phone strings from single or multi-number DB cells.
 */
export function extractPhoneCandidates(rawPhone) {
  const raw = sanitizeText(rawPhone, 200);
  if (!raw) return [];
  const candidates = new Set();
  const addDigits = (digits) => {
    if (digits.length >= 10 && digits.length <= 15) {
      candidates.add(digits);
      if (digits.length > 10) candidates.add(digits.slice(-10));
    }
  };

  for (const chunk of raw.split(/[,;/|&]+/)) {
    const chunkDigits = chunk.replace(/\D/g, '');
    if (chunkDigits.length >= 10 && chunkDigits.length <= 15) {
      addDigits(chunkDigits);
      continue;
    }
    if (chunkDigits.length > 15) {
      let acc = '';
      for (const word of chunk.trim().split(/\s+/)) {
        const wd = word.replace(/\D/g, '');
        if (!wd) continue;
        acc = acc ? (acc + wd) : wd;
        if (acc.length >= 10 && acc.length <= 15) {
          addDigits(acc);
          acc = '';
        } else if (acc.length > 15) {
          addDigits(wd);
          acc = '';
        }
      }
      if (acc.length >= 10 && acc.length <= 15) addDigits(acc);
    }
  }
  return Array.from(candidates);
}

/**
 * Normalizes user-supplied phone input for exact matching against stored private phones.
 */
export function normalizePhoneVariants(rawInput) {
  const digits = String(rawInput || '').replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 15) return [];
  const variants = new Set([digits]);
  if (digits.length === 11 && digits.startsWith('0')) {
    variants.add(digits.slice(1));
  } else if ((digits.length === 12 || digits.length === 13) && digits.startsWith('91')) {
    variants.add(digits.slice(-10));
  }
  return Array.from(variants);
}

/**
 * Enforces basic Same-Origin / CSRF checks on browser-initiated state-changing requests.
 */
export function verifySameOrigin(req) {
  const fetchSite = String(req.headers?.['sec-fetch-site'] || '').toLowerCase();
  if (fetchSite === 'cross-site') {
    return { ok: false, error: 'Cross-site request blocked for security.' };
  }
  const origin = req.headers?.origin;
  if (!origin) return { ok: true };

  const forwardedHost = String(req.headers?.['x-forwarded-host'] || '').split(',')[0].trim();
  const host = (forwardedHost || String(req.headers?.host || '')).toLowerCase();
  if (!host) return { ok: true };

  try {
    const parsedOrigin = new URL(origin);
    if (parsedOrigin.host.toLowerCase() !== host) {
      return { ok: false, error: 'Request origin mismatch.' };
    }
  } catch {
    return { ok: false, error: 'Invalid request origin header.' };
  }
  return { ok: true };
}

/**
 * Returns a privacy-preserving salted hash of the caller's IP address.
 */
export function hashClientIp(req) {
  const forwarded = String(req.headers?.['x-forwarded-for'] || '').split(',')[0].trim();
  const realIp = String(req.headers?.['x-real-ip'] || '').trim();
  const socketIp = String(req.socket?.remoteAddress || '').trim();
  const rawIp = forwarded || realIp || socketIp || 'unknown';
  return crypto
    .createHmac('sha256', getSessionSecret())
    .update(`ip:${rawIp}`)
    .digest('hex')
    .slice(0, 32);
}

/**
 * Checks whether a rate-limit bucket is currently in cooldown.
 */
export async function getRateLimitStatus(db, key) {
  const nowSec = Math.floor(Date.now() / 1000);
  try {
    const rs = await db.execute({
      sql: 'SELECT count, window_start, blocked_until FROM auth_rate_limits WHERE key = ? LIMIT 1',
      args: [key]
    });
    if (!rs.rows.length) return { blocked: false, retryAfterSec: 0, count: 0 };
    const row = rs.rows[0];
    const blockedUntil = Number(row.blocked_until || 0);
    if (blockedUntil > nowSec) {
      return { blocked: true, retryAfterSec: blockedUntil - nowSec, count: Number(row.count || 0) };
    }
    return { blocked: false, retryAfterSec: 0, count: Number(row.count || 0) };
  } catch {
    return { blocked: false, retryAfterSec: 0, count: 0 };
  }
}

/**
 * Advances a rate-limit bucket by 1 and computes lockout state from threshold.
 */
async function stepRateLimit(db, key, { maxAttempts = 5, windowSec = 900, blockSec = 900, blockOnEqual = true } = {}) {
  const nowSec = Math.floor(Date.now() / 1000);
  const rs = await db.execute({
    sql: 'SELECT count, window_start, blocked_until FROM auth_rate_limits WHERE key = ? LIMIT 1',
    args: [key]
  });

  let nextCount = 1;
  let nextWindowStart = nowSec;
  let nextBlockedUntil = 0;

  if (rs.rows.length) {
    const row = rs.rows[0];
    const windowStart = Number(row.window_start || 0);
    const blockedUntil = Number(row.blocked_until || 0);
    if (blockedUntil > nowSec) {
      return { blocked: true, retryAfterSec: blockedUntil - nowSec, remaining: 0 };
    }
    if (nowSec - windowStart <= windowSec && blockedUntil === 0) {
      nextCount = Number(row.count || 0) + 1;
      nextWindowStart = windowStart;
    }
  }

  const exceeded = blockOnEqual ? nextCount >= maxAttempts : nextCount > maxAttempts;
  if (exceeded) {
    nextBlockedUntil = nowSec + blockSec;
  }

  await db.execute({
    sql: `INSERT INTO auth_rate_limits (key, count, window_start, blocked_until)
          VALUES (?, ?, ?, ?)
          ON CONFLICT(key) DO UPDATE SET
            count = excluded.count,
            window_start = excluded.window_start,
            blocked_until = excluded.blocked_until`,
    args: [key, nextCount, nextWindowStart, nextBlockedUntil]
  });

  return {
    blocked: nextBlockedUntil > nowSec,
    retryAfterSec: nextBlockedUntil > nowSec ? nextBlockedUntil - nowSec : 0,
    remaining: Math.max(0, maxAttempts - nextCount)
  };
}

/**
 * Records a failed auth attempt and triggers temporary lockout once threshold is reached.
 */
export async function recordRateLimitFailure(db, key, opts = {}) {
  return stepRateLimit(db, key, { ...opts, blockOnEqual: true });
}

/**
 * Consumes a request slot for fixed-window throttling regardless of outcome.
 */
export async function consumeRateLimitSlot(db, key, opts = {}) {
  return stepRateLimit(db, key, { maxAttempts: 25, ...opts, blockOnEqual: false });
}

/**
 * Resets a rate-limit key upon successful verification or login.
 */
export async function clearRateLimit(db, key) {
  try {
    await db.execute({ sql: 'DELETE FROM auth_rate_limits WHERE key = ?', args: [key] });
  } catch {}
}

/**
 * Appends a structured security event into security_audit_logs.
 */
export async function logSecurityEvent(db, req, { uid = '', eventType, success = false, details = '' }) {
  try {
    const id = `sec-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
    const ipHash = hashClientIp(req);
    const ua = sanitizeText(req.headers?.['user-agent'], 200);
    await db.execute({
      sql: `INSERT INTO security_audit_logs (id, uid, event_type, success, ip_hash, user_agent, details, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [id, sanitizeText(uid, 120), sanitizeText(eventType, 60), Number(Boolean(success)), ipHash, ua, sanitizeText(details, 300), new Date().toISOString()]
    });
  } catch {}
}
