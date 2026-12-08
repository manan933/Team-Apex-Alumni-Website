/**
 * ==========================================================================
 * SHARED READ-ONLY SPREADSHEET COLUMN MAPPER & ROW NORMALIZER
 * Automatically maps diverse college spreadsheet column names to alumni fields.
 * ==========================================================================
 */

export const FIELD_ALIASES = {
  name: ['name', 'full name', 'alumni name', 'student name', 'graduate name', 'candidate name', 'fullname', 'name of student', 'name of alumni'],
  rollNo: ['alumni id', 'alumni_id', 'alumniid', 'login id', 'id', 'user id', 'member id', 'roll no', 'roll number', 'rollno', 'roll', 'regd no', 'regd number', 'reg no', 'registration no', 'registration number', 'student id', 'university roll no', 'univ roll no'],
  email: ['email', 'email id', 'email address', 'official email', 'e-mail', 'mail', 'college email', 'giet email'],
  personalEmail: ['personal email', 'alternate email', 'secondary email', 'alt email'],
  password: ['password', 'pass', 'login password', 'default password', 'pwd', 'passcode', 'alumni password', 'pin'],
  gradYear: ['grad year', 'graduation year', 'passout year', 'passing year', 'batch', 'year', 'year of passing', 'class year', 'passout', 'pass out year', 'batch year'],
  degree: ['degree', 'program', 'programme', 'course', 'qualification'],
  branch: ['branch', 'department', 'dept', 'specialization', 'stream', 'discipline', 'trade'],
  company: ['company', 'currentcompany', 'organization', 'organisation', 'employer', 'current company', 'placed company', 'workplace', 'company name', 'org'],
  jobTitle: ['job title', 'designation', 'role', 'current role', 'position', 'title', 'post'],
  industry: ['industry', 'domain', 'sector', 'field'],
  city: ['city', 'location', 'current location', 'place', 'hometown', 'town', 'city state', 'work location'],
  country: ['country', 'nation'],
  phone: ['phone', 'mobile', 'phone no', 'phone number', 'mobile no', 'mobile number', 'contact', 'contact no', 'whatsapp', 'whatsapp no', 'tel'],
  linkedin: ['linkedin', 'linkedin url', 'linkedin profile', 'linkedin link'],
  github: ['github', 'github url'],
  website: ['website', 'portfolio', 'website url'],
  headline: ['headline', 'tagline'],
  bio: ['bio', 'about', 'summary', 'profile summary', 'bio 1'],
  campusClubs: ['clubs', 'campus clubs', 'societies', 'hostel'],
  skills: ['skills', 'tech stack', 'expertise', 'key skills'],
  achievements: ['achievements', 'awards', 'honors', 'certifications'],
  photoURL: ['photo', 'profilephoto', 'photo url', 'image', 'image url', 'avatar', 'profile picture']
};

const SENSITIVE_SKIP = /password|pwd|secret|token|pin|aadhaar|pan|bank|ssn|hash|whatsapp|mobile|phone|dob|birth|marriage|clearance|date of visit|createddate|lastlogin|updateddate|updatedby|verificationstatus|privacysetting|status|gender|bio_?1|__empty/i;
const PLACEHOLDER_CELL = /^(n\/?a|na|none|nil|null|undefined|not available|not applicable|-+|_+|\.+)$/i;

function cleanCellValue(val) {
  if (val === null || val === undefined) return '';
  const cleaned = String(val).replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
  return PLACEHOLDER_CELL.test(cleaned) ? '' : cleaned;
}

function normalizeHeaderKey(header) {
  return String(header || '')
    .toLowerCase()
    .replace(/[._:/-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function detectColumnMapping(headers = [], overrides = {}) {
  const mapping = {};
  const usedFields = new Set();

  // First apply explicit overrides: { "Sheet Header": "targetField" }
  headers.forEach(h => {
    const clean = String(h || '').trim();
    if (!clean) return;
    if (overrides[clean]) {
      mapping[clean] = overrides[clean];
      usedFields.add(overrides[clean]);
    }
  });

  // Exact normalized alias match first, then substring match
  headers.forEach(h => {
    const clean = String(h || '').trim();
    if (!clean || mapping[clean]) return;
    const norm = normalizeHeaderKey(clean);
    if (!norm) return;

    for (const [field, aliases] of Object.entries(FIELD_ALIASES)) {
      if (usedFields.has(field)) continue;
      if (aliases.includes(norm)) {
        mapping[clean] = field;
        usedFields.add(field);
        return;
      }
    }
  });

  headers.forEach(h => {
    const clean = String(h || '').trim();
    if (!clean || mapping[clean]) return;
    const norm = normalizeHeaderKey(clean);
    if (!norm) return;

    for (const [field, aliases] of Object.entries(FIELD_ALIASES)) {
      if (usedFields.has(field)) continue;
      if (aliases.some(a => a.length >= 4 && (norm.includes(a) || a.includes(norm)))) {
        mapping[clean] = field;
        usedFields.add(field);
        return;
      }
    }
  });

  return mapping;
}

export function extractGradYear(rawBatch) {
  const str = String(rawBatch || '').trim();
  if (!str) return null;
  // Match ranges like "2018-2022" or "2018-22" -> take passout year
  const rangeMatch = str.match(/(19\d{2}|20\d{2})\s*[-/–to]+\s*(19\d{2}|20\d{2}|\d{2})/i);
  if (rangeMatch) {
    const end = rangeMatch[2];
    if (end.length === 2) {
      return parseInt(rangeMatch[1].slice(0, 2) + end, 10);
    }
    return parseInt(end, 10);
  }
  const singleMatch = str.match(/\b(19\d{2}|20\d{2})\b/);
  if (singleMatch) return parseInt(singleMatch[1], 10);
  const num = parseInt(str, 10);
  return (num >= 1980 && num <= 2040) ? num : null;
}

export function normalizeSpreadsheetRows(rawRows = [], customOverrides = {}) {
  if (!rawRows.length) return { mapping: {}, rows: [] };

  const headers = Array.from(
    new Set(rawRows.flatMap(r => Object.keys(r || {})))
  );
  const mapping = detectColumnMapping(headers, customOverrides);

  const normalized = [];
  for (let i = 0; i < rawRows.length; i++) {
    const src = rawRows[i];
    if (!src || typeof src !== 'object') continue;

    const item = {
      name: '',
      rollNo: '',
      email: '',
      personalEmail: '',
      password: '',
      gradYear: null,
      batchLabel: '',
      degree: '',
      branch: '',
      company: '',
      jobTitle: '',
      industry: '',
      city: '',
      country: '',
      phone: '',
      linkedin: '',
      github: '',
      website: '',
      headline: '',
      bio: '',
      campusClubs: '',
      skills: [],
      achievements: [],
      photoURL: '',
      extra: {}
    };

    for (const [header, val] of Object.entries(src)) {
      const strVal = mapping[header] === 'password'
        ? (val === null || val === undefined ? '' : String(val).trim())
        : cleanCellValue(val);
      if (!strVal) continue;

      const target = mapping[header];
      if (target) {
        if (target === 'gradYear') {
          item.batchLabel = strVal;
          item.gradYear = extractGradYear(strVal);
        } else if (target === 'skills' || target === 'achievements') {
          item[target] = strVal.split(/[,;|]/).map(s => cleanCellValue(s)).filter(Boolean);
        } else if (!item[target]) {
          item[target] = strVal;
        }
      } else if (!SENSITIVE_SKIP.test(header)) {
        item.extra[header] = strVal;
      }
    }

    if (!item.name) continue;
    normalized.push(item);
  }

  return { mapping, rows: normalized };
}
