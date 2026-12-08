/**
 * ==========================================================================
 * VERCEL API: /api/auth
 * Actions: ?action=me | login | signup | logout | change-password
 * ==========================================================================
 */

import { getDb, ensureSchema, serializeAlumnus } from '../lib/db.mjs';
import {
  hashPassword,
  verifyPassword,
  getSession,
  setSessionCookie,
  clearSessionCookie,
  readJsonBody,
  sendJson,
  sanitizeText
} from '../lib/security.mjs';

export default async function handler(req, res) {
  const db = getDb();
  await ensureSchema(db);

  const url = new URL(req.url, 'http://localhost');
  const action = (url.searchParams.get('action') || '').toLowerCase();

  try {
    if (req.method === 'GET' && (action === 'me' || !action)) {
      const session = getSession(req);
      if (!session?.uid) {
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

    if (action === 'logout') {
      clearSessionCookie(res, req);
      return sendJson(res, 200, { ok: true });
    }

    const body = await readJsonBody(req);

    if (action === 'login') {
      const identifier = sanitizeText(body.identifier || body.email || body.rollNo, 200).toLowerCase();
      const password = String(body.password || '');

      if (!identifier || !password) {
        return sendJson(res, 400, { error: 'Please enter your Email or Roll/Registration No. and password.' });
      }

      const rs = await db.execute({
        sql: 'SELECT * FROM alumni WHERE LOWER(email) = ? OR LOWER(roll_no) = ? LIMIT 1',
        args: [identifier, identifier]
      });

      if (!rs.rows.length || !verifyPassword(password, rs.rows[0].password_hash)) {
        return sendJson(res, 401, { error: 'Invalid login ID or password. Check your college credentials and try again.' });
      }

      const row = rs.rows[0];
      const user = serializeAlumnus(row, { includePrivate: true });
      setSessionCookie(res, { uid: user.uid, isAdmin: user.isAdmin }, req);
      return sendJson(res, 200, { user });
    }

    if (action === 'signup') {
      const name = sanitizeText(body.name, 160);
      const email = sanitizeText(body.email, 200).toLowerCase();
      const rollNo = sanitizeText(body.rollNo, 80).toUpperCase();
      const gradYear = parseInt(body.gradYear, 10) || null;
      const degree = sanitizeText(body.degree, 120) || 'B.Tech';
      const branch = sanitizeText(body.branch, 120);
      const password = String(body.password || '');

      if (!name || (!email && !rollNo) || !password) {
        return sendJson(res, 400, { error: 'Full name, Email or Roll No., and password are required.' });
      }
      if (password.length < 6) {
        return sendJson(res, 400, { error: 'Password must be at least 6 characters.' });
      }

      if (email) {
        const dupEmail = await db.execute({ sql: 'SELECT uid FROM alumni WHERE LOWER(email) = ? LIMIT 1', args: [email] });
        if (dupEmail.rows.length) {
          return sendJson(res, 409, { error: 'An account with this email already exists. Try signing in.' });
        }
      }
      if (rollNo) {
        const dupRoll = await db.execute({ sql: 'SELECT uid FROM alumni WHERE LOWER(roll_no) = ? LIMIT 1', args: [rollNo.toLowerCase()] });
        if (dupRoll.rows.length) {
          return sendJson(res, 409, { error: 'An account with this Roll / Registration No. already exists.' });
        }
      }

      const uid = `alumni-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const now = new Date().toISOString();
      const passwordHash = hashPassword(password);

      await db.execute({
        sql: `INSERT INTO alumni (
          uid, roll_no, email, password_hash, name, grad_year, batch_label,
          degree, branch, verified, featured, is_admin, profile_complete,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 0, ?, ?)`,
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
      setSessionCookie(res, { uid: user.uid, isAdmin: user.isAdmin }, req);
      return sendJson(res, 201, { user });
    }

    if (action === 'change-password') {
      const session = getSession(req);
      if (!session?.uid) {
        return sendJson(res, 401, { error: 'Please sign in first.' });
      }
      const currentPassword = String(body.currentPassword || '');
      const newPassword = String(body.newPassword || '');
      if (newPassword.length < 6) {
        return sendJson(res, 400, { error: 'New password must be at least 6 characters long.' });
      }

      const rs = await db.execute({ sql: 'SELECT * FROM alumni WHERE uid = ? LIMIT 1', args: [session.uid] });
      if (!rs.rows.length) {
        return sendJson(res, 404, { error: 'Account not found.' });
      }
      if (!verifyPassword(currentPassword, rs.rows[0].password_hash)) {
        return sendJson(res, 401, { error: 'Current password is incorrect.' });
      }

      const newHash = hashPassword(newPassword);
      await db.execute({
        sql: 'UPDATE alumni SET password_hash = ?, updated_at = ? WHERE uid = ?',
        args: [newHash, new Date().toISOString(), session.uid]
      });

      return sendJson(res, 200, { ok: true, message: 'Password updated successfully.' });
    }

    return sendJson(res, 400, { error: 'Unknown auth action.' });
  } catch (err) {
    console.error('[/api/auth] Error:', err);
    return sendJson(res, 500, { error: err.message || 'Authentication service error.' });
  }
}
