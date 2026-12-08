/**
 * ==========================================================================
 * READ-ONLY COLLEGE SPREADSHEET IMPORTER -> TURSO DB
 * NEVER writes to or modifies the source Google Sheet or spreadsheet file.
 *
 * Examples:
 *   node scripts/import-alumni.mjs --file "./alumni.xlsx" --dry-run
 *   node scripts/import-alumni.mjs --file "./alumni.xlsx" --replace
 *   node scripts/import-alumni.mjs --gsheet-url "https://docs.google.com/spreadsheets/d/..." --replace
 * ==========================================================================
 */

import fs from 'node:fs';
import path from 'node:path';
import * as XLSX from 'xlsx';
import { getDb, ensureSchema } from '../lib/db.mjs';
import { hashPassword, sanitizeText, sanitizeExternalUrl, sanitizeImageUrl } from '../lib/security.mjs';
import { normalizeSpreadsheetRows } from '../lib/spreadsheet-mapper.mjs';

function parseCliArgs(argv) {
  const args = { map: {} };
  for (let i = 2; i < argv.length; i++) {
    const token = argv[i];
    if (token === '--replace') args.replace = true;
    else if (token === '--dry-run') args.dryRun = true;
    else if (token === '--overwrite-passwords') args.overwritePasswords = true;
    else if (token === '--file' && argv[i + 1]) args.file = argv[++i];
    else if (token === '--gsheet-url' && argv[i + 1]) args.gsheetUrl = argv[++i];
    else if (token === '--sheet' && argv[i + 1]) args.sheet = argv[++i];
    else if (token === '--map' && argv[i + 1]) {
      const spec = argv[++i];
      const eq = spec.indexOf('=');
      if (eq > 0) {
        args.map[spec.slice(0, eq).trim()] = spec.slice(eq + 1).trim();
      }
    }
  }
  return args;
}

