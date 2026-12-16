/**
 * ==========================================================================
 * READ-ONLY GOOGLE SHEET FETCHER & NON-DESTRUCTIVE ALUMNI DB SYNC
 * Strictly read-only on source spreadsheets (HTTP GET export only).
 * Preserves all existing user-edited fields, passwords, token versions,
 * uploaded photos, career details, bio, social links, and privacy flags.
 * ==========================================================================
 */

import * as XLSX from 'xlsx';
import { hashPasswordAsync, sanitizeText, sanitizeExternalUrl, sanitizeImageUrl } from './security.mjs';
import { normalizeSpreadsheetRows } from './spreadsheet-mapper.mjs';
import { normalizeAcademicProgram } from './academic.mjs';

/**
 * Validates a Google Sheets sharing/edit URL and builds its strictly read-only .xlsx export URL.
 */
export function buildGoogleSheetReadOnlyExportUrl(rawUrl, gidOverride = '') {
  const input = String(rawUrl || '').trim();
  if (!input) {
    throw new Error('Google Sheet URL is not configured.');
  }
  let parsed;
  try {
    parsed = new URL(input);
  } catch {
    throw new Error('Invalid Google Sheet URL format.');
  }
  if (parsed.protocol !== 'https:' || parsed.hostname.toLowerCase() !== 'docs.google.com') {
    throw new Error('Only official https://docs.google.com/spreadsheets/ URLs are allowed.');
  }
  const match = parsed.pathname.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  if (!match) {
    throw new Error('Could not extract Google Spreadsheet ID from URL.');
  }
  const sheetId = match[1];
  const gidMatch = input.match(/[?&#]gid=(\d+)/);
  const gid = String(gidOverride || (gidMatch ? gidMatch[1] : '')).replace(/\D/g, '');
  const gidParam = gid ? `&gid=${gid}` : '';
  return `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=xlsx${gidParam}`;
}

/**
 * Parses a SheetJS workbook into normalized alumni rows.
 */
export function parseWorkbookToNormalizedRows(workbook, { sheetName = '', mapOverrides = {} } = {}) {
  const chosenName = (sheetName && workbook.Sheets[sheetName])
    ? sheetName
    : (workbook.SheetNames.includes('ALUMNI_MASTER') ? 'ALUMNI_MASTER' : workbook.SheetNames[0]);
  const sheet = workbook.Sheets[chosenName];
  if (!sheet) {
    throw new Error(`Worksheet "${chosenName || 'default'}" not found.`);
  }
  const rawRows = XLSX.utils.sheet_to_json(sheet, { defval: '' });
  const { mapping, rows } = normalizeSpreadsheetRows(rawRows, mapOverrides);
  return {
    sheetName: chosenName,
    rawCount: rawRows.length,
    mapping,
    rows
  };
}

/**
 * Downloads a read-only .xlsx snapshot from Google Sheets without modifying the source sheet.
 */
export async function fetchGoogleSheetRows(rawUrl, { sheetName = '', gid = '', fetchImpl = fetch } = {}) {
  const exportUrl = buildGoogleSheetReadOnlyExportUrl(rawUrl, gid);
  const res = await fetchImpl(exportUrl, { method: 'GET', redirect: 'follow' });
  const ct = (res.headers?.get?.('content-type') || '').toLowerCase();
  if (!res.ok || ct.includes('text/html')) {
    throw new Error(
      `Google Sheet read-only export returned HTTP ${res.status}. Ensure the sheet has "Anyone with the link -> Viewer" sharing enabled.`
    );
  }
  const arrBuf = await res.arrayBuffer();
  const workbook = XLSX.read(Buffer.from(arrBuf), { type: 'buffer' });
  return parseWorkbookToNormalizedRows(workbook, { sheetName });
}

const FILLABLE_TEXT_PAIRS = [
  ['name', 'name'],
  ['roll_no', 'rollNo'],
  ['email', 'email'],
  ['batch_label', 'batchLabel'],
  ['degree', 'degree'],
  ['branch', 'branch'],
  ['photo_url', 'photoUrl'],
  ['headline', 'headline'],
  ['job_title', 'jobTitle'],
  ['company', 'company'],
  ['industry', 'industry'],
  ['city', 'city'],
  ['country', 'country'],
  ['bio', 'bio'],
  ['linkedin', 'linkedin'],
  ['github', 'github'],
  ['website', 'website'],
  ['campus_clubs', 'campusClubs'],
  ['phone', 'phone'],
  ['personal_email', 'personalEmail']
];

function rowNeedsNonDestructiveUpdate(existing, incoming) {
  if (!existing) return true;
  if (!Number(existing.has_pwd)) return true;
  if ((existing.grad_year === null || existing.grad_year === undefined) && incoming.gradYear !== null) {
    return true;
  }
  for (const [dbCol, incKey] of FILLABLE_TEXT_PAIRS) {
    const incVal = String(incoming[incKey] || '').trim();
    const curVal = String(existing[dbCol] ?? '').trim();
    if (incVal && !curVal) return true;
  }
  const curExtra = String(existing.extra_json || '').trim();
  if ((!curExtra || curExtra === '{}') && incoming.extraJson && incoming.extraJson !== '{}') {
    return true;
  }
  return false;
}

/**
 * Safely inserts new alumni rows and fills ONLY blank/missing fields on existing rows.
 * Skips unchanged existing rows completely to avoid unnecessary password hashing and DB writes.
 */
export async function syncAlumniRowsToDb(db, normalizedRows = [], { overwritePasswords = false } = {}) {
  const existingRs = await db.execute({
    sql: `SELECT uid, roll_no, email, name, grad_year, batch_label, degree, branch,
                 photo_url, headline, job_title, company, industry, city, country,
                 bio, linkedin, github, website, campus_clubs, phone, personal_email,
                 extra_json,
                 CASE WHEN LENGTH(COALESCE(password_hash, '')) > 0 THEN 1 ELSE 0 END AS has_pwd
          FROM alumni
          WHERE COALESCE(is_system_account, 0) = 0`,
    args: []
  });

  const byUid = new Map();
  const byRollLower = new Map();
  const emailOwnerByLower = new Map();

  for (const row of existingRs.rows) {
    byUid.set(row.uid, row);
    if (row.roll_no) byRollLower.set(String(row.roll_no).trim().toLowerCase(), row);
    if (row.email) emailOwnerByLower.set(String(row.email).trim().toLowerCase(), row.uid);
  }

  const dedupedByRoll = new Map();
  const dedupedRecords = [];

  for (let i = 0; i < normalizedRows.length; i++) {
    const r = normalizedRows[i];
    if (!r || !sanitizeText(r.name, 160)) continue;

    const rollNo = sanitizeText(r.rollNo, 80).toUpperCase() || null;
    if (rollNo && dedupedByRoll.has(rollNo)) {
      const prev = dedupedByRoll.get(rollNo);
      for (const k of ['email', 'gradYear', 'batchLabel', 'degree', 'branch', 'company', 'jobTitle', 'industry', 'city', 'country', 'phone', 'linkedin', 'github', 'website', 'photoURL', 'bio', 'headline', 'personalEmail', 'campusClubs']) {
        if (!prev.r[k] && r[k]) prev.r[k] = r[k];
      }
      continue;
    }

    const rawEmail = sanitizeText(r.email, 200).toLowerCase() || null;
    const matchedByRoll = (rollNo && !/^ADMIN-/i.test(rollNo)) ? byRollLower.get(rollNo.toLowerCase()) : null;
    const matchedByEmailUid = rawEmail ? emailOwnerByLower.get(rawEmail) : null;
    const matchedExplicit = r.uid ? byUid.get(sanitizeText(r.uid, 120)) : null;

    if (rollNo && /^ADMIN-/i.test(rollNo)) continue;

    const nameSlug = sanitizeText(r.name, 60).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'alumni';
    const uid = matchedByRoll?.uid
      || matchedExplicit?.uid
      || (rollNo ? `giet-${rollNo.toLowerCase().replace(/[^a-z0-9]/g, '')}`.slice(0, 100) : '')
      || matchedByEmailUid
      || `giet-${nameSlug}-${i + 1}`.slice(0, 100);

    let safeEmail = rawEmail;
    if (safeEmail) {
      const owner = emailOwnerByLower.get(safeEmail);
      if (owner && owner !== uid) {
        safeEmail = null;
      } else {
        emailOwnerByLower.set(safeEmail, uid);
      }
    }

    const entry = { r: { ...r }, rollNo, email: safeEmail, uid };
    if (rollNo) dedupedByRoll.set(rollNo, entry);
    dedupedRecords.push(entry);
  }

  const pendingWrites = [];
  let inserted = 0;
  let updated = 0;
  let skippedUnchanged = 0;

  for (const entry of dedupedRecords) {
    const { r, rollNo, email, uid } = entry;
    const existing = byUid.get(uid) || null;

    const gradYear = r.gradYear ? (parseInt(r.gradYear, 10) || null) : null;
    const batchLabel = sanitizeText(r.batchLabel || (gradYear ? String(gradYear) : ''), 40);
    const acad = normalizeAcademicProgram(sanitizeText(r.degree, 120), sanitizeText(r.branch, 120), rollNo);
    const degree = acad.programme || sanitizeText(r.degree, 120);
    const branch = acad.programme ? acad.course : sanitizeText(r.branch, 120);

    const photoUrl = sanitizeImageUrl(r.photoURL || '');
    const headline = sanitizeText(r.headline, 240);
    const jobTitle = sanitizeText(r.jobTitle, 160);
    const company = sanitizeText(r.company, 160);
    const bio = sanitizeText(r.bio, 2000);
    const linkedin = sanitizeExternalUrl(r.linkedin || '');
    const github = sanitizeExternalUrl(r.github || '');
    const website = sanitizeExternalUrl(r.website || '');
    const industry = sanitizeText(r.industry, 120);
    const city = sanitizeText(r.city, 120);
    const country = sanitizeText(r.country, 120);
    const campusClubs = sanitizeText(r.campusClubs || '', 400);
    const phone = sanitizeText(r.phone || '', 40);
    const personalEmail = sanitizeText(r.personalEmail || '', 200);
    const skills = Array.isArray(r.skills) ? r.skills.map(s => sanitizeText(s, 100)).filter(Boolean) : [];
    const achievements = Array.isArray(r.achievements) ? r.achievements.map(s => sanitizeText(s, 200)).filter(Boolean) : [];
    const extraJson = JSON.stringify(r.extra && typeof r.extra === 'object' ? r.extra : {});

    const incoming = {
      uid,
      rollNo,
      email,
      rawPassword: String(r.password || rollNo || 'giet@alumni123'),
      name: sanitizeText(r.name, 160),
      gradYear,
      batchLabel,
      degree,
      branch,
      photoUrl,
      headline,
      jobTitle,
      company,
      industry,
      city,
      country,
      bio,
      skillsJson: JSON.stringify(skills),
      achievementsJson: JSON.stringify(achievements),
      linkedin,
      github,
      website,
      campusClubs,
      phone,
      personalEmail,
      extraJson,
      profileComplete: Number(Boolean(photoUrl || (company && jobTitle) || bio || linkedin))
    };

    const needsHash = !existing || !Number(existing.has_pwd) || Boolean(overwritePasswords);
    const needsWrite = !existing || needsHash || rowNeedsNonDestructiveUpdate(existing, incoming);

    if (!needsWrite) {
      skippedUnchanged++;
      continue;
    }

    if (!existing) inserted++;
    else updated++;

    pendingWrites.push({ incoming, needsHash });
  }

  const now = new Date().toISOString();
  const overwriteFlag = Number(Boolean(overwritePasswords));
  const stmts = [];

  for (let start = 0; start < pendingWrites.length; start += 24) {
    const chunk = pendingWrites.slice(start, start + 24);
    const hashes = await Promise.all(
      chunk.map(item => (item.needsHash ? hashPasswordAsync(item.incoming.rawPassword) : Promise.resolve('')))
    );

    chunk.forEach((item, idx) => {
      const x = item.incoming;
      const pwdHash = hashes[idx] || '__preserve_existing_password__';
      stmts.push({
        sql: `INSERT INTO alumni (
          uid, roll_no, email, password_hash, name, grad_year, batch_label,
          degree, branch, verified, featured, is_admin, profile_complete, token_version,
          photo_url, headline, job_title, company, industry, city, country,
          bio, skills_json, achievements_json, linkedin, github, website,
          campus_clubs, phone, personal_email, extra_json, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, 0, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(uid) DO UPDATE SET
          roll_no = COALESCE(NULLIF(alumni.roll_no, ''), excluded.roll_no),
          email = COALESCE(NULLIF(alumni.email, ''), excluded.email),
          password_hash = CASE
            WHEN ? = 1 THEN excluded.password_hash
            ELSE COALESCE(NULLIF(alumni.password_hash, ''), excluded.password_hash)
          END,
          name = COALESCE(NULLIF(alumni.name, ''), excluded.name),
          grad_year = COALESCE(alumni.grad_year, excluded.grad_year),
          batch_label = COALESCE(NULLIF(alumni.batch_label, ''), excluded.batch_label),
          degree = COALESCE(NULLIF(alumni.degree, ''), excluded.degree),
          branch = COALESCE(NULLIF(alumni.branch, ''), excluded.branch),
          profile_complete = MAX(alumni.profile_complete, excluded.profile_complete),
          photo_url = COALESCE(NULLIF(alumni.photo_url, ''), excluded.photo_url),
          headline = COALESCE(NULLIF(alumni.headline, ''), excluded.headline),
          job_title = COALESCE(NULLIF(alumni.job_title, ''), excluded.job_title),
          company = COALESCE(NULLIF(alumni.company, ''), excluded.company),
          industry = COALESCE(NULLIF(alumni.industry, ''), excluded.industry),
          city = COALESCE(NULLIF(alumni.city, ''), excluded.city),
          country = COALESCE(NULLIF(alumni.country, ''), excluded.country),
          bio = COALESCE(NULLIF(alumni.bio, ''), excluded.bio),
          skills_json = CASE
            WHEN COALESCE(NULLIF(alumni.skills_json, ''), '[]') = '[]' THEN excluded.skills_json
            ELSE alumni.skills_json
          END,
          achievements_json = CASE
            WHEN COALESCE(NULLIF(alumni.achievements_json, ''), '[]') = '[]' THEN excluded.achievements_json
            ELSE alumni.achievements_json
          END,
          linkedin = COALESCE(NULLIF(alumni.linkedin, ''), excluded.linkedin),
          github = COALESCE(NULLIF(alumni.github, ''), excluded.github),
          website = COALESCE(NULLIF(alumni.website, ''), excluded.website),
          campus_clubs = COALESCE(NULLIF(alumni.campus_clubs, ''), excluded.campus_clubs),
          phone = COALESCE(NULLIF(alumni.phone, ''), excluded.phone),
          personal_email = COALESCE(NULLIF(alumni.personal_email, ''), excluded.personal_email),
          extra_json = CASE
            WHEN COALESCE(NULLIF(alumni.extra_json, ''), '{}') = '{}' THEN excluded.extra_json
            ELSE alumni.extra_json
          END,
          updated_at = excluded.updated_at`,
        args: [
          x.uid, x.rollNo, x.email, pwdHash, x.name, x.gradYear,
          x.batchLabel, x.degree, x.branch, x.profileComplete,
          x.photoUrl, x.headline, x.jobTitle, x.company, x.industry, x.city, x.country,
          x.bio, x.skillsJson, x.achievementsJson, x.linkedin, x.github, x.website,
          x.campusClubs, x.phone, x.personalEmail, x.extraJson, now, now,
          overwriteFlag
        ]
      });
    });
  }

  for (let start = 0; start < stmts.length; start += 180) {
    await db.batch(stmts.slice(start, start + 180), 'write');
  }

  return {
    totalParsed: normalizedRows.length,
    uniqueRecords: dedupedRecords.length,
    inserted,
    updated,
    skippedUnchanged,
    syncedAt: now
  };
}
