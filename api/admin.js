/**
 * ==========================================================================
 * VERCEL API: /api/admin
 * Unified Management Studio endpoint controlling EVERY section of the site.
 * Passed through guardAdmin(req) — unlocked during setup per request.
 * ==========================================================================
 */

import {
  getDb,
  ensureSchema,
  safeJsonParse,
  serializeAlumnus,
  serializeContentItem,
  serializeSubmission
} from '../lib/db.mjs';
import {
  guardAdminVerified,
  verifySameOrigin,
  hashPassword,
  hashPasswordAsync,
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
    if (req.method === 'GET') {
      if (section === 'overview') {
        const [alumCnt, pendingCnt, approvedCnt, contentCounts, pledgeCnt, subCnt] = await db.batch([
          { sql: 'SELECT COUNT(*) AS cnt FROM alumni', args: [] },
          { sql: "SELECT COUNT(*) AS cnt FROM submissions WHERE status = 'pending'", args: [] },
          { sql: "SELECT COUNT(*) AS cnt FROM submissions WHERE status = 'approved'", args: [] },
          { sql: 'SELECT section, COUNT(*) AS cnt FROM content_items GROUP BY section', args: [] },
          { sql: 'SELECT COUNT(*) AS cnt FROM donations', args: [] },
          { sql: 'SELECT COUNT(*) AS cnt FROM subscribers', args: [] }
        ], 'read');

        const sectionCounts = {};
        contentCounts.rows.forEach(r => { sectionCounts[r.section] = Number(r.cnt); });

        return sendJson(res, 200, {
          unlockedMode: guard.unlockedMode,
          counts: {
            alumni: Number(alumCnt.rows[0]?.cnt || 0),
            pendingSubmissions: Number(pendingCnt.rows[0]?.cnt || 0),
            approvedSubmissions: Number(approvedCnt.rows[0]?.cnt || 0),
            donations: Number(pledgeCnt.rows[0]?.cnt || 0),
            subscribers: Number(subCnt.rows[0]?.cnt || 0),
            sections: sectionCounts
          }
        });
      }

      if (section === 'alumni') {
        const q = (url.searchParams.get('q') || '').trim().toLowerCase();
        const page = Math.max(1, parseInt(url.searchParams.get('page') || '1', 10) || 1);
        const limit = Math.min(100, Math.max(1, parseInt(url.searchParams.get('limit') || '40', 10) || 40));
        const offset = (page - 1) * limit;

        const args = [];
        let whereSql = '';
        if (q) {
          const pattern = `%${q}%`;
          whereSql = `WHERE (
            LOWER(COALESCE(name, '')) LIKE ? OR
            LOWER(COALESCE(roll_no, '')) LIKE ? OR
            LOWER(COALESCE(email, '')) LIKE ? OR
            LOWER(COALESCE(company, '')) LIKE ? OR
            LOWER(COALESCE(branch, '')) LIKE ? OR
            LOWER(COALESCE(degree, '')) LIKE ? OR
            LOWER(COALESCE(city, '')) LIKE ?
          )`;
          args.push(pattern, pattern, pattern, pattern, pattern, pattern, pattern);
        }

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
        const rs = status
          ? await db.execute({ sql: 'SELECT * FROM submissions WHERE status = ? ORDER BY created_at DESC', args: [status] })
          : await db.execute({ sql: 'SELECT * FROM submissions ORDER BY created_at DESC', args: [] });
        return sendJson(res, 200, {
          section,
          items: rs.rows.map(serializeSubmission)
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

      // Default: query content_items for the requested CMS section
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

      // 1. Bulk spreadsheet import from Admin UI
      if (targetSection === 'alumni' && body.action === 'bulk-import' && Array.isArray(body.rows)) {
        if (body.replaceAll) {
          await db.execute({ sql: 'DELETE FROM alumni', args: [] });
        }

        const now = new Date().toISOString();
        const deduped = [];
        const seenRolls = new Set();
        const seenEmails = new Set();

        for (let i = 0; i < body.rows.length; i++) {
          const r = body.rows[i];
          const name = sanitizeText(r.name, 160);
          if (!name) continue;
          let rollNo = sanitizeText(r.rollNo || r.roll_no, 80).toUpperCase() || null;
          if (rollNo && seenRolls.has(rollNo)) continue;
          if (rollNo) seenRolls.add(rollNo);

          let email = sanitizeText(r.email, 200).toLowerCase() || null;
          if (email && seenEmails.has(email)) email = null;
          if (email) seenEmails.add(email);

          const rawPwd = String(r.password || rollNo || 'giet@alumni123');
          const gradYear = r.gradYear ? parseInt(r.gradYear, 10) || null : null;
          const uid = sanitizeText(r.uid, 120) ||
            (rollNo ? `giet-${rollNo.toLowerCase().replace(/[^a-z0-9]/g, '')}` : `giet-${Date.now()}-${i}`);
          deduped.push({ r, name, rollNo, email, rawPwd, gradYear, uid });
        }

        const stmts = [];
        const overwriteFlag = Number(Boolean(body.overwritePasswords));
        for (let s = 0; s < deduped.length; s += 24) {
          const slice = deduped.slice(s, s + 24);
          const hashes = await Promise.all(slice.map(x => hashPasswordAsync(x.rawPwd)));
          slice.forEach((x, idx) => {
            const { r, name, rollNo, email, gradYear, uid } = x;
            const pwdHash = hashes[idx];
            const photoUrl = sanitizeImageUrl(r.photoURL || '');
            const company = sanitizeText(r.company, 160);
            const jobTitle = sanitizeText(r.jobTitle, 160);
            const bio = sanitizeText(r.bio, 2000);
            const linkedin = sanitizeExternalUrl(r.linkedin || '');
            const isComplete = Number(Boolean(photoUrl || (company && jobTitle) || bio || linkedin));

            stmts.push({
              sql: `INSERT INTO alumni (
                uid, roll_no, email, password_hash, name, grad_year, batch_label,
                degree, branch, verified, featured, is_admin, profile_complete,
                photo_url, headline, job_title, company, industry, city, country,
                bio, linkedin, phone, personal_email, extra_json, created_at, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
              ON CONFLICT(uid) DO UPDATE SET
                roll_no = COALESCE(excluded.roll_no, alumni.roll_no),
                email = COALESCE(excluded.email, alumni.email),
                password_hash = CASE
                  WHEN ? = 1 THEN excluded.password_hash
                  ELSE COALESCE(NULLIF(alumni.password_hash, ''), excluded.password_hash)
                END,
                name = excluded.name,
                grad_year = COALESCE(excluded.grad_year, alumni.grad_year),
                batch_label = COALESCE(NULLIF(excluded.batch_label, ''), alumni.batch_label),
                degree = COALESCE(NULLIF(excluded.degree, ''), alumni.degree),
                branch = COALESCE(NULLIF(excluded.branch, ''), alumni.branch),
                profile_complete = MAX(alumni.profile_complete, excluded.profile_complete),
                photo_url = COALESCE(NULLIF(excluded.photo_url, ''), alumni.photo_url),
                company = COALESCE(NULLIF(excluded.company, ''), alumni.company),
                job_title = COALESCE(NULLIF(excluded.job_title, ''), alumni.job_title),
                city = COALESCE(NULLIF(excluded.city, ''), alumni.city),
                phone = COALESCE(NULLIF(excluded.phone, ''), alumni.phone),
                extra_json = excluded.extra_json,
                updated_at = excluded.updated_at`,
              args: [
                uid, rollNo, email, pwdHash, name, gradYear,
                sanitizeText(r.batchLabel || (gradYear ? String(gradYear) : ''), 40),
                sanitizeText(r.degree, 120),
                sanitizeText(r.branch, 120),
                isComplete,
                photoUrl,
                sanitizeText(r.headline, 240),
                jobTitle,
                company,
                sanitizeText(r.industry, 120),
                sanitizeText(r.city, 120),
                sanitizeText(r.country, 120),
                bio,
                linkedin,
                sanitizeText(r.phone, 40),
                sanitizeText(r.personalEmail || '', 200),
                JSON.stringify(r.extra && typeof r.extra === 'object' ? r.extra : {}),
                now,
                now,
                overwriteFlag
              ]
            });
          });
        }

        for (let start = 0; start < stmts.length; start += 150) {
          await db.batch(stmts.slice(start, start + 150), 'write');
        }

        return sendJson(res, 200, { ok: true, imported: stmts.length });
      }

      // 2. Single Alumnus Add / Edit
      if (targetSection === 'alumni') {
        const now = new Date().toISOString();
        const uid = sanitizeText(body.uid, 120) ||
          (body.rollNo ? `giet-${sanitizeText(body.rollNo, 80).toLowerCase().replace(/[^a-z0-9]/g, '')}` : `alumni-${Date.now()}`);
        const existing = await db.execute({ sql: 'SELECT * FROM alumni WHERE uid = ? LIMIT 1', args: [uid] });

        const name = sanitizeText(body.name, 160);
        if (!name && !existing.rows.length) {
          return sendJson(res, 400, { error: 'Alumnus name is required.' });
        }

        const email = body.email !== undefined ? (sanitizeText(body.email, 200).toLowerCase() || null) : existing.rows[0]?.email;
        const rollNo = body.rollNo !== undefined ? (sanitizeText(body.rollNo, 80).toUpperCase() || null) : existing.rows[0]?.roll_no;
        const rawPwd = String(body.password || '');
        const passwordHash = rawPwd
          ? hashPassword(rawPwd)
          : (existing.rows[0]?.password_hash || hashPassword(rollNo || 'giet@alumni123'));

        const gradYear = body.gradYear !== undefined && body.gradYear !== ''
          ? (parseInt(body.gradYear, 10) || null)
          : (existing.rows[0]?.grad_year ?? null);

        const rowArgs = [
          uid,
          rollNo,
          email,
          passwordHash,
          name || existing.rows[0].name,
          gradYear,
          sanitizeText(body.batchLabel ?? existing.rows[0]?.batch_label ?? (gradYear ? String(gradYear) : ''), 40),
          sanitizeText(body.degree ?? existing.rows[0]?.degree ?? '', 120),
          sanitizeText(body.branch ?? existing.rows[0]?.branch ?? '', 120),
          Number(body.verified !== undefined ? Boolean(body.verified) : (existing.rows[0]?.verified ?? 1)),
          Number(body.featured !== undefined ? Boolean(body.featured) : (existing.rows[0]?.featured ?? 0)),
          Number(body.isAdmin !== undefined ? Boolean(body.isAdmin) : (existing.rows[0]?.is_admin ?? 0)),
          Number(body.profileComplete !== undefined ? Boolean(body.profileComplete) : (existing.rows[0]?.profile_complete ?? 0)),
          body.photoURL !== undefined ? sanitizeImageUrl(body.photoURL) : (existing.rows[0]?.photo_url || ''),
          sanitizeText(body.headline ?? existing.rows[0]?.headline ?? '', 240),
          sanitizeText(body.jobTitle ?? existing.rows[0]?.job_title ?? '', 160),
          sanitizeText(body.company ?? existing.rows[0]?.company ?? '', 160),
          sanitizeText(body.industry ?? existing.rows[0]?.industry ?? '', 120),
          sanitizeText(body.city ?? existing.rows[0]?.city ?? '', 120),
          sanitizeText(body.country ?? existing.rows[0]?.country ?? '', 120),
          sanitizeText(body.bio ?? existing.rows[0]?.bio ?? '', 2500),
          JSON.stringify(normalizeStringArray(body.skills ?? (existing.rows[0] ? safeJsonParse(existing.rows[0].skills_json, []) : []))),
          JSON.stringify(normalizeStringArray(body.achievements ?? (existing.rows[0] ? safeJsonParse(existing.rows[0].achievements_json, []) : []))),
          body.linkedin !== undefined ? sanitizeExternalUrl(body.linkedin) : (existing.rows[0]?.linkedin || ''),
          sanitizeText(body.phone ?? existing.rows[0]?.phone ?? '', 40),
          existing.rows[0]?.created_at || now,
          now
        ];

        await db.execute({
          sql: `INSERT INTO alumni (
            uid, roll_no, email, password_hash, name, grad_year, batch_label,
            degree, branch, verified, featured, is_admin, profile_complete,
            photo_url, headline, job_title, company, industry, city, country,
            bio, skills_json, achievements_json, linkedin, phone, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(uid) DO UPDATE SET
            roll_no = excluded.roll_no, email = excluded.email, password_hash = excluded.password_hash,
            name = excluded.name, grad_year = excluded.grad_year, batch_label = excluded.batch_label,
            degree = excluded.degree, branch = excluded.branch, verified = excluded.verified,
            featured = excluded.featured, is_admin = excluded.is_admin, profile_complete = excluded.profile_complete,
            photo_url = excluded.photo_url, headline = excluded.headline, job_title = excluded.job_title,
            company = excluded.company, industry = excluded.industry, city = excluded.city, country = excluded.country,
            bio = excluded.bio, skills_json = excluded.skills_json, achievements_json = excluded.achievements_json,
            linkedin = excluded.linkedin, phone = excluded.phone, updated_at = excluded.updated_at`,
          args: rowArgs
        });

        const saved = await db.execute({ sql: 'SELECT * FROM alumni WHERE uid = ? LIMIT 1', args: [uid] });
        return sendJson(res, 200, { item: serializeAlumnus(saved.rows[0], { includePrivate: true }) });
      }

      // 3. Submissions (Add / Edit / Approve / Reject)
      if (targetSection === 'submissions') {
        const id = sanitizeText(body.id, 120) || `story-${Date.now()}`;
        const existing = await db.execute({ sql: 'SELECT * FROM submissions WHERE id = ? LIMIT 1', args: [id] });
        const now = new Date().toISOString();

        if (existing.rows.length && body.status && Object.keys(body).length <= 3) {
          await db.execute({
            sql: 'UPDATE submissions SET status = ?, reviewed_at = ? WHERE id = ?',
            args: [sanitizeText(body.status, 40), now, id]
          });
        } else {
          const title = sanitizeText(body.title ?? existing.rows[0]?.title, 240);
          if (!title) return sendJson(res, 400, { error: 'Story title is required.' });

          await db.execute({
            sql: `INSERT INTO submissions (
              id, title, category, excerpt, body, image_url, author_name, author_uid, author_role, status, created_at, reviewed_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
              title = excluded.title, category = excluded.category, excerpt = excluded.excerpt,
              body = excluded.body, image_url = excluded.image_url, author_name = excluded.author_name,
              author_role = excluded.author_role, status = excluded.status, reviewed_at = excluded.reviewed_at`,
            args: [
              id,
              title,
              sanitizeText(body.category ?? existing.rows[0]?.category ?? 'Campus', 80),
              sanitizeText(body.excerpt ?? existing.rows[0]?.excerpt ?? '', 600),
              sanitizeText(body.body ?? existing.rows[0]?.body ?? '', 15000),
              sanitizeImageUrl(body.imageURL ?? body.image_url ?? existing.rows[0]?.image_url ?? 'images/news/giet-tejas-startup-odisha.webp'),
              sanitizeText(body.authorName ?? existing.rows[0]?.author_name ?? 'GIET Alumni Cell', 140),
              sanitizeText(body.authorUid ?? existing.rows[0]?.author_uid ?? '', 120),
              sanitizeText(body.authorRole ?? existing.rows[0]?.author_role ?? 'Editorial Board', 140),
              sanitizeText(body.status ?? existing.rows[0]?.status ?? 'approved', 40),
              existing.rows[0]?.created_at || now,
              now
            ]
          });
        }

        const saved = await db.execute({ sql: 'SELECT * FROM submissions WHERE id = ? LIMIT 1', args: [id] });
        return sendJson(res, 200, { item: serializeSubmission(saved.rows[0]) });
      }

      // 4. Donations Verification / Update
      if (targetSection === 'donations') {
        const id = sanitizeText(body.id, 120);
        if (!id) return sendJson(res, 400, { error: 'Donation id is required.' });
        await db.execute({
          sql: 'UPDATE donations SET verified = ? WHERE id = ?',
          args: [Number(Boolean(body.verified)), id]
        });
        return sendJson(res, 200, { ok: true });
      }

      // 5. Generic CMS Sections (`content_items`)
      const id = sanitizeText(body.id, 120) || `${targetSection}-${Date.now()}`;
      const existing = await db.execute({ sql: 'SELECT * FROM content_items WHERE id = ? LIMIT 1', args: [id] });
      const cur = existing.rows[0] || {};
      const now = new Date().toISOString();

      const args = [
        id,
        targetSection,
        body.sortOrder !== undefined ? (parseInt(body.sortOrder, 10) || 0) : (Number(cur.sort_order) || 100),
        sanitizeText(body.title ?? cur.title ?? '', 280),
        sanitizeText(body.subtitle ?? cur.subtitle ?? '', 280),
        sanitizeText(body.category ?? cur.category ?? '', 100),
        sanitizeText(body.badgeText ?? cur.badge_text ?? '', 120),
        sanitizeText(body.dateLabel ?? cur.date_label ?? '', 80),
        sanitizeText(body.timeLabel ?? cur.time_label ?? '', 120),
        sanitizeText(body.location ?? cur.location ?? '', 160),
        sanitizeText(body.organizerOrRole ?? cur.organizer_or_role ?? '', 200),
        sanitizeText(body.companyOrOrg ?? cur.company_or_org ?? '', 200),
        sanitizeText(body.batchLabel ?? cur.batch_label ?? '', 80),
        body.amountInr !== undefined ? (parseInt(body.amountInr, 10) || 0) : (Number(cur.amount_inr) || 0),
        sanitizeText(body.description ?? cur.description ?? '', 2000),
        sanitizeText(body.body ?? cur.body ?? '', 15000),
        body.imageURL !== undefined ? sanitizeImageUrl(body.imageURL) : (cur.image_url || ''),
        body.mediaUrl !== undefined ? sanitizeExternalUrl(body.mediaUrl) : (cur.media_url || ''),
        sanitizeText(body.embedId ?? cur.embed_id ?? '', 80),
        body.externalUrl !== undefined ? sanitizeContentLink(body.externalUrl) : (cur.external_url || ''),
        sanitizeText(body.statusBadge ?? cur.status_badge ?? '', 140),
        Number(body.verified !== undefined ? Boolean(body.verified) : (cur.verified ?? 1)),
        JSON.stringify(body.metadata !== undefined ? body.metadata : safeJsonParse(cur.metadata_json, {})),
        cur.created_at || now,
        now
      ];

      await db.execute({
        sql: `INSERT INTO content_items (
          id, section, sort_order, title, subtitle, category, badge_text,
          date_label, time_label, location, organizer_or_role, company_or_org,
          batch_label, amount_inr, description, body, image_url, media_url,
          embed_id, external_url, status_badge, verified, metadata_json, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          sort_order = excluded.sort_order, title = excluded.title, subtitle = excluded.subtitle,
          category = excluded.category, badge_text = excluded.badge_text, date_label = excluded.date_label,
          time_label = excluded.time_label, location = excluded.location, organizer_or_role = excluded.organizer_or_role,
          company_or_org = excluded.company_or_org, batch_label = excluded.batch_label, amount_inr = excluded.amount_inr,
          description = excluded.description, body = excluded.body, image_url = excluded.image_url,
          media_url = excluded.media_url, embed_id = excluded.embed_id, external_url = excluded.external_url,
          status_badge = excluded.status_badge, verified = excluded.verified, metadata_json = excluded.metadata_json,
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

      if (targetSection === 'alumni') {
        await db.execute({ sql: 'DELETE FROM alumni WHERE uid = ?', args: [id] });
      } else if (targetSection === 'submissions') {
        await db.execute({ sql: 'DELETE FROM submissions WHERE id = ?', args: [id] });
      } else if (targetSection === 'donations') {
        await db.execute({ sql: 'DELETE FROM donations WHERE id = ?', args: [id] });
      } else if (targetSection === 'subscribers') {
        await db.execute({ sql: 'DELETE FROM subscribers WHERE id = ?', args: [id] });
      } else {
        await db.execute({ sql: 'DELETE FROM content_items WHERE id = ?', args: [id] });
      }

      return sendJson(res, 200, { ok: true, deletedId: id });
    }

    return sendJson(res, 405, { error: 'Method not allowed.' });
  } catch (err) {
    console.error('[/api/admin] Error:', err);
    return sendJson(res, 500, { error: err.message || 'Admin API error.' });
  }
}
