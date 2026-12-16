/**
 * ==========================================================================
 * VERCEL API: /api/alumni
 * GET  /api/alumni          -> Directory list (?q=&batch=&company=&industry=&degree=&branch=)
 * GET  /api/alumni?uid=...  -> Single alumnus dossier (hides phone/email unless opted in or owner)
 * PUT  /api/alumni          -> Owner updates profile picture + optional details
 * ==========================================================================
 */

import { getDb, ensureSchema, safeJsonParse, serializeAlumnus } from '../lib/db.mjs';
import { normalizeAcademicProgram } from '../lib/academic.mjs';
import { ROLE_DEPT_ADMIN, doesAlumnusMatchDepartment } from '../lib/departments.mjs';
import {
  getSession,
  getVerifiedSession,
  clearSessionCookie,
  verifySameOrigin,
  readJsonBody,
  sendJson,
  sanitizeText,
  sanitizeExternalUrl,
  sanitizeImageUrl
} from '../lib/security.mjs';

const DIRECTORY_SELECT_COLS = `
  uid, roll_no, email, personal_email, phone, grad_year, batch_label, degree, branch,
  verified, featured, is_admin, role, admin_dept, is_system_account, is_active,
  profile_complete, photo_url, headline, job_title, company, industry, city, country,
  experience_years, bio, skills_json, achievements_json, career_history_json, higher_studies_json,
  campus_clubs, linkedin, github, website, twitter, instagram,
  show_phone, show_email, open_to_mentor, open_to_hire, open_to_speak,
  extra_json, created_at, updated_at
`;

const FACETS_TTL_MS = 3 * 60 * 1000;
let cachedFacets = null;
let facetsExpiresAt = 0;

function cleanArrayOfStrings(val, maxItems = 40) {
  let list = [];
  if (Array.isArray(val)) {
    list = val;
  } else if (typeof val === 'string') {
    list = val.split(',');
  }
  return list
    .map(v => sanitizeText(v, 100))
    .filter(Boolean)
    .slice(0, maxItems);
}

function cleanTimelineArray(val, keys, maxItems = 15) {
  if (!Array.isArray(val)) return [];
  return val
    .map(item => {
      if (!item || typeof item !== 'object') return null;
      const out = {};
      let hasAny = false;
      for (const k of keys) {
        const cleaned = sanitizeText(item[k], 300);
        if (cleaned) hasAny = true;
        out[k] = cleaned;
      }
      return hasAny ? out : null;
    })
    .filter(Boolean)
    .slice(0, maxItems);
}

