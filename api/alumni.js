/**
 * ==========================================================================
 * VERCEL API: /api/alumni
 * GET  /api/alumni          -> Directory list (?q=&batch=&company=&industry=&degree=&branch=)
 * GET  /api/alumni?uid=...  -> Single alumnus dossier (hides phone/email unless opted in or owner)
 * PUT  /api/alumni          -> Owner updates profile picture + optional details
 * ==========================================================================
 */

import { getDb, ensureSchema, serializeAlumnus } from '../lib/db.mjs';
import {
  getSession,
  readJsonBody,
  sendJson,
  sanitizeText,
  sanitizeExternalUrl,
  sanitizeImageUrl
} from '../lib/security.mjs';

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
  const db = getDb();
  await ensureSchema(db);
  const url = new URL(req.url, 'http://localhost');
  const session = getSession(req);

  try {
    if (req.method === 'GET') {
      const uid = sanitizeText(url.searchParams.get('uid'), 120);

      if (uid) {
        const rs = await db.execute({ sql: 'SELECT * FROM alumni WHERE uid = ? LIMIT 1', args: [uid] });
        if (!rs.rows.length) {
          return sendJson(res, 404, { error: 'Alumni profile not found.' });
        }
        const includePrivate = Boolean(session && (session.uid === uid || session.isAdmin));
        return sendJson(res, 200, {
          alumnus: serializeAlumnus(rs.rows[0], { includePrivate })
        });
      }

      const rs = await db.execute({
        sql: 'SELECT * FROM alumni ORDER BY featured DESC, profile_complete DESC, grad_year DESC, name ASC',
        args: []
      });

      const q = (url.searchParams.get('q') || '').trim().toLowerCase();
      const batch = (url.searchParams.get('batch') || '').trim();
      const company = (url.searchParams.get('company') || '').trim();
      const industry = (url.searchParams.get('industry') || '').trim();
      const degree = (url.searchParams.get('degree') || '').trim();
      const branch = (url.searchParams.get('branch') || '').trim();
      const featuredOnly = url.searchParams.get('featured') === '1';

      let list = rs.rows.map(r => serializeAlumnus(r, { includePrivate: false }));

      if (featuredOnly) {
        list = list.filter(a => a.featured);
      }
      if (batch) {
        list = list.filter(a => String(a.gradYear || '') === batch || a.batchLabel === batch);
      }
      if (company) {
        list = list.filter(a => a.company === company);
      }
      if (industry) {
        list = list.filter(a => a.industry === industry);
      }
      if (degree) {
        list = list.filter(a => a.degree === degree);
      }
      if (branch) {
        list = list.filter(a => a.branch === branch);
      }
      if (q) {
        list = list.filter(a => {
          const hay = [
            a.name,
            a.rollNo,
            a.headline,
            a.jobTitle,
            a.company,
            a.degree,
            a.branch,
            a.city,
            a.country,
            a.industry,
            a.bio,
            a.campusClubs,
            ...(a.skills || []),
            ...(a.achievements || [])
          ].filter(Boolean).join(' ').toLowerCase();
          return hay.includes(q);
        });
      }

      return sendJson(res, 200, { alumni: list, total: list.length });
    }

    if (req.method === 'PUT') {
      if (!session?.uid) {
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
      const name = sanitizeText(body.name, 160) || cur.name;
      const gradYear = body.gradYear !== undefined && body.gradYear !== '' ? (parseInt(body.gradYear, 10) || cur.grad_year) : cur.grad_year;
      const batchLabel = body.batchLabel !== undefined ? sanitizeText(body.batchLabel, 40) : (cur.batch_label || (gradYear ? String(gradYear) : ''));
      const degree = body.degree !== undefined ? sanitizeText(body.degree, 120) : cur.degree;
      const branch = body.branch !== undefined ? sanitizeText(body.branch, 140) : cur.branch;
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
      const skills = body.skills !== undefined ? cleanArrayOfStrings(body.skills, 30) : JSON.parse(cur.skills_json || '[]');
      const achievements = body.achievements !== undefined ? cleanArrayOfStrings(body.achievements, 20) : JSON.parse(cur.achievements_json || '[]');
      const careerHistory = body.careerHistory !== undefined ? cleanTimelineArray(body.careerHistory, ['role', 'company', 'period', 'summary']) : JSON.parse(cur.career_history_json || '[]');
      const higherStudies = body.higherStudies !== undefined ? cleanTimelineArray(body.higherStudies, ['degree', 'institution', 'year']) : JSON.parse(cur.higher_studies_json || '[]');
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
      return sendJson(res, 200, {
        alumnus: serializeAlumnus(updated.rows[0], { includePrivate: true })
      });
    }

    return sendJson(res, 405, { error: 'Method not allowed.' });
  } catch (err) {
    console.error('[/api/alumni] Error:', err);
    return sendJson(res, 500, { error: err.message || 'Alumni API error.' });
  }
}
