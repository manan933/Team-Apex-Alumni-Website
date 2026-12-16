/**
 * ==========================================================================
 * VERCEL API: /api/auth
 * Actions:
 *   GET  ?action=me
 *   POST ?action=login | signup | logout | change-password | forgot-verify | forgot-reset
 * ==========================================================================
 */

import crypto from 'node:crypto';
import { getDb, ensureSchema, serializeAlumnus, normalizeAccountRole } from '../lib/db.mjs';
import { extractGradYear } from '../lib/spreadsheet-mapper.mjs';
import { normalizeAcademicProgram } from '../lib/academic.mjs';
import { ROLE_ALUMNI, ROLE_DEPT_ADMIN, normalizeDepartmentKey } from '../lib/departments.mjs';
import {
  hashPasswordAsync,
  verifyPassword,
  getSession,
  getVerifiedSession,
  setSessionCookie,
  clearSessionCookie,
  readJsonBody,
  sendJson,
  sanitizeText,
  validatePasswordStrength,
  hashTokenSha256,
  constantTimeEqual,
  runDummyPasswordCheck,
  extractPhoneCandidates,
  normalizePhoneVariants,
  verifySameOrigin,
  hashClientIp,
  getRateLimitStatus,
  recordRateLimitFailure,
  consumeRateLimitSlot,
  clearRateLimit,
  logSecurityEvent
} from '../lib/security.mjs';

const RESET_TOKEN_TTL_MS = 10 * 60 * 1000; // 10 minutes
const UNIFIED_VERIFY_ERROR =
  'Details could not be verified. Check your Alumni ID, graduation year, and registered phone or email, or contact the GIET Alumni Cell.';

function formatRetryWait(retryAfterSec) {
  const sec = Math.max(1, Number(retryAfterSec || 0));
  if (sec < 60) return `${sec} second${sec === 1 ? '' : 's'}`;
  const mins = Math.ceil(sec / 60);
  return `${mins} minute${mins === 1 ? '' : 's'}`;
}

function sendRateLimited(res, retryAfterSec, prefix = 'Too many attempts.') {
  res.setHeader('Retry-After', String(Math.max(1, Number(retryAfterSec || 60))));
  return sendJson(res, 429, {
    error: `${prefix} Please try again in ${formatRetryWait(retryAfterSec)}.`,
    retryAfterSec: Math.max(1, Number(retryAfterSec || 60))
  });
}

function verifyPrivateContactMatch(row, contactInput) {
  const raw = sanitizeText(contactInput, 200);
  if (!raw) return { validSyntax: false, matched: false };

  if (raw.includes('@')) {
    const emailInput = raw.toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(emailInput)) {
      return { validSyntax: false, matched: false };
    }
    if (!row || Number(row.show_email) === 1) {
      return { validSyntax: true, matched: false, reason: row ? 'public_email_blocked' : 'no_row' };
    }
    const storedEmails = [row.email, row.personal_email]
      .map(v => sanitizeText(v, 200).toLowerCase())
      .filter(Boolean);
    const matched = storedEmails.some(stored => constantTimeEqual(stored, emailInput));
    return { validSyntax: true, matched, reason: matched ? 'email_match' : 'email_mismatch' };
  }

  const inputVariants = normalizePhoneVariants(raw);
  if (!inputVariants.length) {
    return { validSyntax: false, matched: false };
  }
  if (!row || Number(row.show_phone) === 1) {
    return { validSyntax: true, matched: false, reason: row ? 'public_phone_blocked' : 'no_row' };
  }
  const storedCandidates = extractPhoneCandidates(row.phone);
  let matched = false;
  for (const stored of storedCandidates) {
    for (const variant of inputVariants) {
      if (constantTimeEqual(stored, variant)) {
        matched = true;
      }
    }
  }
  return { validSyntax: true, matched, reason: matched ? 'phone_match' : 'phone_mismatch' };
}

async function clearAccountLockouts(db, ...identifiers) {
  const unique = new Set(
    identifiers.map(v => sanitizeText(v, 120).toLowerCase()).filter(Boolean)
  );
  for (const id of unique) {
    await clearRateLimit(db, `login:id:${id}`);
    await clearRateLimit(db, `forgot:id:${id}`);
  }
}

