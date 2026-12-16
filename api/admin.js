/**
 * ==========================================================================
 * VERCEL API: /api/admin
 * Role-Based Website Management Studio Endpoint:
 *   - super_admin: Full god-level access across all sections, departments,
 *     bulk imports, donations, subscribers, audit logs, and admin accounts.
 *   - dept_admin: Scoped to their assigned academic department for News,
 *     Events, Videos, Placements, Story Submissions, and dept alumni edits.
 *   - Regular alumni / unauthenticated: Blocked (401 / 403).
 * ==========================================================================
 */

import crypto from 'node:crypto';
import {
  getDb,
  ensureSchema,
  safeJsonParse,
  serializeAlumnus,
  serializeContentItem,
  serializeSubmission,
  serializeProjectSubmission
} from '../lib/db.mjs';
import { normalizeAcademicProgram } from '../lib/academic.mjs';
import {
  ROLE_SUPER_ADMIN,
  ROLE_DEPT_ADMIN,
  ADMIN_REMOVE_ONLY_SECTIONS,
  DEPT_ADMIN_SECTIONS,
  isSectionAllowedForRole,
  normalizeDepartmentKey,
  getDepartmentInfo,
  doesAlumnusMatchDepartment,
  buildDepartmentAlumniSqlFilter
} from '../lib/departments.mjs';
import { syncAlumniRowsToDb } from '../lib/sheet-sync.mjs';
import {
  guardAdminVerified,
  verifySameOrigin,
  hashPasswordAsync,
  validatePasswordStrength,
  logSecurityEvent,
  readJsonBody,
  sendJson,
  sanitizeText,
  sanitizeExternalUrl,
  sanitizeContentLink,
  sanitizeImageUrl
} from '../lib/security.mjs';

function normalizeStringArray(val) {
  if (Array.isArray(val)) return val.map(v => sanitizeText(v, 160)).filter(Boolean);
  if (typeof val === 'string') return val.split(',').map(v => sanitizeText(v, 160)).filter(Boolean);
  return [];
}

function serializeAdminAccount(row) {
  if (!row) return null;
  const role = String(row.role || 'alumni');
  const adminDept = role === ROLE_DEPT_ADMIN ? normalizeDepartmentKey(row.admin_dept) : '';
  const deptInfo = adminDept ? getDepartmentInfo(adminDept) : null;
  return {
    uid: row.uid,
    rollNo: row.roll_no || '',
    loginId: row.roll_no || row.uid,
    name: row.name || '',
    email: row.email || '',
    role,
    adminDept,
    deptName: role === ROLE_SUPER_ADMIN ? 'All Departments (Full Portal Access)' : (deptInfo?.name || adminDept || ''),
    deptBranches: deptInfo?.branches || [],
    isSystemAccount: Boolean(Number(row.is_system_account)),
    isActive: row.is_active === undefined || row.is_active === null ? true : Boolean(Number(row.is_active)),
    tokenVersion: Number(row.token_version || 1),
    createdAt: row.created_at || '',
    updatedAt: row.updated_at || ''
  };
}

function canDeptAdminAccessOwnedRow(row, adminDept, actorUid) {
  if (!row) return false;
  const rowDept = normalizeDepartmentKey(row.department || '');
  if (rowDept && rowDept === adminDept) return true;
  if (actorUid && row.created_by_uid && row.created_by_uid === actorUid) return true;
  return false;
}