function buildGoogleSheetReadOnlyExportUrl(rawUrl) {
  const match = String(rawUrl || '').match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  if (!match) {
    throw new Error('Could not parse Google Spreadsheet ID from URL.');
  }
  const sheetId = match[1];
  const gidMatch = String(rawUrl).match(/[?&#]gid=(\d+)/);
  const gidParam = gidMatch ? `&gid=${gidMatch[1]}` : '';
  return `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=xlsx${gidParam}`;
}

async function readWorkbook(opts) {
  if (opts.file) {
    const abs = path.resolve(opts.file);
    if (!fs.existsSync(abs)) {
      throw new Error(`Spreadsheet file not found: ${abs}`);
    }
    const buf = fs.readFileSync(abs);
    return XLSX.read(buf, { type: 'buffer' });
  }

  if (opts.gsheetUrl) {
    const exportUrl = buildGoogleSheetReadOnlyExportUrl(opts.gsheetUrl);
    console.log('[Importer] Downloading strictly read-only copy from Google Sheets...');
    const res = await fetch(exportUrl, { redirect: 'follow' });
    const ct = res.headers.get('content-type') || '';
    if (!res.ok || ct.includes('text/html')) {
      throw new Error(
        `Google Sheet export returned HTTP ${res.status} (${ct}). Keep college property safe: either click File -> Download -> .xlsx inside Google Sheets and pass --file "./your-sheet.xlsx", or set temporary Viewer link sharing.`
      );
    }
    const arrBuf = await res.arrayBuffer();
    return XLSX.read(Buffer.from(arrBuf), { type: 'buffer' });
  }

  throw new Error('Provide either --file "./path/to/alumni.xlsx" or --gsheet-url "https://docs.google.com/spreadsheets/d/..."');
}

async function main() {
  const opts = parseCliArgs(process.argv);
  const workbook = await readWorkbook(opts);
  const sheetName = opts.sheet || workbook.SheetNames[0];
  const sheet = workbook.Sheets[sheetName];
  if (!sheet) {
    throw new Error(`Worksheet "${sheetName}" not found. Available: ${workbook.SheetNames.join(', ')}`);
  }

  const rawRows = XLSX.utils.sheet_to_json(sheet, { defval: '' });
  const { mapping, rows } = normalizeSpreadsheetRows(rawRows, opts.map);

  console.log(`\nWorksheet "${sheetName}": ${rawRows.length} raw rows -> ${rows.length} valid alumni records`);
  console.log('Detected Column Mapping:', mapping);

  if (!rows.length) {
    console.warn('No valid alumni rows with a Name column were found.');
    return;
  }

  const preview = rows.slice(0, 3).map(r => ({
    name: r.name,
    rollNo: r.rollNo,
    email: r.email,
    hasPassword: Boolean(r.password),
    gradYear: r.gradYear,
    degree: r.degree,
    branch: r.branch,
    extraKeys: Object.keys(r.extra || {})
  }));
  console.log('Sample Normalized Preview (passwords redacted):', JSON.stringify(preview, null, 2));

  if (opts.dryRun) {
    console.log('\n[Dry Run] No database writes were made.');
    return;
  }

  const db = getDb();
  await ensureSchema(db);

  if (opts.replace) {
    console.log('[Importer] Clearing old alumni rows before inserting real college dataset...');
    await db.execute({ sql: 'DELETE FROM alumni', args: [] });
  }

  const now = new Date().toISOString();
  const stmts = [];
  const usedEmails = new Set();
  const usedRolls = new Set();

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    let email = sanitizeText(r.email, 200).toLowerCase() || null;
    let rollNo = sanitizeText(r.rollNo, 80).toUpperCase() || null;

    if (email && usedEmails.has(email)) email = null;
    if (email) usedEmails.add(email);

    if (rollNo && usedRolls.has(rollNo)) rollNo = null;
    if (rollNo) usedRolls.add(rollNo);

    const uidBase = rollNo
      ? `giet-${rollNo.toLowerCase().replace(/[^a-z0-9]/g, '')}`
      : (email ? `giet-${email.split('@')[0].replace(/[^a-z0-9]/g, '')}` : `giet-row-${i + 1}`);
    const uid = `${uidBase}`.slice(0, 100);

    const rawPwd = String(r.password || rollNo || 'giet@alumni123');
    const pwdHash = hashPassword(rawPwd);

    stmts.push({
      sql: `INSERT INTO alumni (
        uid, roll_no, email, password_hash, name, grad_year, batch_label,
        degree, branch, verified, featured, is_admin, profile_complete,
        photo_url, headline, job_title, company, industry, city, country,
        bio, skills_json, achievements_json, linkedin, github, website,
        campus_clubs, phone, personal_email, extra_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, 0, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
        company = COALESCE(NULLIF(excluded.company, ''), alumni.company),
        job_title = COALESCE(NULLIF(excluded.job_title, ''), alumni.job_title),
        industry = COALESCE(NULLIF(excluded.industry, ''), alumni.industry),
        city = COALESCE(NULLIF(excluded.city, ''), alumni.city),
        country = COALESCE(NULLIF(excluded.country, ''), alumni.country),
        phone = COALESCE(NULLIF(excluded.phone, ''), alumni.phone),
        extra_json = excluded.extra_json,
        updated_at = excluded.updated_at`,
      args: [
        uid, rollNo, email, pwdHash, sanitizeText(r.name, 160), r.gradYear,
        sanitizeText(r.batchLabel || (r.gradYear ? String(r.gradYear) : ''), 40),
        sanitizeText(r.degree, 120),
        sanitizeText(r.branch, 120),
        sanitizeImageUrl(r.photoURL || ''),
        sanitizeText(r.headline, 240),
        sanitizeText(r.jobTitle, 160),
        sanitizeText(r.company, 160),
        sanitizeText(r.industry, 120),
        sanitizeText(r.city, 120),
        sanitizeText(r.country, 120),
        sanitizeText(r.bio, 2000),
        JSON.stringify(r.skills || []),
        JSON.stringify(r.achievements || []),
        sanitizeExternalUrl(r.linkedin || ''),
        sanitizeExternalUrl(r.github || ''),
        sanitizeExternalUrl(r.website || ''),
        sanitizeText(r.campusClubs || '', 400),
        sanitizeText(r.phone || '', 40),
        sanitizeText(r.personalEmail || '', 200),
        JSON.stringify(r.extra || {}),
        now,
        now,
        Number(Boolean(opts.overwritePasswords))
      ]
    });
  }

  for (let start = 0; start < stmts.length; start += 40) {
    await db.batch(stmts.slice(start, start + 40), 'write');
    console.log(`Inserted/updated ${Math.min(start + 40, stmts.length)} / ${stmts.length}...`);
  }

  console.log(`\nImport complete! Total alumni imported into Turso: ${stmts.length}`);
}

main().catch(err => {
  console.error('\n[Importer Error]:', err.message || err);
  process.exit(1);
});