export default async function handler(req, res) {
  const url = new URL(req.url, 'http://localhost');

  try {
    const db = getDb();
    await ensureSchema(db);
    if (req.method === 'GET') {
      const uid = sanitizeText(url.searchParams.get('uid'), 120);

      if (uid) {
        const rs = await db.execute({
          sql: 'SELECT * FROM alumni WHERE uid = ? AND COALESCE(is_system_account, 0) = 0 LIMIT 1',
          args: [uid]
        });
        if (!rs.rows.length) {
          return sendJson(res, 404, { error: 'Alumni profile not found.' });
        }
        const session = getSession(req)?.uid ? await getVerifiedSession(req, db) : null;
        const includePrivate = Boolean(session && (session.uid === uid || session.isAdmin));
        return sendJson(res, 200, {
          alumnus: serializeAlumnus(rs.rows[0], { includePrivate })
        });
      }

      const q = (url.searchParams.get('q') || '').trim().toLowerCase();
      const batch = (url.searchParams.get('batch') || '').trim();
      const company = (url.searchParams.get('company') || '').trim();
      const industry = (url.searchParams.get('industry') || '').trim();
      const degree = (url.searchParams.get('degree') || '').trim();
      const branch = (url.searchParams.get('branch') || '').trim();
      const excludeUid = sanitizeText(url.searchParams.get('excludeUid'), 120);
      const featuredOnly = url.searchParams.get('featured') === '1';
      const includeFacets = url.searchParams.get('includeFacets') === '1';

      const page = Math.max(1, parseInt(url.searchParams.get('page') || '1', 10) || 1);
      const limit = Math.min(100, Math.max(1, parseInt(url.searchParams.get('limit') || '24', 10) || 24));
      const offset = (page - 1) * limit;

      const conditions = ['COALESCE(is_system_account, 0) = 0'];
      const args = [];

      if (featuredOnly) {
        conditions.push('featured = 1');
      }
      if (excludeUid) {
        conditions.push('uid != ?');
        args.push(excludeUid);
      }
      if (batch) {
        if (/^\d{4}$/.test(batch)) {
          conditions.push('(grad_year = ? OR batch_label = ?)');
          args.push(Number(batch), batch);
        } else {
          conditions.push('batch_label = ?');
          args.push(batch);
        }
      }
      if (company) {
        conditions.push('company = ?');
        args.push(company);
      }
      if (industry) {
        conditions.push('LOWER(industry) = LOWER(?)');
        args.push(industry);
      }
      if (degree) {
        const acadFilter = normalizeAcademicProgram('', degree);
        if (acadFilter.programme && acadFilter.course) {
          conditions.push('(LOWER(degree) = LOWER(?) AND LOWER(branch) = LOWER(?))');
          args.push(acadFilter.programme, acadFilter.course);
        } else {
          conditions.push('(LOWER(degree) = LOWER(?) OR LOWER(branch) = LOWER(?))');
          args.push(degree, degree);
        }
      }
      if (branch) {
        conditions.push('branch = ?');
        args.push(branch);
      }
      if (q) {
        const pattern = `%${q}%`;
        const searchCols = [
          'name', 'roll_no', 'job_title', 'company',
          'degree', 'branch', 'city', 'industry', 'headline'
        ];
        const colChecks = searchCols.map(c => `LOWER(COALESCE(${c}, '')) LIKE ?`);
        conditions.push(`(${colChecks.join(' OR ')})`);
        searchCols.forEach(() => args.push(pattern));
      }

      const whereSql = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
      const countSql = `SELECT COUNT(*) AS total FROM alumni ${whereSql}`;
      const listSql = `
        SELECT ${DIRECTORY_SELECT_COLS} FROM alumni ${whereSql}
        ORDER BY featured DESC, profile_complete DESC, grad_year DESC, name ASC
        LIMIT ? OFFSET ?
      `;

      const queries = [
        { sql: countSql, args },
        { sql: listSql, args: [...args, limit, offset] }
      ];

      const facetsValid = cachedFacets && Date.now() < facetsExpiresAt;
      const needFacetsQuery = includeFacets && !facetsValid;

      if (needFacetsQuery) {
        queries.push(
          { sql: 'SELECT DISTINCT grad_year FROM alumni WHERE COALESCE(is_system_account, 0) = 0 AND grad_year IS NOT NULL ORDER BY grad_year DESC', args: [] },
          {
            sql: "SELECT COALESCE(degree, '') AS deg, COALESCE(branch, '') AS br, COUNT(*) AS cnt FROM alumni WHERE COALESCE(is_system_account, 0) = 0 AND (COALESCE(degree, '') != '' OR COALESCE(branch, '') != '') GROUP BY degree, branch ORDER BY cnt DESC LIMIT 350",
            args: []
          },
          { sql: "SELECT industry AS val, COUNT(*) AS cnt FROM alumni WHERE COALESCE(is_system_account, 0) = 0 AND industry != '' GROUP BY industry ORDER BY cnt DESC, val ASC LIMIT 80", args: [] },
          { sql: "SELECT company AS val, COUNT(*) AS cnt FROM alumni WHERE COALESCE(is_system_account, 0) = 0 AND company != '' GROUP BY company ORDER BY cnt DESC, val ASC LIMIT 120", args: [] }
        );
      }

      const results = await db.batch(queries, 'read');
      const total = Number(results[0].rows[0]?.total || 0);
      const totalPages = Math.max(1, Math.ceil(total / limit));
      const alumni = results[1].rows.map(r => serializeAlumnus(r, { includePrivate: false }));

      const payload = { alumni, total, page, limit, totalPages };
      if (needFacetsQuery) {
        const normalizeFacetList = (rows, upperShort = false) => {
          const map = new Map();
          rows.forEach(r => {
            const raw = String(r.val || '').trim();
            if (!raw) return;
            const key = raw.toLowerCase();
            if (!map.has(key)) {
              const formatted = (upperShort && raw.length <= 6) ? raw.toUpperCase() : raw;
              map.set(key, formatted);
            }
          });
          return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
        };

        const programFacetMap = new Map();
        results[3].rows.forEach(r => {
          const badge = normalizeAcademicProgram(r.deg, r.br).badge;
          if (badge) {
            programFacetMap.set(badge, (programFacetMap.get(badge) || 0) + Number(r.cnt || 1));
          }
        });
        const sortedPrograms = Array.from(programFacetMap.entries())
          .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
          .map(([val]) => val);

        cachedFacets = {
          batches: results[2].rows.map(r => Number(r.grad_year)).filter(Boolean),
          degrees: sortedPrograms,
          industries: normalizeFacetList(results[4].rows, true),
          companies: results[5].rows.map(r => String(r.val || '')).filter(Boolean).sort()
        };
        facetsExpiresAt = Date.now() + FACETS_TTL_MS;
      }
      if (includeFacets && cachedFacets) {
        payload.facets = cachedFacets;
      }

      return sendJson(res, 200, payload);
    }

    if (req.method === 'PUT') {
      const originCheck = verifySameOrigin(req);
      if (!originCheck.ok) {
        return sendJson(res, 403, { error: originCheck.error });
      }
      const rawSession = getSession(req);
      const session = await getVerifiedSession(req, db);
      if (!session?.uid) {
        if (rawSession?.uid) clearSessionCookie(res, req);
        return sendJson(res, 401, { error: 'Please sign in to update your profile.' });
      }

      const body = await readJsonBody(req);
      const targetUid = sanitizeText(body.uid || session.uid, 120);

      if (targetUid !== session.uid && !session.isAdmin) {
        return sendJson(res, 403, { error: 'You can only edit your own alumni profile.' });
      }

      const existingRs = await db.execute({ sql: 'SELECT * FROM alumni WHERE uid = ? LIMIT 1', args: [targetUid] });
      if (!existingRs.rows.length) {
        return sendJson(res, 404, { error: 'Alumni profile not found.' });
      }

      const cur = existingRs.rows[0];
      if (Number(cur.is_system_account) === 1) {
        return sendJson(res, 403, { error: 'System administrator accounts cannot be edited as directory profiles.' });
      }
      if (targetUid !== session.uid && session.role === ROLE_DEPT_ADMIN) {
        if (!doesAlumnusMatchDepartment(session.adminDept, cur.degree, cur.branch, cur.roll_no)) {
          return sendJson(res, 403, { error: 'Department Admins can only update alumni within their own department.' });
        }
      }
      const name = sanitizeText(body.name, 160) || cur.name;
      const gradYear = body.gradYear !== undefined && body.gradYear !== '' ? (parseInt(body.gradYear, 10) || cur.grad_year) : cur.grad_year;
      const batchLabel = body.batchLabel !== undefined ? sanitizeText(body.batchLabel, 40) : (cur.batch_label || (gradYear ? String(gradYear) : ''));
      const rawDeg = body.degree !== undefined ? sanitizeText(body.degree, 120) : cur.degree;
      const rawBr = body.branch !== undefined ? sanitizeText(body.branch, 140) : cur.branch;
      const acad = normalizeAcademicProgram(rawDeg, rawBr, cur.roll_no);
      const degree = acad.programme || rawDeg;
      const branch = acad.programme ? acad.course : rawBr;
      if (targetUid !== session.uid && session.role === ROLE_DEPT_ADMIN) {
        if (!doesAlumnusMatchDepartment(session.adminDept, degree, branch, cur.roll_no)) {
          return sendJson(res, 403, { error: 'Cannot reassign an alumnus outside your assigned department.' });
        }
      }
      const photoUrl = body.photoURL !== undefined ? sanitizeImageUrl(body.photoURL) : cur.photo_url;
      const headline = body.headline !== undefined ? sanitizeText(body.headline, 240) : cur.headline;
      const jobTitle = body.jobTitle !== undefined ? sanitizeText(body.jobTitle, 160) : cur.job_title;
      const company = body.company !== undefined ? sanitizeText(body.company, 160) : cur.company;
      const industry = body.industry !== undefined ? sanitizeText(body.industry, 120) : cur.industry;
      const city = body.city !== undefined ? sanitizeText(body.city, 120) : cur.city;
      const country = body.country !== undefined ? sanitizeText(body.country, 120) : cur.country;
      const experienceYears = body.experienceYears !== undefined ? sanitizeText(body.experienceYears, 40) : cur.experience_years;
      const bio = body.bio !== undefined ? sanitizeText(body.bio, 2500) : cur.bio;
      const campusClubs = body.campusClubs !== undefined ? sanitizeText(body.campusClubs, 400) : cur.campus_clubs;
      const skills = body.skills !== undefined ? cleanArrayOfStrings(body.skills, 30) : safeJsonParse(cur.skills_json, []);
      const achievements = body.achievements !== undefined ? cleanArrayOfStrings(body.achievements, 20) : safeJsonParse(cur.achievements_json, []);
      const careerHistory = body.careerHistory !== undefined ? cleanTimelineArray(body.careerHistory, ['role', 'company', 'period', 'summary']) : safeJsonParse(cur.career_history_json, []);
      const higherStudies = body.higherStudies !== undefined ? cleanTimelineArray(body.higherStudies, ['degree', 'institution', 'year']) : safeJsonParse(cur.higher_studies_json, []);
      const linkedin = body.linkedin !== undefined ? sanitizeExternalUrl(body.linkedin) : cur.linkedin;
      const github = body.github !== undefined ? sanitizeExternalUrl(body.github) : cur.github;
      const website = body.website !== undefined ? sanitizeExternalUrl(body.website) : cur.website;
      const twitter = body.twitter !== undefined ? sanitizeExternalUrl(body.twitter) : cur.twitter;
      const instagram = body.instagram !== undefined ? sanitizeExternalUrl(body.instagram) : cur.instagram;
      const phone = body.phone !== undefined ? sanitizeText(body.phone, 40) : cur.phone;
      const personalEmail = body.personalEmail !== undefined ? sanitizeText(body.personalEmail, 200) : cur.personal_email;
      const showPhone = body.showPhone !== undefined ? Number(Boolean(body.showPhone)) : Number(cur.show_phone);
      const showEmail = body.showEmail !== undefined ? Number(Boolean(body.showEmail)) : Number(cur.show_email);
      const openToMentor = body.openToMentor !== undefined ? Number(Boolean(body.openToMentor)) : Number(cur.open_to_mentor);
      const openToHire = body.openToHire !== undefined ? Number(Boolean(body.openToHire)) : Number(cur.open_to_hire);
      const openToSpeak = body.openToSpeak !== undefined ? Number(Boolean(body.openToSpeak)) : Number(cur.open_to_speak);

      const hasAnyEnrichment = Boolean(
        photoUrl || headline || jobTitle || company || city || bio ||
        skills.length || achievements.length || careerHistory.length || higherStudies.length ||
        linkedin || github || website
      );

      await db.execute({
        sql: `UPDATE alumni SET
          name = ?, grad_year = ?, batch_label = ?, degree = ?, branch = ?,
          photo_url = ?, headline = ?, job_title = ?, company = ?, industry = ?,
          city = ?, country = ?, experience_years = ?, bio = ?, campus_clubs = ?,
          skills_json = ?, achievements_json = ?, career_history_json = ?, higher_studies_json = ?,
          linkedin = ?, github = ?, website = ?, twitter = ?, instagram = ?,
          phone = ?, personal_email = ?, show_phone = ?, show_email = ?,
          open_to_mentor = ?, open_to_hire = ?, open_to_speak = ?,
          profile_complete = ?, updated_at = ?
        WHERE uid = ?`,
        args: [
          name, gradYear, batchLabel, degree, branch,
          photoUrl, headline, jobTitle, company, industry,
          city, country, experienceYears, bio, campusClubs,
          JSON.stringify(skills), JSON.stringify(achievements), JSON.stringify(careerHistory), JSON.stringify(higherStudies),
          linkedin, github, website, twitter, instagram,
          phone, personalEmail, showPhone, showEmail,
          openToMentor, openToHire, openToSpeak,
          Number(hasAnyEnrichment), new Date().toISOString(),
          targetUid
        ]
      });

      const updated = await db.execute({ sql: 'SELECT * FROM alumni WHERE uid = ? LIMIT 1', args: [targetUid] });
      cachedFacets = null;
      facetsExpiresAt = 0;
      return sendJson(res, 200, {
        alumnus: serializeAlumnus(updated.rows[0], { includePrivate: true })
      });
    }

    return sendJson(res, 405, { error: 'Method not allowed.' });
  } catch (err) {
    console.error('[/api/alumni] Error:', err);
    return sendJson(res, err.statusCode || 500, { error: err.message || 'Alumni API error.' });
  }
}