export default async function handler(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const section = sanitizeText(url.searchParams.get('section') || 'overview', 80);

  try {
    const db = getDb();
    await ensureSchema(db);

    const guard = await guardAdminVerified(req, db);
    if (!guard.ok) {
      return sendJson(res, guard.status || 401, { error: guard.error || 'Unauthorized' });
    }

    if (req.method !== 'GET') {
      const originCheck = verifySameOrigin(req);
      if (!originCheck.ok) {
        return sendJson(res, 403, { error: originCheck.error });
      }
    }

    const actorUid = guard.session?.uid || '';
    const isSuperAdmin = guard.role === ROLE_SUPER_ADMIN;
    const adminDept = guard.adminDept || '';

    if (req.method === 'GET') {
      if (!isSectionAllowedForRole(section, guard.role)) {
        return sendJson(res, 403, { error: 'This section requires Super Admin privileges.' });
      }

      if (section === 'overview') {
        const actorPayload = {
          uid: actorUid,
          rollNo: guard.session?.rollNo || '',
          name: guard.session?.name || (isSuperAdmin ? 'Super Admin' : 'Department Admin'),
          role: guard.role,
          adminDept,
          deptName: isSuperAdmin ? 'Full Portal Access' : (getDepartmentInfo(adminDept)?.name || adminDept),
          deptShortLabel: isSuperAdmin ? 'All Departments' : (getDepartmentInfo(adminDept)?.shortLabel || adminDept),
          deptBranches: isSuperAdmin ? [] : (getDepartmentInfo(adminDept)?.branches || []),
          isSuperAdmin
        };

        if (isSuperAdmin) {
          const [alumCnt, pendingCnt, approvedCnt, projPendingCnt, contentCounts, pledgeCnt, subCnt, adminCnt, auditCnt] = await db.batch([
            { sql: 'SELECT COUNT(*) AS cnt FROM alumni WHERE COALESCE(is_system_account, 0) = 0', args: [] },
            { sql: "SELECT COUNT(*) AS cnt FROM submissions WHERE status = 'pending'", args: [] },
            { sql: "SELECT COUNT(*) AS cnt FROM submissions WHERE status = 'approved'", args: [] },
            { sql: "SELECT COUNT(*) AS cnt FROM project_submissions WHERE status = 'pending'", args: [] },
            { sql: 'SELECT section, COUNT(*) AS cnt FROM content_items GROUP BY section', args: [] },
            { sql: 'SELECT COUNT(*) AS cnt FROM donations', args: [] },
            { sql: 'SELECT COUNT(*) AS cnt FROM subscribers', args: [] },
            { sql: "SELECT COUNT(*) AS cnt FROM alumni WHERE COALESCE(is_system_account, 0) = 1 OR role IN ('super_admin', 'dept_admin')", args: [] },
            { sql: 'SELECT COUNT(*) AS cnt FROM security_audit_logs', args: [] }
          ], 'read');

          const sectionCounts = {};
          contentCounts.rows.forEach(r => { sectionCounts[r.section] = Number(r.cnt); });

          return sendJson(res, 200, {
            unlockedMode: guard.unlockedMode,
            actor: actorPayload,
            counts: {
              alumni: Number(alumCnt.rows[0]?.cnt || 0),
              pendingSubmissions: Number(pendingCnt.rows[0]?.cnt || 0),
              approvedSubmissions: Number(approvedCnt.rows[0]?.cnt || 0),
              pendingProjects: Number(projPendingCnt.rows[0]?.cnt || 0),
              donations: Number(pledgeCnt.rows[0]?.cnt || 0),
              subscribers: Number(subCnt.rows[0]?.cnt || 0),
              adminAccounts: Number(adminCnt.rows[0]?.cnt || 0),
              auditLogs: Number(auditCnt.rows[0]?.cnt || 0),
              sections: sectionCounts
            }
          });
        }

        // Department-scoped overview
        const deptFilterSql = buildDepartmentAlumniSqlFilter(adminDept);
        const [alumCnt, pendingCnt, approvedCnt, projPendingCnt, contentCounts] = await db.batch([
          { sql: `SELECT COUNT(*) AS cnt FROM alumni WHERE COALESCE(is_system_account, 0) = 0 AND (${deptFilterSql})`, args: [] },
          {
            sql: "SELECT COUNT(*) AS cnt FROM submissions WHERE status = 'pending' AND (UPPER(COALESCE(department,'')) = UPPER(?) OR (created_by_uid != '' AND created_by_uid = ?))",
            args: [adminDept, actorUid]
          },
          {
            sql: "SELECT COUNT(*) AS cnt FROM submissions WHERE status = 'approved' AND (UPPER(COALESCE(department,'')) = UPPER(?) OR (created_by_uid != '' AND created_by_uid = ?))",
            args: [adminDept, actorUid]
          },
          {
            sql: "SELECT COUNT(*) AS cnt FROM project_submissions WHERE status = 'pending' AND UPPER(COALESCE(department,'')) = UPPER(?)",
            args: [adminDept]
          },
          {
            sql: "SELECT section, COUNT(*) AS cnt FROM content_items WHERE (UPPER(COALESCE(department,'')) = UPPER(?) OR (created_by_uid != '' AND created_by_uid = ?)) GROUP BY section",
            args: [adminDept, actorUid]
          }
        ], 'read');

        const sectionCounts = {};
        contentCounts.rows.forEach(r => {
          if (DEPT_ADMIN_SECTIONS.has(r.section)) {
            sectionCounts[r.section] = Number(r.cnt);
          }
        });

        return sendJson(res, 200, {
          unlockedMode: false,
          actor: actorPayload,
          counts: {
            alumni: Number(alumCnt.rows[0]?.cnt || 0),
            pendingSubmissions: Number(pendingCnt.rows[0]?.cnt || 0),
            approvedSubmissions: Number(approvedCnt.rows[0]?.cnt || 0),
            pendingProjects: Number(projPendingCnt.rows[0]?.cnt || 0),
            sections: sectionCounts
          }
        });
      }

      if (section === 'alumni') {
        const q = (url.searchParams.get('q') || '').trim().toLowerCase();
        const deptFilterParam = isSuperAdmin ? normalizeDepartmentKey(url.searchParams.get('dept') || '') : '';
        const page = Math.max(1, parseInt(url.searchParams.get('page') || '1', 10) || 1);
        const limit = Math.min(100, Math.max(1, parseInt(url.searchParams.get('limit') || '40', 10) || 40));
        const offset = (page - 1) * limit;

        const conditions = ['COALESCE(is_system_account, 0) = 0'];
        const args = [];

        if (!isSuperAdmin) {
          conditions.push(`(${buildDepartmentAlumniSqlFilter(adminDept)})`);
        } else if (deptFilterParam) {
          conditions.push(`(${buildDepartmentAlumniSqlFilter(deptFilterParam)})`);
        }

        if (q) {
          const pattern = `%${q}%`;
          conditions.push(`(
            LOWER(COALESCE(name, '')) LIKE ? OR
            LOWER(COALESCE(roll_no, '')) LIKE ? OR
            LOWER(COALESCE(email, '')) LIKE ? OR
            LOWER(COALESCE(company, '')) LIKE ? OR
            LOWER(COALESCE(branch, '')) LIKE ? OR
            LOWER(COALESCE(degree, '')) LIKE ? OR
            LOWER(COALESCE(city, '')) LIKE ?
          )`);
          args.push(pattern, pattern, pattern, pattern, pattern, pattern, pattern);
        }

        const whereSql = `WHERE ${conditions.join(' AND ')}`;
        const [cntRs, listRs] = await db.batch([
          { sql: `SELECT COUNT(*) AS total FROM alumni ${whereSql}`, args },
          {
            sql: `SELECT * FROM alumni ${whereSql} ORDER BY featured DESC, profile_complete DESC, grad_year DESC, name ASC LIMIT ? OFFSET ?`,
            args: [...args, limit, offset]
          }
        ], 'read');

        const total = Number(cntRs.rows[0]?.total || 0);
        return sendJson(res, 200, {
          section,
          items: listRs.rows.map(r => serializeAlumnus(r, { includePrivate: true })),
          total,
          page,
          limit,
          totalPages: Math.max(1, Math.ceil(total / limit))
        });
      }

      if (section === 'submissions') {
        const status = sanitizeText(url.searchParams.get('status'), 40);
        const conditions = [];
        const args = [];
        if (status) {
          conditions.push('status = ?');
          args.push(status);
        }
        if (!isSuperAdmin) {
          conditions.push("(UPPER(COALESCE(department,'')) = UPPER(?) OR (created_by_uid != '' AND created_by_uid = ?))");
          args.push(adminDept, actorUid);
        }
        const whereSql = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
        const rs = await db.execute({
          sql: `SELECT * FROM submissions ${whereSql} ORDER BY created_at DESC`,
          args
        });
        return sendJson(res, 200, {
          section,
          items: rs.rows.map(serializeSubmission)
        });
      }

      if (section === 'project_submissions') {
        const status = sanitizeText(url.searchParams.get('status'), 40);
        const conditions = [];
        const args = [];
        if (status) {
          conditions.push('status = ?');
          args.push(status);
        }
        if (!isSuperAdmin) {
          conditions.push("UPPER(COALESCE(department,'')) = UPPER(?)");
          args.push(adminDept);
        }
        const whereSql = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
        const rs = await db.execute({
          sql: `SELECT * FROM project_submissions ${whereSql} ORDER BY CASE WHEN status = 'pending' THEN 0 WHEN status = 'approved' THEN 1 ELSE 2 END, created_at DESC`,
          args
        });
        return sendJson(res, 200, {
          section,
          items: rs.rows.map(serializeProjectSubmission)
        });
      }

      if (section === 'donations') {
        const rs = await db.execute({ sql: 'SELECT * FROM donations ORDER BY created_at DESC', args: [] });
        return sendJson(res, 200, {
          section,
          items: rs.rows.map(r => ({
            id: r.id,
            serial: r.serial,
            name: r.name,
            batch: r.batch,
            email: r.email,
            organization: r.organization,
            location: r.location,
            amount: Number(r.amount || 0),
            fund: r.fund,
            paymentMethod: r.payment_method,
            isAnonymous: Boolean(Number(r.is_anonymous)),
            verified: Boolean(Number(r.verified)),
            createdAt: r.created_at
          }))
        });
      }

      if (section === 'subscribers') {
        const rs = await db.execute({ sql: 'SELECT * FROM subscribers ORDER BY subscribed_at DESC', args: [] });
        return sendJson(res, 200, { section, items: rs.rows });
      }

      if (section === 'admin_accounts') {
        const rs = await db.execute({
          sql: `SELECT uid, roll_no, email, name, role, admin_dept, is_system_account, is_active, token_version, created_at, updated_at
                FROM alumni
                WHERE COALESCE(is_system_account, 0) = 1 OR role IN ('super_admin', 'dept_admin')
                ORDER BY CASE WHEN role = 'super_admin' THEN 0 ELSE 1 END, admin_dept ASC, name ASC`,
          args: []
        });
        return sendJson(res, 200, {
          section,
          items: rs.rows.map(serializeAdminAccount)
        });
      }

      if (section === 'audit_logs') {
        const rs = await db.execute({
          sql: `SELECT l.id, l.uid, l.event_type, l.success, l.details, l.user_agent, l.created_at,
                       COALESCE(a.roll_no, l.uid) AS actor_id, COALESCE(a.role, '') AS actor_role, COALESCE(a.admin_dept, '') AS actor_dept
                FROM security_audit_logs l
                LEFT JOIN alumni a ON a.uid = l.uid
                ORDER BY l.created_at DESC
                LIMIT 120`,
          args: []
        });
        return sendJson(res, 200, {
          section,
          items: rs.rows.map(r => ({
            id: r.id,
            uid: r.uid,
            actorId: r.actor_id || 'anonymous',
            actorRole: r.actor_role || '',
            actorDept: r.actor_dept || '',
            eventType: r.event_type,
            success: Boolean(Number(r.success)),
            details: r.details || '',
            userAgent: r.user_agent || '',
            createdAt: r.created_at || ''
          }))
        });
      }

      // Default: content_items for CMS section
      if (!isSuperAdmin) {
        const rs = await db.execute({
          sql: "SELECT * FROM content_items WHERE section = ? AND (UPPER(COALESCE(department,'')) = UPPER(?) OR (created_by_uid != '' AND created_by_uid = ?)) ORDER BY sort_order ASC, created_at DESC",
          args: [section, adminDept, actorUid]
        });
        return sendJson(res, 200, {
          section,
          items: rs.rows.map(serializeContentItem)
        });
      }

      const rs = await db.execute({
        sql: 'SELECT * FROM content_items WHERE section = ? ORDER BY sort_order ASC, created_at DESC',
        args: [section]
      });
      return sendJson(res, 200, {
        section,
        items: rs.rows.map(serializeContentItem)
      });
    }

    if (req.method === 'POST' || req.method === 'PUT') {
      const body = await readJsonBody(req, 5_000_000);
      const targetSection = sanitizeText(body.section || section, 80);

      if (!isSectionAllowedForRole(targetSection, guard.role)) {
        return sendJson(res, 403, { error: 'You do not have permission to modify this section.' });
      }
      if (ADMIN_REMOVE_ONLY_SECTIONS.has(targetSection)) {
        return sendJson(res, 403, {
          error: 'Super Admin and Department Admins have remove-only moderation access for this section; only alumni can add entries.'
        });
      }

      // 1. Bulk spreadsheet import (Super Admin only)
      if (targetSection === 'alumni' && body.action === 'bulk-import' && Array.isArray(body.rows)) {
        if (!isSuperAdmin) {
          return sendJson(res, 403, { error: 'Bulk spreadsheet import is restricted to the Super Admin.' });
        }
        if (body.replaceAll) {
          await db.execute({ sql: 'DELETE FROM alumni WHERE COALESCE(is_system_account, 0) = 0', args: [] });
        }

        const result = await syncAlumniRowsToDb(db, body.rows, {
          overwritePasswords: Boolean(body.overwritePasswords)
        });

        await logSecurityEvent(db, req, {
          uid: actorUid,
          eventType: 'admin_bulk_import',
          success: true,
          details: JSON.stringify({ replaceAll: Boolean(body.replaceAll), inserted: result.inserted, updated: result.updated })
        });

        return sendJson(res, 200, {
          ok: true,
          imported: result.inserted + result.updated,
          inserted: result.inserted,
          updated: result.updated,
          skippedUnchanged: result.skippedUnchanged
        });
      }

      // 2. Super Admin Department Accounts & Roles Manager
      if (targetSection === 'admin_accounts') {
        if (!isSuperAdmin) {
          return sendJson(res, 403, { error: 'Only the Super Admin can manage administrator accounts.' });
        }
        const now = new Date().toISOString();

        // Fast active/deactivate toggle
        if (body.action === 'toggle-active') {
          const targetUid = sanitizeText(body.uid, 120);
          if (!targetUid) return sendJson(res, 400, { error: 'Admin UID is required.' });
          if (actorUid && targetUid === actorUid) {
            return sendJson(res, 400, { error: 'You cannot deactivate your own active Super Admin account.' });
          }
          const rs = await db.execute({
            sql: "SELECT * FROM alumni WHERE uid = ? AND (COALESCE(is_system_account, 0) = 1 OR role IN ('super_admin', 'dept_admin')) LIMIT 1",
            args: [targetUid]
          });
          if (!rs.rows.length) return sendJson(res, 404, { error: 'Administrator account not found.' });
          const cur = rs.rows[0];
          if (String(cur.role) === ROLE_SUPER_ADMIN) {
            return sendJson(res, 403, { error: 'Primary Super Admin cannot be deactivated.' });
          }
          const nextActive = body.isActive !== undefined ? Number(Boolean(body.isActive)) : (Number(cur.is_active ?? 1) ? 0 : 1);
          const nextTv = Number(cur.token_version || 1) + 1;
          await db.execute({
            sql: 'UPDATE alumni SET is_active = ?, token_version = ?, updated_at = ? WHERE uid = ?',
            args: [nextActive, nextTv, now, targetUid]
          });
          await logSecurityEvent(db, req, {
            uid: actorUid,
            eventType: nextActive ? 'admin_account_activated' : 'admin_account_deactivated',
            success: true,
            details: `${cur.roll_no || targetUid}`
          });
          const updated = await db.execute({ sql: 'SELECT * FROM alumni WHERE uid = ? LIMIT 1', args: [targetUid] });
          return sendJson(res, 200, { item: serializeAdminAccount(updated.rows[0]) });
        }

        const existingUid = sanitizeText(body.uid, 120);
        const existingRs = existingUid
          ? await db.execute({
              sql: "SELECT * FROM alumni WHERE uid = ? AND (COALESCE(is_system_account, 0) = 1 OR role IN ('super_admin', 'dept_admin')) LIMIT 1",
              args: [existingUid]
            })
          : { rows: [] };
        const existing = existingRs.rows[0] || null;
        if (existingUid && !existing) {
          return sendJson(res, 404, { error: 'Administrator account not found.' });
        }

        const loginId = sanitizeText(body.loginId ?? body.rollNo ?? existing?.roll_no, 80).toUpperCase();
        const name = sanitizeText(body.name ?? existing?.name, 160);
        const email = body.email !== undefined ? (sanitizeText(body.email, 200).toLowerCase() || null) : (existing?.email || null);
        const requestedRole = existing?.role === ROLE_SUPER_ADMIN ? ROLE_SUPER_ADMIN : ROLE_DEPT_ADMIN;
        const nextDept = requestedRole === ROLE_SUPER_ADMIN
          ? ''
          : normalizeDepartmentKey(body.adminDept ?? existing?.admin_dept ?? '');

        if (!loginId || !name) {
          return sendJson(res, 400, { error: 'Admin Login ID and Display Name are required.' });
        }
        if (requestedRole === ROLE_DEPT_ADMIN && !nextDept) {
          return sendJson(res, 400, { error: 'Please choose a valid Academic Department for this Department Admin.' });
        }
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
          return sendJson(res, 400, { error: 'Enter a valid email address or leave blank.' });
        }

        const nextActive = existing?.role === ROLE_SUPER_ADMIN
          ? 1
          : Number(body.isActive !== undefined ? Boolean(body.isActive) : (existing?.is_active ?? 1));
        const rawNewPassword = String(body.password || '');

        if (!existing && !rawNewPassword) {
          return sendJson(res, 400, { error: 'An initial password is required when creating a new administrator account.' });
        }

        let passwordHash = existing?.password_hash || '';
        let nextTv = Number(existing?.token_version || 1);
        if (rawNewPassword) {
          const pwdCheck = validatePasswordStrength(rawNewPassword, { alumniId: loginId, name, email: email || '' });
          if (!pwdCheck.ok) {
            return sendJson(res, 400, { error: pwdCheck.error });
          }
          passwordHash = await hashPasswordAsync(rawNewPassword);
          if (existing) nextTv += 1;
        }
        if (existing && Number(existing.is_active ?? 1) !== nextActive) {
          nextTv += 1;
        }

        const uid = existing?.uid || `sys-admin-${loginId.toLowerCase().replace(/[^a-z0-9]/g, '-')}-${crypto.randomBytes(2).toString('hex')}`;

        // Duplicate roll_no / email guard
        const dupCheck = await db.execute({
          sql: 'SELECT uid FROM alumni WHERE uid != ? AND (LOWER(roll_no) = LOWER(?) OR (? IS NOT NULL AND LOWER(email) = LOWER(?))) LIMIT 1',
          args: [uid, loginId, email, email]
        });
        if (dupCheck.rows.length) {
          return sendJson(res, 409, { error: 'Another account already uses that Login ID or email address.' });
        }

        await db.execute({
          sql: `INSERT INTO alumni (
            uid, roll_no, email, password_hash, name, grad_year, batch_label,
            degree, branch, verified, featured, is_admin, role, admin_dept,
            is_system_account, is_active, profile_complete, token_version, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, NULL, '', '', '', 1, 0, 1, ?, ?, 1, ?, 0, ?, ?, ?)
          ON CONFLICT(uid) DO UPDATE SET
            roll_no = excluded.roll_no,
            email = excluded.email,
            password_hash = excluded.password_hash,
            name = excluded.name,
            is_admin = 1,
            role = excluded.role,
            admin_dept = excluded.admin_dept,
            is_system_account = 1,
            is_active = excluded.is_active,
            token_version = excluded.token_version,
            updated_at = excluded.updated_at`,
          args: [
            uid, loginId, email, passwordHash, name,
            requestedRole, nextDept, nextActive, nextTv,
            existing?.created_at || now, now
          ]
        });

        await logSecurityEvent(db, req, {
          uid: actorUid,
          eventType: existing ? (rawNewPassword ? 'admin_password_reset' : 'admin_account_updated') : 'admin_account_created',
          success: true,
          details: `${loginId} (${requestedRole}${nextDept ? ':' + nextDept : ''})`
        });

        const saved = await db.execute({ sql: 'SELECT * FROM alumni WHERE uid = ? LIMIT 1', args: [uid] });
        return sendJson(res, 200, { item: serializeAdminAccount(saved.rows[0]) });
      }

      // 3. Single Alumnus Add / Edit (Super Admin: any dept; Dept Admin: own mapped branches only, no admin role grants)
      if (targetSection === 'alumni') {
        const now = new Date().toISOString();
        const uid = sanitizeText(body.uid, 120) ||
          (body.rollNo ? `giet-${sanitizeText(body.rollNo, 80).toLowerCase().replace(/[^a-z0-9]/g, '')}` : `alumni-${Date.now()}`);
        const existing = await db.execute({ sql: 'SELECT * FROM alumni WHERE uid = ? LIMIT 1', args: [uid] });
        const cur = existing.rows[0] || null;

        if (cur && Number(cur.is_system_account) === 1) {
          return sendJson(res, 403, { error: 'Manage system admin logins in the Admin Accounts & Roles section.' });
        }

        if (!isSuperAdmin && cur && !doesAlumnusMatchDepartment(adminDept, cur.degree, cur.branch, cur.roll_no)) {
          return sendJson(res, 403, { error: 'Department Admins can only edit alumni belonging to their assigned department.' });
        }

        const name = sanitizeText(body.name ?? cur?.name, 160);
        if (!name) {
          return sendJson(res, 400, { error: 'Alumnus name is required.' });
        }

        const email = body.email !== undefined ? (sanitizeText(body.email, 200).toLowerCase() || null) : cur?.email;
        const rollNo = body.rollNo !== undefined ? (sanitizeText(body.rollNo, 80).toUpperCase() || null) : cur?.roll_no;
        if (!cur && rollNo && /^ADMIN-/i.test(rollNo)) {
          return sendJson(res, 400, { error: 'IDs starting with ADMIN- are reserved for system administrators.' });
        }

        const gradYear = body.gradYear !== undefined && body.gradYear !== ''
          ? (parseInt(body.gradYear, 10) || null)
          : (cur?.grad_year ?? null);

        const rawDeg = sanitizeText(body.degree ?? cur?.degree ?? '', 120);
        const rawBr = sanitizeText(body.branch ?? cur?.branch ?? '', 120);
        const acad = normalizeAcademicProgram(rawDeg, rawBr, rollNo);
        const finalDegree = acad.programme || rawDeg;
        const finalBranch = acad.programme ? acad.course : rawBr;

        if (!isSuperAdmin && !doesAlumnusMatchDepartment(adminDept, finalDegree, finalBranch, rollNo)) {
          return sendJson(res, 403, {
            error: `Alumni record must belong to ${getDepartmentInfo(adminDept)?.name || adminDept} branches.`
          });
        }

        const rawPwd = isSuperAdmin ? String(body.password || '') : (!cur ? String(body.password || '') : '');
        const passwordHash = rawPwd
          ? await hashPasswordAsync(rawPwd)
          : (cur?.password_hash || await hashPasswordAsync(rollNo || crypto.randomBytes(8).toString('hex')));
        const tokenVersion = rawPwd && cur ? (Number(cur.token_version || 1) + 1) : Number(cur?.token_version || 1);

        const featuredVal = body.featured !== undefined
          ? Number(Boolean(body.featured))
          : Number(cur?.featured ?? 0);

        const rowArgs = [
          uid,
          rollNo,
          email,
          passwordHash,
          name,
          gradYear,
          sanitizeText(body.batchLabel ?? cur?.batch_label ?? (gradYear ? String(gradYear) : ''), 40),
          finalDegree,
          finalBranch,
          Number(body.verified !== undefined ? Boolean(body.verified) : (cur?.verified ?? 1)),
          featuredVal,
          Number(cur?.is_admin ?? 0),
          cur?.role || 'alumni',
          cur?.admin_dept || '',
          Number(cur?.is_system_account ?? 0),
          Number(cur?.is_active ?? 1),
          Number(body.profileComplete !== undefined ? Boolean(body.profileComplete) : (cur?.profile_complete ?? 0)),
          tokenVersion,
          body.photoURL !== undefined ? sanitizeImageUrl(body.photoURL) : (cur?.photo_url || ''),
          sanitizeText(body.headline ?? cur?.headline ?? '', 240),
          sanitizeText(body.jobTitle ?? cur?.job_title ?? '', 160),
          sanitizeText(body.company ?? cur?.company ?? '', 160),
          sanitizeText(body.industry ?? cur?.industry ?? '', 120),
          sanitizeText(body.city ?? cur?.city ?? '', 120),
          sanitizeText(body.country ?? cur?.country ?? '', 120),
          sanitizeText(body.bio ?? cur?.bio ?? '', 2500),
          JSON.stringify(normalizeStringArray(body.skills ?? (cur ? safeJsonParse(cur.skills_json, []) : []))),
          JSON.stringify(normalizeStringArray(body.achievements ?? (cur ? safeJsonParse(cur.achievements_json, []) : []))),
          body.linkedin !== undefined ? sanitizeExternalUrl(body.linkedin) : (cur?.linkedin || ''),
          sanitizeText(body.phone ?? cur?.phone ?? '', 40),
          cur?.created_at || now,
          now
        ];

        await db.execute({
          sql: `INSERT INTO alumni (
            uid, roll_no, email, password_hash, name, grad_year, batch_label,
            degree, branch, verified, featured, is_admin, role, admin_dept,
            is_system_account, is_active, profile_complete, token_version,
            photo_url, headline, job_title, company, industry, city, country,
            bio, skills_json, achievements_json, linkedin, phone, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(uid) DO UPDATE SET
            roll_no = excluded.roll_no, email = excluded.email, password_hash = excluded.password_hash,
            name = excluded.name, grad_year = excluded.grad_year, batch_label = excluded.batch_label,
            degree = excluded.degree, branch = excluded.branch, verified = excluded.verified,
            featured = excluded.featured, profile_complete = excluded.profile_complete,
            token_version = excluded.token_version,
            photo_url = excluded.photo_url, headline = excluded.headline, job_title = excluded.job_title,
            company = excluded.company, industry = excluded.industry, city = excluded.city, country = excluded.country,
            bio = excluded.bio, skills_json = excluded.skills_json, achievements_json = excluded.achievements_json,
            linkedin = excluded.linkedin, phone = excluded.phone, updated_at = excluded.updated_at`,
          args: rowArgs
        });

        const saved = await db.execute({ sql: 'SELECT * FROM alumni WHERE uid = ? LIMIT 1', args: [uid] });
        return sendJson(res, 200, { item: serializeAlumnus(saved.rows[0], { includePrivate: true }) });
      }

      // 4. Submissions (Add / Edit / Approve / Reject)
      if (targetSection === 'submissions') {
        const id = sanitizeText(body.id, 120) || `story-${Date.now()}`;
        const existing = await db.execute({ sql: 'SELECT * FROM submissions WHERE id = ? LIMIT 1', args: [id] });
        const cur = existing.rows[0] || null;
        const now = new Date().toISOString();

        if (!isSuperAdmin && cur && !canDeptAdminAccessOwnedRow(cur, adminDept, actorUid)) {
          return sendJson(res, 403, { error: 'You can only moderate or edit stories within your assigned department.' });
        }

        const itemDept = isSuperAdmin
          ? normalizeDepartmentKey(body.department !== undefined ? body.department : (cur?.department || ''))
          : adminDept;
        const createdByUid = cur?.created_by_uid || actorUid;

        if (cur && body.status && Object.keys(body).length <= 3) {
          await db.execute({
            sql: 'UPDATE submissions SET status = ?, department = COALESCE(NULLIF(department, \'\'), ?), reviewed_at = ? WHERE id = ?',
            args: [sanitizeText(body.status, 40), itemDept, now, id]
          });
        } else {
          const title = sanitizeText(body.title ?? cur?.title, 240);
          if (!title) return sendJson(res, 400, { error: 'Story title is required.' });

          await db.execute({
            sql: `INSERT INTO submissions (
              id, title, category, excerpt, body, image_url, author_name, author_uid, author_role, department, created_by_uid, status, created_at, reviewed_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
              title = excluded.title, category = excluded.category, excerpt = excluded.excerpt,
              body = excluded.body, image_url = excluded.image_url, author_name = excluded.author_name,
              author_role = excluded.author_role, department = excluded.department,
              created_by_uid = COALESCE(NULLIF(submissions.created_by_uid, ''), excluded.created_by_uid),
              status = excluded.status, reviewed_at = excluded.reviewed_at`,
            args: [
              id,
              title,
              sanitizeText(body.category ?? cur?.category ?? 'Campus', 80),
              sanitizeText(body.excerpt ?? cur?.excerpt ?? '', 600),
              sanitizeText(body.body ?? cur?.body ?? '', 15000),
              sanitizeImageUrl(body.imageURL ?? body.image_url ?? cur?.image_url ?? 'images/news/giet-tejas-startup-odisha.webp'),
              sanitizeText(body.authorName ?? cur?.author_name ?? (isSuperAdmin ? 'GIET Alumni Cell' : `${adminDept} Department`), 140),
              sanitizeText(body.authorUid ?? cur?.author_uid ?? '', 120),
              sanitizeText(body.authorRole ?? cur?.author_role ?? (isSuperAdmin ? 'Editorial Board' : `${adminDept} Dept Admin`), 140),
              itemDept,
              createdByUid,
              sanitizeText(body.status ?? cur?.status ?? 'approved', 40),
              cur?.created_at || now,
              now
            ]
          });
        }

        const saved = await db.execute({ sql: 'SELECT * FROM submissions WHERE id = ? LIMIT 1', args: [id] });
        return sendJson(res, 200, { item: serializeSubmission(saved.rows[0]) });
      }

      // 4b. Public Student Projects Moderation Queue (`project_submissions`)
      if (targetSection === 'project_submissions') {
        const id = sanitizeText(body.id, 120) || `proj-${Date.now()}`;
        const existing = await db.execute({ sql: 'SELECT * FROM project_submissions WHERE id = ? LIMIT 1', args: [id] });
        const cur = existing.rows[0] || null;
        const now = new Date().toISOString();

        if (!isSuperAdmin && cur && normalizeDepartmentKey(cur.department || '') !== adminDept) {
          return sendJson(res, 403, { error: 'You can only moderate public student projects tagged to your assigned department.' });
        }

        const rawStatus = sanitizeText(body.status ?? cur?.status ?? 'approved', 40).toLowerCase();
        const nextStatus = ['pending', 'approved', 'rejected'].includes(rawStatus) ? rawStatus : 'approved';
        const itemDept = isSuperAdmin
          ? normalizeDepartmentKey(body.department !== undefined ? body.department : (cur?.department || ''))
          : adminDept;
        const reviewedAt = nextStatus === 'pending' ? null : (cur?.reviewed_at || now);

        if (cur && body.status && Object.keys(body).length <= 3) {
          await db.execute({
            sql: 'UPDATE project_submissions SET status = ?, department = COALESCE(NULLIF(department, \'\'), ?), reviewed_at = ? WHERE id = ?',
            args: [nextStatus, itemDept, reviewedAt, id]
          });
        } else {
          const title = sanitizeText(body.title ?? cur?.title, 220);
          if (!title) return sendJson(res, 400, { error: 'Project title is required.' });
          const category = sanitizeText(body.category ?? cur?.category ?? 'Innovation', 80);
          const badgeText = sanitizeText(body.badgeText ?? cur?.badge_text ?? category, 80);
          const organizerOrRole = sanitizeText(body.organizerOrRole ?? cur?.organizer_or_role ?? 'GIET Campus Innovator', 180);
          const fullBody = sanitizeText(body.body ?? cur?.body ?? body.description ?? cur?.description ?? '', 8000);
          const description = sanitizeText(body.description ?? cur?.description ?? fullBody, 500);
          const imageUrl = sanitizeImageUrl(body.imageURL ?? body.image_url ?? cur?.image_url ?? 'images/news/smart-bin-hackathon.webp');

          await db.execute({
            sql: `INSERT INTO project_submissions (
              id, title, badge_text, category, organizer_or_role, submitter_email,
              description, body, image_url, department, status, created_at, reviewed_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
              title = excluded.title,
              badge_text = excluded.badge_text,
              category = excluded.category,
              organizer_or_role = excluded.organizer_or_role,
              description = excluded.description,
              body = excluded.body,
              image_url = excluded.image_url,
              department = excluded.department,
              status = excluded.status,
              reviewed_at = excluded.reviewed_at`,
            args: [
              id, title, badgeText, category, organizerOrRole,
              sanitizeText(body.submitterEmail ?? cur?.submitter_email ?? '', 200),
              description, fullBody, imageUrl, itemDept, nextStatus,
              cur?.created_at || now, reviewedAt
            ]
          });
        }

        const saved = await db.execute({ sql: 'SELECT * FROM project_submissions WHERE id = ? LIMIT 1', args: [id] });
        return sendJson(res, 200, { item: serializeProjectSubmission(saved.rows[0]) });
      }

      // 5. Donations Verification (Super Admin only)
      if (targetSection === 'donations') {
        if (!isSuperAdmin) {
          return sendJson(res, 403, { error: 'Super Admin privileges are required for donations.' });
        }
        const id = sanitizeText(body.id, 120);
        if (!id) return sendJson(res, 400, { error: 'Donation id is required.' });
        await db.execute({
          sql: 'UPDATE donations SET verified = ? WHERE id = ?',
          args: [Number(Boolean(body.verified)), id]
        });
        return sendJson(res, 200, { ok: true });
      }

      // 6. Generic CMS Sections (`content_items`)
      const id = sanitizeText(body.id, 120) || `${targetSection}-${Date.now()}`;
      const existing = await db.execute({ sql: 'SELECT * FROM content_items WHERE id = ? LIMIT 1', args: [id] });
      const cur = existing.rows[0] || null;

      if (cur && cur.section !== targetSection) {
        return sendJson(res, 403, { error: 'Cross-section item modification is not allowed.' });
      }
      if (!isSuperAdmin && cur && !canDeptAdminAccessOwnedRow(cur, adminDept, actorUid)) {
        return sendJson(res, 403, { error: 'You can only modify content created by or tagged to your assigned department.' });
      }

      const now = new Date().toISOString();
      const itemDept = isSuperAdmin
        ? normalizeDepartmentKey(body.department !== undefined ? body.department : (cur?.department || ''))
        : adminDept;
      const createdByUid = cur?.created_by_uid || actorUid;

      const args = [
        id,
        targetSection,
        body.sortOrder !== undefined ? (parseInt(body.sortOrder, 10) || 0) : (Number(cur?.sort_order) || 100),
        sanitizeText(body.title ?? cur?.title ?? '', 280),
        sanitizeText(body.subtitle ?? cur?.subtitle ?? '', 280),
        sanitizeText(body.category ?? cur?.category ?? '', 100),
        sanitizeText(body.badgeText ?? cur?.badge_text ?? '', 120),
        sanitizeText(body.dateLabel ?? cur?.date_label ?? '', 80),
        sanitizeText(body.timeLabel ?? cur?.time_label ?? '', 120),
        sanitizeText(body.location ?? cur?.location ?? '', 160),
        sanitizeText(body.organizerOrRole ?? cur?.organizer_or_role ?? '', 200),
        sanitizeText(body.companyOrOrg ?? cur?.company_or_org ?? '', 200),
        sanitizeText(body.batchLabel ?? cur?.batch_label ?? '', 80),
        body.amountInr !== undefined ? (parseInt(body.amountInr, 10) || 0) : (Number(cur?.amount_inr) || 0),
        sanitizeText(body.description ?? cur?.description ?? '', 2000),
        sanitizeText(body.body ?? cur?.body ?? '', 15000),
        body.imageURL !== undefined ? sanitizeImageUrl(body.imageURL) : (cur?.image_url || ''),
        body.mediaUrl !== undefined ? sanitizeExternalUrl(body.mediaUrl) : (cur?.media_url || ''),
        sanitizeText(body.embedId ?? cur?.embed_id ?? '', 80),
        body.externalUrl !== undefined ? sanitizeContentLink(body.externalUrl) : (cur?.external_url || ''),
        sanitizeText(body.statusBadge ?? cur?.status_badge ?? '', 140),
        Number(body.verified !== undefined ? Boolean(body.verified) : (cur?.verified ?? 1)),
        itemDept,
        createdByUid,
        JSON.stringify(body.metadata !== undefined ? body.metadata : safeJsonParse(cur?.metadata_json, {})),
        cur?.created_at || now,
        now
      ];

      await db.execute({
        sql: `INSERT INTO content_items (
          id, section, sort_order, title, subtitle, category, badge_text,
          date_label, time_label, location, organizer_or_role, company_or_org,
          batch_label, amount_inr, description, body, image_url, media_url,
          embed_id, external_url, status_badge, verified, department, created_by_uid,
          metadata_json, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          sort_order = excluded.sort_order, title = excluded.title, subtitle = excluded.subtitle,
          category = excluded.category, badge_text = excluded.badge_text, date_label = excluded.date_label,
          time_label = excluded.time_label, location = excluded.location, organizer_or_role = excluded.organizer_or_role,
          company_or_org = excluded.company_or_org, batch_label = excluded.batch_label, amount_inr = excluded.amount_inr,
          description = excluded.description, body = excluded.body, image_url = excluded.image_url,
          media_url = excluded.media_url, embed_id = excluded.embed_id, external_url = excluded.external_url,
          status_badge = excluded.status_badge, verified = excluded.verified,
          department = excluded.department,
          created_by_uid = COALESCE(NULLIF(content_items.created_by_uid, ''), excluded.created_by_uid),
          metadata_json = excluded.metadata_json,
          updated_at = excluded.updated_at`,
        args
      });

      const saved = await db.execute({ sql: 'SELECT * FROM content_items WHERE id = ? LIMIT 1', args: [id] });
      return sendJson(res, 200, { item: serializeContentItem(saved.rows[0]) });
    }

    if (req.method === 'DELETE') {
      const id = sanitizeText(url.searchParams.get('id'), 120);
      const targetSection = sanitizeText(url.searchParams.get('section') || section, 80);

      if (!id) {
        return sendJson(res, 400, { error: 'Missing item id for deletion.' });
      }
      if (!isSectionAllowedForRole(targetSection, guard.role)) {
        return sendJson(res, 403, { error: 'You do not have permission to delete items in this section.' });
      }

      if (targetSection === 'alumni') {
        if (!isSuperAdmin) {
          return sendJson(res, 403, { error: 'Only the Super Admin can delete alumni directory records.' });
        }
        await db.execute({ sql: 'DELETE FROM alumni WHERE uid = ? AND COALESCE(is_system_account, 0) = 0', args: [id] });
      } else if (targetSection === 'admin_accounts') {
        if (!isSuperAdmin) {
          return sendJson(res, 403, { error: 'Only the Super Admin can delete administrator accounts.' });
        }
        if (actorUid && id === actorUid) {
          return sendJson(res, 400, { error: 'You cannot delete your own active Super Admin account.' });
        }
        const targetRs = await db.execute({
          sql: "SELECT uid, roll_no, role FROM alumni WHERE uid = ? AND (COALESCE(is_system_account, 0) = 1 OR role IN ('super_admin', 'dept_admin')) LIMIT 1",
          args: [id]
        });
        if (!targetRs.rows.length) {
          return sendJson(res, 404, { error: 'Administrator account not found.' });
        }
        if (String(targetRs.rows[0].role) === ROLE_SUPER_ADMIN) {
          return sendJson(res, 403, { error: 'The Super Admin account cannot be deleted.' });
        }
        await db.execute({ sql: "DELETE FROM alumni WHERE uid = ? AND role = 'dept_admin'", args: [id] });
        await logSecurityEvent(db, req, {
          uid: actorUid,
          eventType: 'admin_account_deleted',
          success: true,
          details: `${targetRs.rows[0].roll_no || id}`
        });
      } else if (targetSection === 'submissions') {
        const subRs = await db.execute({
          sql: 'SELECT id, department, created_by_uid FROM submissions WHERE id = ? LIMIT 1',
          args: [id]
        });
        if (!subRs.rows.length) {
          return sendJson(res, 404, { error: 'Submission not found.' });
        }
        if (!isSuperAdmin && !canDeptAdminAccessOwnedRow(subRs.rows[0], adminDept, actorUid)) {
          return sendJson(res, 403, { error: 'You can only delete stories belonging to your assigned department.' });
        }
        await db.execute({ sql: 'DELETE FROM submissions WHERE id = ?', args: [id] });
      } else if (targetSection === 'project_submissions') {
        const projRs = await db.execute({
          sql: 'SELECT id, department FROM project_submissions WHERE id = ? LIMIT 1',
          args: [id]
        });
        if (!projRs.rows.length) {
          return sendJson(res, 404, { error: 'Project submission not found.' });
        }
        if (!isSuperAdmin && normalizeDepartmentKey(projRs.rows[0].department || '') !== adminDept) {
          return sendJson(res, 403, { error: 'You can only delete project submissions tagged to your assigned department.' });
        }
        await db.execute({ sql: 'DELETE FROM project_submissions WHERE id = ?', args: [id] });
      } else if (targetSection === 'donations') {
        if (!isSuperAdmin) return sendJson(res, 403, { error: 'Super Admin required.' });
        await db.execute({ sql: 'DELETE FROM donations WHERE id = ?', args: [id] });
      } else if (targetSection === 'subscribers') {
        if (!isSuperAdmin) return sendJson(res, 403, { error: 'Super Admin required.' });
        await db.execute({ sql: 'DELETE FROM subscribers WHERE id = ?', args: [id] });
      } else if (targetSection === 'audit_logs') {
        return sendJson(res, 403, { error: 'Security audit logs are immutable.' });
      } else {
        const itemRs = await db.execute({
          sql: 'SELECT id, section, department, created_by_uid FROM content_items WHERE id = ? LIMIT 1',
          args: [id]
        });
        if (!itemRs.rows.length) {
          return sendJson(res, 404, { error: 'Content item not found.' });
        }
        if (itemRs.rows[0].section !== targetSection) {
          return sendJson(res, 403, { error: 'Cross-section deletion is not allowed.' });
        }
        if (!isSuperAdmin && !canDeptAdminAccessOwnedRow(itemRs.rows[0], adminDept, actorUid)) {
          return sendJson(res, 403, { error: 'You can only delete content belonging to your assigned department.' });
        }
        await db.execute({ sql: 'DELETE FROM content_items WHERE id = ? AND section = ?', args: [id, targetSection] });
      }

      return sendJson(res, 200, { ok: true, deletedId: id });
    }

    return sendJson(res, 405, { error: 'Method not allowed.' });
  } catch (err) {
    console.error('[/api/admin] Error:', err);
    return sendJson(res, err?.statusCode || 500, { error: err.message || 'Admin API error.' });
  }
}