export default async function handler(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const action = (url.searchParams.get('action') || '').toLowerCase();

  try {
    const db = getDb();
    await ensureSchema(db);

    if (req.method === 'GET' && (action === 'me' || !action)) {
      const rawSession = getSession(req);
      if (!rawSession?.uid) {
        return sendJson(res, 200, { user: null });
      }
      const session = await getVerifiedSession(req, db);
      if (!session?.uid) {
        clearSessionCookie(res, req);
        return sendJson(res, 200, { user: null });
      }
      const rs = await db.execute({
        sql: 'SELECT * FROM alumni WHERE uid = ? LIMIT 1',
        args: [session.uid]
      });
      if (!rs.rows.length) {
        clearSessionCookie(res, req);
        return sendJson(res, 200, { user: null });
      }
      return sendJson(res, 200, {
        user: serializeAlumnus(rs.rows[0], { includePrivate: true })
      });
    }

    if (req.method !== 'POST') {
      return sendJson(res, 405, { error: 'Method not allowed.' });
    }

    const originCheck = verifySameOrigin(req);
    if (!originCheck.ok) {
      return sendJson(res, 403, { error: originCheck.error });
    }

    if (action === 'logout') {
      clearSessionCookie(res, req);
      return sendJson(res, 200, { ok: true });
    }

    const body = await readJsonBody(req);
    const ipHash = hashClientIp(req);

    if (action === 'login') {
      const alumniId = sanitizeText(body.alumniId || body.rollNo || body.identifier, 120).toLowerCase();
      const password = String(body.password || '');

      if (!alumniId || !password) {
        return sendJson(res, 400, { error: 'Please enter your Alumni ID and password.' });
      }
      if (password.length > 256) {
        return sendJson(res, 400, { error: 'Password exceeds maximum allowed length.' });
      }

      const [ipLimit, idLimit] = await Promise.all([
        getRateLimitStatus(db, `login:ip:${ipHash}`),
        getRateLimitStatus(db, `login:id:${alumniId}`)
      ]);
      if (idLimit.blocked) {
        return sendRateLimited(res, idLimit.retryAfterSec, 'Too many failed sign-in attempts for this Alumni ID.');
      }
      if (ipLimit.blocked) {
        return sendRateLimited(res, ipLimit.retryAfterSec, 'Too many failed sign-in attempts from this network.');
      }

      const rs = await db.execute({
        sql: 'SELECT * FROM alumni WHERE LOWER(roll_no) = ? OR LOWER(uid) = ? LIMIT 1',
        args: [alumniId, alumniId]
      });

      const row = rs.rows[0] || null;
      const passwordOk = row ? verifyPassword(password, row.password_hash) : (runDummyPasswordCheck(), false);

      if (!row || !passwordOk) {
        const [idFail, ipFail] = await Promise.all([
          recordRateLimitFailure(db, `login:id:${alumniId}`, { maxAttempts: 5, windowSec: 900, blockSec: 900 }),
          recordRateLimitFailure(db, `login:ip:${ipHash}`, { maxAttempts: 25, windowSec: 900, blockSec: 900 })
        ]);
        await logSecurityEvent(db, req, {
          uid: row?.uid || '',
          eventType: 'login_failed',
          success: false,
          details: row ? 'wrong_password' : 'unknown_id'
        });
        if (idFail.blocked) {
          return sendRateLimited(res, idFail.retryAfterSec, 'Too many failed sign-in attempts.');
        }
        if (ipFail.blocked) {
          return sendRateLimited(res, ipFail.retryAfterSec, 'Too many failed sign-in attempts.');
        }
        return sendJson(res, 401, { error: 'Invalid Alumni ID or password. Check your credentials and try again.' });
      }

      if (Number(row.is_active ?? 1) === 0) {
        await logSecurityEvent(db, req, {
          uid: row.uid,
          eventType: 'login_failed',
          success: false,
          details: 'account_deactivated'
        });
        return sendJson(res, 403, { error: 'This administrator account has been deactivated. Contact the Super Admin.' });
      }

      await clearAccountLockouts(db, alumniId, row.roll_no, row.uid);
      await logSecurityEvent(db, req, { uid: row.uid, eventType: 'login_success', success: true });

      const user = serializeAlumnus(row, { includePrivate: true });
      setSessionCookie(res, {
        uid: user.uid,
        isAdmin: user.isAdmin,
        role: user.role,
        adminDept: user.adminDept,
        tv: Number(row.token_version || 1)
      }, req);
      return sendJson(res, 200, { user });
    }

    if (action === 'signup') {
      const ipThrottle = await consumeRateLimitSlot(db, `signup:ip:${ipHash}`, {
        maxAttempts: 12,
        windowSec: 3600,
        blockSec: 1800
      });
      if (ipThrottle.blocked) {
        return sendRateLimited(res, ipThrottle.retryAfterSec, 'Too many registration requests.');
      }

      const name = sanitizeText(body.name, 160);
      const email = sanitizeText(body.email, 200).toLowerCase();
      const rollNo = sanitizeText(body.alumniId || body.rollNo, 80).toUpperCase();
      const gradYear = parseInt(body.gradYear, 10) || null;
      const rawDegree = sanitizeText(body.degree, 120) || '';
      const rawBranch = sanitizeText(body.branch, 120);
      const acad = normalizeAcademicProgram(rawDegree, rawBranch, rollNo);
      const degree = acad.programme || rawDegree || 'BTECH';
      const branch = acad.programme ? acad.course : rawBranch;
      const password = String(body.password || '');

      if (!name || !rollNo || !password) {
        return sendJson(res, 400, { error: 'Full name, Alumni ID, and password are required.' });
      }
      if (/^ADMIN-/i.test(rollNo)) {
        return sendJson(res, 400, { error: 'IDs starting with ADMIN- are reserved for university administrators.' });
      }
      if (gradYear && (gradYear < 1990 || gradYear > 2040)) {
        return sendJson(res, 400, { error: 'Please enter a valid graduation year.' });
      }
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
        return sendJson(res, 400, { error: 'Please enter a valid email address.' });
      }
      if (body.confirmPassword !== undefined && password !== String(body.confirmPassword)) {
        return sendJson(res, 400, { error: 'Passwords do not match.' });
      }

      const pwdCheck = validatePasswordStrength(password, { alumniId: rollNo, name, email });
      if (!pwdCheck.ok) {
        return sendJson(res, 400, { error: pwdCheck.error });
      }

      if (email) {
        const dupEmail = await db.execute({ sql: 'SELECT uid FROM alumni WHERE LOWER(email) = ? LIMIT 1', args: [email] });
        if (dupEmail.rows.length) {
          return sendJson(res, 409, { error: 'An account with this email already exists.' });
        }
      }
      const dupRoll = await db.execute({
        sql: 'SELECT uid FROM alumni WHERE LOWER(roll_no) = ? OR LOWER(uid) = ? LIMIT 1',
        args: [rollNo.toLowerCase(), rollNo.toLowerCase()]
      });
      if (dupRoll.rows.length) {
        return sendJson(res, 409, { error: 'This Alumni ID is already registered. Try signing in.' });
      }

      const uid = `alumni-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
      const now = new Date().toISOString();
      const passwordHash = await hashPasswordAsync(password);

      await db.execute({
        sql: `INSERT INTO alumni (
          uid, roll_no, email, password_hash, name, grad_year, batch_label,
          degree, branch, verified, featured, is_admin, role, admin_dept, is_system_account, is_active,
          profile_complete, token_version, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 'alumni', '', 0, 1, 0, 1, ?, ?)`,
        args: [
          uid,
          rollNo || null,
          email || null,
          passwordHash,
          name,
          gradYear,
          gradYear ? String(gradYear) : '',
          degree,
          branch,
          now,
          now
        ]
      });

      const created = await db.execute({ sql: 'SELECT * FROM alumni WHERE uid = ? LIMIT 1', args: [uid] });
      const user = serializeAlumnus(created.rows[0], { includePrivate: true });
      await logSecurityEvent(db, req, { uid: user.uid, eventType: 'signup_success', success: true });
      setSessionCookie(res, { uid: user.uid, isAdmin: false, role: ROLE_ALUMNI, adminDept: '', tv: 1 }, req);
      return sendJson(res, 201, { user });
    }

    if (action === 'forgot-verify') {
      const alumniId = sanitizeText(body.alumniId || body.rollNo, 120).toLowerCase();
      const gradYearRaw = sanitizeText(body.gradYear, 16);
      const gradYear = parseInt(gradYearRaw, 10);
      const contact = sanitizeText(body.contact, 200);

      if (!alumniId || !gradYearRaw || !contact) {
        return sendJson(res, 400, { error: 'Please enter your Alumni ID, graduation year, and registered phone or email.' });
      }
      if (!Number.isInteger(gradYear) || gradYear < 1990 || gradYear > 2040) {
        return sendJson(res, 400, { error: 'Enter a valid 4-digit graduation year (1990–2040).' });
      }

      const syntaxProbe = verifyPrivateContactMatch(null, contact);
      if (!syntaxProbe.validSyntax) {
        return sendJson(res, 400, { error: 'Enter a valid 10-digit mobile number or email address.' });
      }

      const [ipSlot, idLimit] = await Promise.all([
        consumeRateLimitSlot(db, `forgot:ip:${ipHash}`, { maxAttempts: 25, windowSec: 900, blockSec: 900 }),
        getRateLimitStatus(db, `forgot:id:${alumniId}`)
      ]);
      if (idLimit.blocked) {
        return sendRateLimited(res, idLimit.retryAfterSec, 'Too many verification attempts for this Alumni ID.');
      }
      if (ipSlot.blocked) {
        return sendRateLimited(res, ipSlot.retryAfterSec, 'Too many password reset attempts from this network.');
      }

      const rs = await db.execute({
        sql: 'SELECT * FROM alumni WHERE LOWER(roll_no) = ? OR LOWER(uid) = ? LIMIT 1',
        args: [alumniId, alumniId]
      });

      const row = rs.rows[0] || null;
      const isSystemOrAdmin = row && (Number(row.is_system_account) === 1 || normalizeAccountRole(row) !== ROLE_ALUMNI);
      const storedYear = row ? (Number(row.grad_year) || extractGradYear(row.batch_label)) : null;
      const yearMatches = Boolean(row && storedYear && storedYear === gradYear);
      const contactCheck = verifyPrivateContactMatch(isSystemOrAdmin ? null : row, contact);

      if (!row || isSystemOrAdmin || !yearMatches || !contactCheck.matched) {
        runDummyPasswordCheck();
        const failState = await recordRateLimitFailure(db, `forgot:id:${alumniId}`, {
          maxAttempts: 5,
          windowSec: 900,
          blockSec: 900
        });
        await logSecurityEvent(db, req, {
          uid: row?.uid || '',
          eventType: 'forgot_verify_failed',
          success: false,
          details: !row ? 'unknown_id' : (isSystemOrAdmin ? 'system_account_reset_blocked' : (!yearMatches ? 'year_mismatch' : contactCheck.reason))
        });
        if (failState.blocked) {
          return sendRateLimited(res, failState.retryAfterSec, 'Too many verification failures.');
        }
        return sendJson(res, 401, { error: UNIFIED_VERIFY_ERROR });
      }

      await clearRateLimit(db, `forgot:id:${alumniId}`);

      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const expiresAt = new Date(nowMs + RESET_TOKEN_TTL_MS).toISOString();
      const resetToken = crypto.randomBytes(32).toString('base64url');
      const tokenHash = hashTokenSha256(resetToken);
      const resetId = `rst-${nowMs}-${crypto.randomBytes(6).toString('hex')}`;

      await db.batch([
        { sql: 'UPDATE password_resets SET used_at = ? WHERE uid = ? AND used_at IS NULL', args: [nowIso, row.uid] },
        { sql: 'DELETE FROM password_resets WHERE expires_at < ?', args: [new Date(nowMs - 86400000).toISOString()] },
        {
          sql: `INSERT INTO password_resets (id, uid, token_hash, attempts, max_attempts, ip_hash, created_at, expires_at, used_at)
                VALUES (?, ?, ?, 0, 5, ?, ?, ?, NULL)`,
          args: [resetId, row.uid, tokenHash, ipHash, nowIso, expiresAt]
        }
      ], 'write');

      await logSecurityEvent(db, req, {
        uid: row.uid,
        eventType: 'forgot_verify_success',
        success: true,
        details: contactCheck.reason
      });

      return sendJson(res, 200, {
        ok: true,
        resetToken,
        expiresInSec: Math.floor(RESET_TOKEN_TTL_MS / 1000),
        alumniId: row.roll_no || row.uid,
        firstName: sanitizeText(String(row.name || '').split(/\s+/)[0], 60) || 'Alumnus'
      });
    }

    if (action === 'forgot-reset') {
      const ipThrottle = await getRateLimitStatus(db, `reset:ip:${ipHash}`);
      if (ipThrottle.blocked) {
        return sendRateLimited(res, ipThrottle.retryAfterSec, 'Too many password reset attempts.');
      }

      const resetToken = sanitizeText(body.resetToken, 200);
      const newPassword = String(body.newPassword || '');
      const confirmPassword = body.confirmPassword !== undefined ? String(body.confirmPassword) : '';

      if (!resetToken) {
        return sendJson(res, 400, { error: 'Password reset verification token is missing. Start from Step 1.' });
      }
      if (!newPassword || !confirmPassword) {
        return sendJson(res, 400, { error: 'Enter and confirm your new password.' });
      }
      if (newPassword !== confirmPassword) {
        return sendJson(res, 400, { error: 'New password and confirmation do not match.' });
      }

      const tokenHash = hashTokenSha256(resetToken);
      const rs = await db.execute({
        sql: `SELECT r.id AS reset_id, r.uid, r.attempts, r.max_attempts, r.expires_at, r.used_at,
                     a.roll_no, a.email, a.name, a.password_hash
              FROM password_resets r
              JOIN alumni a ON a.uid = r.uid
              WHERE r.token_hash = ?
              LIMIT 1`,
        args: [tokenHash]
      });

      const resetRow = rs.rows[0] || null;
      const nowIso = new Date().toISOString();

      if (
        !resetRow ||
        resetRow.used_at !== null ||
        String(resetRow.expires_at) <= nowIso ||
        Number(resetRow.attempts || 0) >= Number(resetRow.max_attempts || 5)
      ) {
        const fail = await recordRateLimitFailure(db, `reset:ip:${ipHash}`, {
          maxAttempts: 15,
          windowSec: 900,
          blockSec: 900
        });
        await logSecurityEvent(db, req, {
          uid: resetRow?.uid || '',
          eventType: 'password_reset_failed',
          success: false,
          details: !resetRow ? 'invalid_token' : (resetRow.used_at ? 'reused_token' : 'expired_or_locked')
        });
        if (fail.blocked) {
          return sendRateLimited(res, fail.retryAfterSec, 'Too many invalid reset attempts.');
        }
        return sendJson(res, 401, { error: 'Your reset session has expired or is invalid. Verify your identity again.' });
      }

      const pwdCheck = validatePasswordStrength(newPassword, {
        alumniId: resetRow.roll_no,
        name: resetRow.name,
        email: resetRow.email
      });
      if (!pwdCheck.ok) {
        await db.execute({
          sql: 'UPDATE password_resets SET attempts = attempts + 1 WHERE id = ?',
          args: [resetRow.reset_id]
        });
        return sendJson(res, 400, { error: pwdCheck.error });
      }

      if (verifyPassword(newPassword, resetRow.password_hash)) {
        await db.execute({
          sql: 'UPDATE password_resets SET attempts = attempts + 1 WHERE id = ?',
          args: [resetRow.reset_id]
        });
        return sendJson(res, 400, { error: 'Choose a new password different from your existing password.' });
      }

      const claim = await db.execute({
        sql: 'UPDATE password_resets SET used_at = ? WHERE id = ? AND used_at IS NULL',
        args: [nowIso, resetRow.reset_id]
      });
      if (!claim.rowsAffected) {
        return sendJson(res, 401, { error: 'This reset session was already used. Verify your identity again.' });
      }

      const newHash = await hashPasswordAsync(newPassword);
      await db.execute({
        sql: 'UPDATE alumni SET password_hash = ?, token_version = COALESCE(token_version, 1) + 1, updated_at = ? WHERE uid = ?',
        args: [newHash, nowIso, resetRow.uid]
      });

      clearSessionCookie(res, req);
      await clearAccountLockouts(db, resetRow.roll_no, resetRow.uid);
      await logSecurityEvent(db, req, {
        uid: resetRow.uid,
        eventType: 'password_reset_success',
        success: true
      });

      return sendJson(res, 200, {
        ok: true,
        alumniId: resetRow.roll_no || resetRow.uid,
        message: 'Password updated and saved securely. You can now sign in with your new password.'
      });
    }

    if (action === 'change-password') {
      const rawSession = getSession(req);
      const session = await getVerifiedSession(req, db);
      if (!session?.uid) {
        if (rawSession?.uid) clearSessionCookie(res, req);
        return sendJson(res, 401, { error: 'Please sign in first.' });
      }

      const limitStatus = await getRateLimitStatus(db, `chgpwd:uid:${session.uid}`);
      if (limitStatus.blocked) {
        return sendRateLimited(res, limitStatus.retryAfterSec, 'Too many failed password attempts.');
      }

      const currentPassword = String(body.currentPassword || '');
      const newPassword = String(body.newPassword || '');
      const confirmPassword = body.confirmPassword !== undefined ? String(body.confirmPassword) : null;

      if (!currentPassword || !newPassword) {
        return sendJson(res, 400, { error: 'Current password and new password are required.' });
      }
      if (confirmPassword !== null && newPassword !== confirmPassword) {
        return sendJson(res, 400, { error: 'New password and confirmation do not match.' });
      }

      const rs = await db.execute({ sql: 'SELECT * FROM alumni WHERE uid = ? LIMIT 1', args: [session.uid] });
      if (!rs.rows.length) {
        clearSessionCookie(res, req);
        return sendJson(res, 404, { error: 'Account not found.' });
      }
      const row = rs.rows[0];

      if (!verifyPassword(currentPassword, row.password_hash)) {
        const fail = await recordRateLimitFailure(db, `chgpwd:uid:${session.uid}`, {
          maxAttempts: 5,
          windowSec: 900,
          blockSec: 900
        });
        await logSecurityEvent(db, req, { uid: session.uid, eventType: 'password_change_failed', success: false });
        if (fail.blocked) {
          return sendRateLimited(res, fail.retryAfterSec, 'Too many incorrect current password attempts.');
        }
        return sendJson(res, 401, { error: 'Current password is incorrect.' });
      }

      const pwdCheck = validatePasswordStrength(newPassword, {
        alumniId: row.roll_no,
        name: row.name,
        email: row.email
      });
      if (!pwdCheck.ok) {
        return sendJson(res, 400, { error: pwdCheck.error });
      }

      if (verifyPassword(newPassword, row.password_hash)) {
        return sendJson(res, 400, { error: 'New password must be different from your current password.' });
      }

      const newHash = await hashPasswordAsync(newPassword);
      const nextTv = Number(row.token_version || 1) + 1;
      await db.execute({
        sql: 'UPDATE alumni SET password_hash = ?, token_version = ?, updated_at = ? WHERE uid = ?',
        args: [newHash, nextTv, new Date().toISOString(), session.uid]
      });

      await clearAccountLockouts(db, row.roll_no, row.uid);
      await clearRateLimit(db, `chgpwd:uid:${session.uid}`);
      await logSecurityEvent(db, req, { uid: session.uid, eventType: 'password_change_success', success: true });

      const actorRole = normalizeAccountRole(row);
      const actorDept = actorRole === ROLE_DEPT_ADMIN ? normalizeDepartmentKey(row.admin_dept) : '';
      setSessionCookie(res, {
        uid: row.uid,
        isAdmin: actorRole !== ROLE_ALUMNI,
        role: actorRole,
        adminDept: actorDept,
        tv: nextTv
      }, req);

      return sendJson(res, 200, {
        ok: true,
        message: 'Password updated successfully. Other active sessions have been signed out.'
      });
    }

    return sendJson(res, 400, { error: 'Unknown auth action.' });
  } catch (err) {
    console.error('[/api/auth] Error:', err);
    return sendJson(res, err?.statusCode || 500, { error: err.message || 'Authentication service error.' });
  }
}
