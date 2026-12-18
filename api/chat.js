/**
 * ==========================================================================
 * VERCEL API: /api/chat
 * Secure, Text-Only Department-Wise Group Chat Endpoint
 *   - Enforces verified session & DB token_version via getVerifiedSession
 *   - Strictly scopes Alumni & Dept Admins to their resolved/assigned dept
 *   - Allows Super Admin to switch, post, and moderate across all 13 depts
 *   - Text-only (rejects media/file payloads), XSS-safe, rate-limited (20/min)
 * ==========================================================================
 */

import crypto from 'node:crypto';
import { getDb, ensureSchema, serializeChatMessage } from '../lib/db.mjs';
import {
  DEPARTMENT_SPECS,
  ROLE_SUPER_ADMIN,
  ROLE_DEPT_ADMIN,
  ROLE_ALUMNI,
  normalizeDepartmentKey,
  getDepartmentInfo,
  resolveDepartmentForAlumnus
} from '../lib/departments.mjs';
import {
  getVerifiedSession,
  verifySameOrigin,
  hashClientIp,
  consumeRateLimitSlot,
  readJsonBody,
  sendJson,
  sanitizeText
} from '../lib/security.mjs';

const MAX_MESSAGE_LEN = 1000;
const CHAT_RATE_LIMIT = { maxAttempts: 20, windowSec: 60, blockSec: 60 };

function sanitizeChatMessage(raw, maxLen = MAX_MESSAGE_LEN) {
  if (raw === null || raw === undefined) return '';
  const cleaned = String(raw)
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return cleaned.slice(0, maxLen).trim();
}

function buildRoomMetadata(spec, messageCount = 0) {
  if (!spec) return null;
  return {
    key: spec.key,
    name: spec.name,
    shortLabel: spec.shortLabel,
    branches: spec.branches || [],
    messageCount: Number(messageCount || 0)
  };
}

function formatMessageForViewer(row, access) {
  const base = serializeChatMessage(row);
  if (!base) return null;
  const canDelete = Boolean(
    access.role === ROLE_SUPER_ADMIN ||
    (access.role === ROLE_DEPT_ADMIN && base.department === access.adminDept) ||
    base.senderUid === access.uid
  );
  return { ...base, canDelete };
}

async function resolveChatAccess(db, session, requestedDeptRaw = '') {
  const userRs = await db.execute({
    sql: `SELECT uid, roll_no, name, degree, branch, grad_year, photo_url,
                 COALESCE(role, 'alumni') AS role,
                 COALESCE(admin_dept, '') AS admin_dept
          FROM alumni WHERE uid = ? LIMIT 1`,
    args: [session.uid]
  });

  if (!userRs.rows.length) {
    return { ok: false, status: 401, error: 'Account record not found. Please sign in again.' };
  }

  const row = userRs.rows[0];
  const requestedText = sanitizeText(requestedDeptRaw, 40);
  const requestedKey = requestedText ? normalizeDepartmentKey(requestedText) : '';

  if (session.role === ROLE_SUPER_ADMIN) {
    if (requestedText && !requestedKey) {
      return { ok: false, status: 400, error: 'Unknown department chat room requested.' };
    }
    const activeDept = requestedKey || DEPARTMENT_SPECS[0].key;
    return {
      ok: true,
      uid: row.uid,
      role: ROLE_SUPER_ADMIN,
      adminDept: '',
      activeDept,
      userRow: row
    };
  }

  if (session.role === ROLE_DEPT_ADMIN) {
    const ownDept = normalizeDepartmentKey(session.adminDept || row.admin_dept || '');
    if (!ownDept) {
      return { ok: false, status: 403, error: 'Your Department Admin account has no assigned department.' };
    }
    if (requestedText && requestedKey !== ownDept) {
      return { ok: false, status: 403, error: 'Department Admins can only access their assigned department chat room.' };
    }
    return {
      ok: true,
      uid: row.uid,
      role: ROLE_DEPT_ADMIN,
      adminDept: ownDept,
      activeDept: ownDept,
      userRow: row
    };
  }

  // Regular Alumni: strictly scoped by academic degree/branch -> resolveDepartmentForAlumnus
  const resolvedDept = resolveDepartmentForAlumnus(row.degree || '', row.branch || '', row.roll_no || '');
  if (!resolvedDept) {
    return {
      ok: false,
      status: 403,
      code: 'UNMAPPED_DEPARTMENT',
      error: 'Your alumni profile does not have a mapped academic department yet. Please update your academic branch in My Profile or contact the Alumni Cell.'
    };
  }

  if (requestedText && requestedKey !== resolvedDept) {
    return { ok: false, status: 403, error: 'You can only read and post inside your own academic department chat room.' };
  }

  return {
    ok: true,
    uid: row.uid,
    role: ROLE_ALUMNI,
    adminDept: '',
    activeDept: resolvedDept,
    userRow: row
  };
}

async function resolveCursor(db, dept, rawCursor) {
  const token = sanitizeText(rawCursor, 120);
  if (!token) return null;

  const byId = await db.execute({
    sql: 'SELECT id, created_at FROM chat_messages WHERE id = ? AND department = ? LIMIT 1',
    args: [token, dept]
  });
  if (byId.rows.length) {
    return { id: byId.rows[0].id, createdAt: byId.rows[0].created_at, hasId: true };
  }

  if (!Number.isNaN(Date.parse(token))) {
    return { id: '', createdAt: token, hasId: false };
  }
  return null;
}

export default async function handler(req, res) {
  const url = new URL(req.url, 'http://localhost');

  try {
    const db = getDb();
    await ensureSchema(db);

    const session = await getVerifiedSession(req, db);
    if (!session?.uid) {
      return sendJson(res, 401, { error: 'Please sign in to access Department Chat.' });
    }

    if (req.method !== 'GET') {
      const originCheck = verifySameOrigin(req);
      if (!originCheck.ok) {
        return sendJson(res, 403, { error: originCheck.error });
      }
    }

    if (req.method === 'GET') {
      const requestedDept = sanitizeText(url.searchParams.get('dept'), 40);
      const access = await resolveChatAccess(db, session, requestedDept);
      if (!access.ok) {
        return sendJson(res, access.status || 403, {
          error: access.error,
          ...(access.code ? { code: access.code } : {})
        });
      }

      const limit = Math.min(100, Math.max(1, parseInt(url.searchParams.get('limit') || '50', 10) || 50));
      const afterRaw = sanitizeText(url.searchParams.get('after'), 120);
      const beforeRaw = sanitizeText(url.searchParams.get('before'), 120);

      const afterCursor = afterRaw ? await resolveCursor(db, access.activeDept, afterRaw) : null;
      const beforeCursor = (!afterCursor && beforeRaw) ? await resolveCursor(db, access.activeDept, beforeRaw) : null;

      let msgRows = [];
      let hasMore = false;
      let deletedIds = [];

      if (afterCursor) {
        const rs = afterCursor.hasId
          ? await db.execute({
              sql: `SELECT * FROM chat_messages
                    WHERE department = ? AND is_deleted = 0
                      AND (created_at > ? OR (created_at = ? AND id > ?))
                    ORDER BY created_at ASC, id ASC
                    LIMIT ?`,
              args: [access.activeDept, afterCursor.createdAt, afterCursor.createdAt, afterCursor.id, limit]
            })
          : await db.execute({
              sql: `SELECT * FROM chat_messages
                    WHERE department = ? AND is_deleted = 0 AND created_at > ?
                    ORDER BY created_at ASC, id ASC
                    LIMIT ?`,
              args: [access.activeDept, afterCursor.createdAt, limit]
            });
        msgRows = rs.rows;

        const delRs = await db.execute({
          sql: `SELECT id FROM chat_messages
                WHERE department = ? AND is_deleted = 1
                ORDER BY created_at DESC
                LIMIT 100`,
          args: [access.activeDept]
        });
        deletedIds = delRs.rows.map(r => r.id);
      } else if (beforeCursor) {
        const rs = beforeCursor.hasId
          ? await db.execute({
              sql: `SELECT * FROM chat_messages
                    WHERE department = ? AND is_deleted = 0
                      AND (created_at < ? OR (created_at = ? AND id < ?))
                    ORDER BY created_at DESC, id DESC
                    LIMIT ?`,
              args: [access.activeDept, beforeCursor.createdAt, beforeCursor.createdAt, beforeCursor.id, limit + 1]
            })
          : await db.execute({
              sql: `SELECT * FROM chat_messages
                    WHERE department = ? AND is_deleted = 0 AND created_at < ?
                    ORDER BY created_at DESC, id DESC
                    LIMIT ?`,
              args: [access.activeDept, beforeCursor.createdAt, limit + 1]
            });
        hasMore = rs.rows.length > limit;
        msgRows = rs.rows.slice(0, limit).reverse();
      } else {
        const rs = await db.execute({
          sql: `SELECT * FROM chat_messages
                WHERE department = ? AND is_deleted = 0
                ORDER BY created_at DESC, id DESC
                LIMIT ?`,
          args: [access.activeDept, limit + 1]
        });
        hasMore = rs.rows.length > limit;
        msgRows = rs.rows.slice(0, limit).reverse();
      }

      const activeSpec = getDepartmentInfo(access.activeDept);
      let rooms = [];
      let currentRoom = null;

      if (access.role === ROLE_SUPER_ADMIN) {
        const countRs = await db.execute({
          sql: 'SELECT department, COUNT(*) AS cnt FROM chat_messages WHERE is_deleted = 0 GROUP BY department',
          args: []
        });
        const countsMap = new Map();
        countRs.rows.forEach(r => countsMap.set(normalizeDepartmentKey(r.department), Number(r.cnt || 0)));
        rooms = DEPARTMENT_SPECS.map(spec => buildRoomMetadata(spec, countsMap.get(spec.key) || 0));
        currentRoom = rooms.find(r => r.key === access.activeDept) || buildRoomMetadata(activeSpec, 0);
      } else {
        const cntRs = await db.execute({
          sql: 'SELECT COUNT(*) AS cnt FROM chat_messages WHERE department = ? AND is_deleted = 0',
          args: [access.activeDept]
        });
        currentRoom = buildRoomMetadata(activeSpec, Number(cntRs.rows[0]?.cnt || 0));
        rooms = [currentRoom];
      }

      return sendJson(res, 200, {
        actor: {
          uid: access.uid,
          rollNo: access.userRow.roll_no || '',
          name: access.userRow.name || session.name || 'GIET Member',
          role: access.role,
          adminDept: access.adminDept,
          deptKey: access.activeDept,
          gradYear: access.userRow.grad_year ? Number(access.userRow.grad_year) : null,
          photoUrl: access.userRow.photo_url || ''
        },
        activeDept: access.activeDept,
        currentRoom,
        rooms,
        messages: msgRows.map(r => formatMessageForViewer(r, access)),
        deletedIds,
        hasMore
      });
    }

    if (req.method === 'POST') {
      const rl = await consumeRateLimitSlot(
        db,
        `chat-send:${session.uid}:${hashClientIp(req)}`,
        CHAT_RATE_LIMIT
      );
      if (rl.blocked) {
        res.setHeader('Retry-After', String(rl.retryAfterSec || 60));
        return sendJson(res, 429, {
          error: `You are sending messages too fast. Please wait ${rl.retryAfterSec || 60} seconds before posting again.`
        });
      }

      const body = await readJsonBody(req, 64_000);
      if (body.image || body.imageURL || body.file || body.attachment || body.mediaUrl) {
        return sendJson(res, 400, {
          error: 'Department Chat is strictly text-only. Images and file attachments are not permitted.'
        });
      }

      const requestedDept = sanitizeText(body.department ?? body.dept ?? url.searchParams.get('dept'), 40);
      const access = await resolveChatAccess(db, session, requestedDept);
      if (!access.ok) {
        return sendJson(res, access.status || 403, {
          error: access.error,
          ...(access.code ? { code: access.code } : {})
        });
      }

      const message = sanitizeChatMessage(body.message, MAX_MESSAGE_LEN);
      if (!message) {
        return sendJson(res, 400, { error: 'Please type a message before sending.' });
      }

      const id = `msg-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
      const createdAt = new Date().toISOString();
      const senderName = sanitizeText(access.userRow.name || session.name || 'GIET Member', 160);
      const senderRollNo = sanitizeText(access.userRow.roll_no || '', 80);
      const senderGradYear = access.role === ROLE_ALUMNI && access.userRow.grad_year
        ? (parseInt(access.userRow.grad_year, 10) || null)
        : null;
      const senderPhotoUrl = sanitizeText(access.userRow.photo_url || '', 1000);

      await db.execute({
        sql: `INSERT INTO chat_messages (
          id, department, sender_uid, sender_name, sender_roll_no, sender_role,
          sender_grad_year, sender_photo_url, message, is_deleted, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
        args: [
          id,
          access.activeDept,
          access.uid,
          senderName,
          senderRollNo,
          access.role,
          senderGradYear,
          senderPhotoUrl,
          message,
          createdAt
        ]
      });

      const saved = await db.execute({
        sql: 'SELECT * FROM chat_messages WHERE id = ? LIMIT 1',
        args: [id]
      });
      return sendJson(res, 201, {
        message: formatMessageForViewer(saved.rows[0], access)
      });
    }

    if (req.method === 'DELETE') {
      const id = sanitizeText(url.searchParams.get('id'), 120);
      if (!id) {
        return sendJson(res, 400, { error: 'Missing message id.' });
      }

      const access = await resolveChatAccess(db, session, '');
      if (!access.ok) {
        return sendJson(res, access.status || 403, { error: access.error });
      }

      const existing = await db.execute({
        sql: 'SELECT * FROM chat_messages WHERE id = ? AND is_deleted = 0 LIMIT 1',
        args: [id]
      });
      if (!existing.rows.length) {
        return sendJson(res, 404, { error: 'Message not found or already deleted.' });
      }

      const row = existing.rows[0];
      const msgDept = normalizeDepartmentKey(row.department || '');

      let canDelete = false;
      if (access.role === ROLE_SUPER_ADMIN) {
        canDelete = true;
      } else if (access.role === ROLE_DEPT_ADMIN) {
        canDelete = Boolean(access.adminDept && msgDept === access.adminDept);
      } else {
        canDelete = Boolean(row.sender_uid === access.uid && msgDept === access.activeDept);
      }

      if (!canDelete) {
        return sendJson(res, 403, { error: 'You do not have permission to delete this message.' });
      }

      await db.execute({
        sql: "UPDATE chat_messages SET is_deleted = 1, message = '' WHERE id = ?",
        args: [id]
      });

      return sendJson(res, 200, {
        ok: true,
        deletedId: id,
        department: msgDept
      });
    }

    return sendJson(res, 405, { error: 'Method not allowed.' });
  } catch (err) {
    if (err?.statusCode) {
      return sendJson(res, err.statusCode, { error: err.message });
    }
    console.error('[/api/chat] Error:', err);
    return sendJson(res, 500, { error: err.message || 'Chat API error.' });
  }
}
