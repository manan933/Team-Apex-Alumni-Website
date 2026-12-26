import { createClient } from '@libsql/client';
import { normalizeAcademicProgram } from './academic.mjs';
import { normalizeVisibilityMap } from './profile-fields.mjs';
import {
  ROLE_SUPER_ADMIN,
  ROLE_DEPT_ADMIN,
  ROLE_ALUMNI,
  normalizeDepartmentKey
} from './departments.mjs';

let cachedClient = null;
let schemaPromise = null;

function loadLocalEnv() {
  if (process.env.TURSO_DATABASE_URL) return;
  if (typeof process.loadEnvFile === 'function') {
    try { process.loadEnvFile('.env.local'); } catch {}
    if (!process.env.TURSO_DATABASE_URL) {
      try { process.loadEnvFile('.env'); } catch {}
    }
  }
}

export function getDb() {
  if (cachedClient) return cachedClient;
  loadLocalEnv();

  const envUrl = process.env.TURSO_DATABASE_URL;
  if (!envUrl && process.env.VERCEL) {
    throw new Error(
      'Missing TURSO_DATABASE_URL environment variable on Vercel. Add TURSO_DATABASE_URL, TURSO_AUTH_TOKEN, and SESSION_SECRET in Vercel Project Settings -> Environment Variables and redeploy.'
    );
  }

  const url = envUrl || 'file:./local-dev.db';
  const authToken = process.env.TURSO_AUTH_TOKEN || undefined;

  if (!envUrl) {
    console.warn('[DB] TURSO_DATABASE_URL not set; using local SQLite file ./local-dev.db');
  }

  cachedClient = createClient(authToken ? { url, authToken } : { url });
  return cachedClient;
}

export async function ensureSchema(db = getDb()) {
  if (schemaPromise) return schemaPromise;

  schemaPromise = (async () => {
    const requiredMasterObjects = [
      'alumni',
      'submissions',
      'project_submissions',
      'content_items',
      'donations',
      'subscribers',
      'media_blobs',
      'password_resets',
      'auth_rate_limits',
      'security_audit_logs',
      'chat_messages',
      'idx_alumni_sort',
      'idx_alumni_sys_acc',
      'idx_alumni_role',
      'idx_alumni_degree_lower',
      'idx_alumni_branch_lower',
      'idx_alumni_industry_lower',
      'idx_alumni_company_lower',
      'idx_alumni_name_lower',
      'idx_alumni_batch_label',
      'idx_content_dept',
      'idx_submissions_dept',
      'idx_chat_dept_active_created'
    ];
    const requiredAlumniCols = ['token_version', 'role', 'admin_dept', 'is_system_account', 'is_active', 'visibility_json'];
    const requiredScopedCols = ['department', 'created_by_uid'];

    const hasColumns = (rows, needed) => {
      const present = new Set(rows.map(r => String(r.name || '').toLowerCase()));
      return needed.every(col => present.has(col));
    };

    try {
      const placeholders = requiredMasterObjects.map(() => '?').join(', ');
      const [masterRs, alumniColsRs, contentColsRs, subColsRs] = await db.batch([
        {
          sql: `SELECT name FROM sqlite_master WHERE type IN ('table', 'index') AND name IN (${placeholders})`,
          args: requiredMasterObjects
        },
        { sql: 'PRAGMA table_info(alumni)', args: [] },
        { sql: 'PRAGMA table_info(content_items)', args: [] },
        { sql: 'PRAGMA table_info(submissions)', args: [] }
      ], 'read');

      if (
        masterRs.rows.length === requiredMasterObjects.length &&
        hasColumns(alumniColsRs.rows, requiredAlumniCols) &&
        hasColumns(contentColsRs.rows, requiredScopedCols) &&
        hasColumns(subColsRs.rows, requiredScopedCols)
      ) {
        return;
      }
    } catch {
    }

    const statements = [
      `CREATE TABLE IF NOT EXISTS alumni (
        uid TEXT PRIMARY KEY,
        roll_no TEXT UNIQUE,
        email TEXT UNIQUE,
        password_hash TEXT NOT NULL,
        name TEXT NOT NULL,
        grad_year INTEGER,
        batch_label TEXT DEFAULT '',
        degree TEXT DEFAULT '',
        branch TEXT DEFAULT '',
        verified INTEGER NOT NULL DEFAULT 1,
        featured INTEGER NOT NULL DEFAULT 0,
        is_admin INTEGER NOT NULL DEFAULT 0,
        role TEXT NOT NULL DEFAULT 'alumni',
        admin_dept TEXT DEFAULT '',
        is_system_account INTEGER NOT NULL DEFAULT 0,
        is_active INTEGER NOT NULL DEFAULT 1,
        profile_complete INTEGER NOT NULL DEFAULT 0,
        photo_url TEXT DEFAULT '',
        headline TEXT DEFAULT '',
        job_title TEXT DEFAULT '',
        company TEXT DEFAULT '',
        industry TEXT DEFAULT '',
        city TEXT DEFAULT '',
        country TEXT DEFAULT '',
        experience_years TEXT DEFAULT '',
        bio TEXT DEFAULT '',
        skills_json TEXT DEFAULT '[]',
        achievements_json TEXT DEFAULT '[]',
        career_history_json TEXT DEFAULT '[]',
        higher_studies_json TEXT DEFAULT '[]',
        campus_clubs TEXT DEFAULT '',
        linkedin TEXT DEFAULT '',
        github TEXT DEFAULT '',
        website TEXT DEFAULT '',
        twitter TEXT DEFAULT '',
        instagram TEXT DEFAULT '',
        phone TEXT DEFAULT '',
        personal_email TEXT DEFAULT '',
        show_phone INTEGER NOT NULL DEFAULT 0,
        show_email INTEGER NOT NULL DEFAULT 0,
        open_to_mentor INTEGER NOT NULL DEFAULT 0,
        open_to_hire INTEGER NOT NULL DEFAULT 0,
        open_to_speak INTEGER NOT NULL DEFAULT 0,
        token_version INTEGER NOT NULL DEFAULT 1,
        extra_json TEXT DEFAULT '{}',
        visibility_json TEXT DEFAULT '{}',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS idx_alumni_year ON alumni(grad_year)`,
      `CREATE INDEX IF NOT EXISTS idx_alumni_industry ON alumni(industry)`,
      `CREATE INDEX IF NOT EXISTS idx_alumni_name ON alumni(name)`,
      `CREATE INDEX IF NOT EXISTS idx_alumni_roll_lower ON alumni(LOWER(roll_no))`,
      `CREATE INDEX IF NOT EXISTS idx_alumni_uid_lower ON alumni(LOWER(uid))`,
      `CREATE INDEX IF NOT EXISTS idx_alumni_company ON alumni(company)`,
      `CREATE INDEX IF NOT EXISTS idx_alumni_branch ON alumni(branch)`,
      `CREATE INDEX IF NOT EXISTS idx_alumni_degree ON alumni(degree)`,
      `CREATE INDEX IF NOT EXISTS idx_alumni_city ON alumni(city)`,
      `CREATE INDEX IF NOT EXISTS idx_alumni_sort ON alumni(featured DESC, profile_complete DESC, grad_year DESC, name ASC)`,

      `CREATE TABLE IF NOT EXISTS submissions (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        category TEXT DEFAULT 'Campus',
        excerpt TEXT DEFAULT '',
        body TEXT DEFAULT '',
        image_url TEXT DEFAULT '',
        author_name TEXT DEFAULT 'GIET Alumni Contributor',
        author_uid TEXT DEFAULT '',
        author_role TEXT DEFAULT 'Alumni Contributor',
        department TEXT DEFAULT '',
        created_by_uid TEXT DEFAULT '',
        status TEXT NOT NULL DEFAULT 'pending',
        created_at TEXT NOT NULL,
        reviewed_at TEXT
      )`,
      `CREATE INDEX IF NOT EXISTS idx_submissions_status ON submissions(status, created_at)`,
      `CREATE INDEX IF NOT EXISTS idx_submissions_author ON submissions(author_uid)`,

      `CREATE TABLE IF NOT EXISTS project_submissions (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        badge_text TEXT DEFAULT '',
        category TEXT DEFAULT 'Research',
        organizer_or_role TEXT DEFAULT '',
        submitter_email TEXT DEFAULT '',
        description TEXT DEFAULT '',
        body TEXT DEFAULT '',
        image_url TEXT DEFAULT '',
        department TEXT DEFAULT '',
        status TEXT NOT NULL DEFAULT 'pending',
        created_at TEXT NOT NULL,
        reviewed_at TEXT
      )`,
      `CREATE INDEX IF NOT EXISTS idx_proj_subs_status ON project_submissions(status, created_at)`,
      `CREATE INDEX IF NOT EXISTS idx_proj_subs_dept ON project_submissions(department, status)`,

      `CREATE TABLE IF NOT EXISTS content_items (
        id TEXT PRIMARY KEY,
        section TEXT NOT NULL,
        sort_order INTEGER NOT NULL DEFAULT 0,
        title TEXT DEFAULT '',
        subtitle TEXT DEFAULT '',
        category TEXT DEFAULT '',
        badge_text TEXT DEFAULT '',
        date_label TEXT DEFAULT '',
        time_label TEXT DEFAULT '',
        location TEXT DEFAULT '',
        organizer_or_role TEXT DEFAULT '',
        company_or_org TEXT DEFAULT '',
        batch_label TEXT DEFAULT '',
        amount_inr INTEGER DEFAULT 0,
        description TEXT DEFAULT '',
        body TEXT DEFAULT '',
        image_url TEXT DEFAULT '',
        media_url TEXT DEFAULT '',
        embed_id TEXT DEFAULT '',
        external_url TEXT DEFAULT '',
        status_badge TEXT DEFAULT '',
        verified INTEGER NOT NULL DEFAULT 1,
        department TEXT DEFAULT '',
        created_by_uid TEXT DEFAULT '',
        metadata_json TEXT DEFAULT '{}',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS idx_content_section ON content_items(section, sort_order)`,

      `CREATE TABLE IF NOT EXISTS donations (
        id TEXT PRIMARY KEY,
        serial TEXT DEFAULT '',
        name TEXT NOT NULL,
        batch TEXT DEFAULT '',
        email TEXT DEFAULT '',
        organization TEXT DEFAULT '',
        location TEXT DEFAULT '',
        amount INTEGER NOT NULL DEFAULT 0,
        fund TEXT DEFAULT '',
        donation_type TEXT DEFAULT 'Alumni Contribution',
        payment_method TEXT DEFAULT '',
        is_anonymous INTEGER NOT NULL DEFAULT 0,
        verified INTEGER NOT NULL DEFAULT 1,
        payment_status TEXT DEFAULT 'SUCCESS',
        created_at TEXT NOT NULL
      )`,

      `CREATE TABLE IF NOT EXISTS subscribers (
        id TEXT PRIMARY KEY,
        email TEXT UNIQUE NOT NULL,
        subscribed_at TEXT NOT NULL
      )`,

      `CREATE TABLE IF NOT EXISTS media_blobs (
        id TEXT PRIMARY KEY,
        mime TEXT NOT NULL,
        data_base64 TEXT NOT NULL,
        size INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      )`,

      `CREATE TABLE IF NOT EXISTS password_resets (
        id TEXT PRIMARY KEY,
        uid TEXT NOT NULL,
        token_hash TEXT NOT NULL UNIQUE,
        attempts INTEGER NOT NULL DEFAULT 0,
        max_attempts INTEGER NOT NULL DEFAULT 5,
        ip_hash TEXT DEFAULT '',
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        used_at TEXT
      )`,
      `CREATE INDEX IF NOT EXISTS idx_pwd_resets_uid ON password_resets(uid, created_at)`,
      `CREATE INDEX IF NOT EXISTS idx_pwd_resets_token ON password_resets(token_hash)`,

      `CREATE TABLE IF NOT EXISTS auth_rate_limits (
        key TEXT PRIMARY KEY,
        count INTEGER NOT NULL DEFAULT 0,
        window_start INTEGER NOT NULL,
        blocked_until INTEGER NOT NULL DEFAULT 0
      )`,

      `CREATE TABLE IF NOT EXISTS security_audit_logs (
        id TEXT PRIMARY KEY,
        uid TEXT DEFAULT '',
        event_type TEXT NOT NULL,
        success INTEGER NOT NULL DEFAULT 0,
        ip_hash TEXT DEFAULT '',
        user_agent TEXT DEFAULT '',
        details TEXT DEFAULT '',
        created_at TEXT NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS idx_audit_uid ON security_audit_logs(uid, created_at)`,
      `CREATE INDEX IF NOT EXISTS idx_audit_type ON security_audit_logs(event_type, created_at)`,

      `CREATE TABLE IF NOT EXISTS chat_messages (
        id TEXT PRIMARY KEY,
        department TEXT NOT NULL,
        sender_uid TEXT NOT NULL,
        sender_name TEXT NOT NULL,
        sender_roll_no TEXT DEFAULT '',
        sender_role TEXT NOT NULL DEFAULT 'alumni',
        sender_grad_year INTEGER,
        sender_photo_url TEXT DEFAULT '',
        message TEXT NOT NULL,
        is_deleted INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS idx_chat_dept_created ON chat_messages(department, created_at)`,
      `CREATE INDEX IF NOT EXISTS idx_chat_dept_active_created ON chat_messages(department, is_deleted, created_at)`
    ];

    await db.batch(statements.map(sql => ({ sql, args: [] })), 'write');

    const [postAlumniCols, postContentCols, postSubCols] = await db.batch([
      { sql: 'PRAGMA table_info(alumni)', args: [] },
      { sql: 'PRAGMA table_info(content_items)', args: [] },
      { sql: 'PRAGMA table_info(submissions)', args: [] }
    ], 'read');

    const colSet = (rs) => new Set(rs.rows.map(col => String(col.name || '').toLowerCase()));
    const alumniColSet = colSet(postAlumniCols);
    const contentColSet = colSet(postContentCols);
    const subColSet = colSet(postSubCols);

    const migrationStatements = [];
    const queueIfMissing = (set, colName, alterSql) => {
      if (!set.has(colName.toLowerCase())) {
        migrationStatements.push({ sql: alterSql, args: [] });
      }
    };

    queueIfMissing(alumniColSet, 'token_version', 'ALTER TABLE alumni ADD COLUMN token_version INTEGER NOT NULL DEFAULT 1');
    queueIfMissing(alumniColSet, 'role', "ALTER TABLE alumni ADD COLUMN role TEXT NOT NULL DEFAULT 'alumni'");
    queueIfMissing(alumniColSet, 'admin_dept', "ALTER TABLE alumni ADD COLUMN admin_dept TEXT DEFAULT ''");
    queueIfMissing(alumniColSet, 'is_system_account', 'ALTER TABLE alumni ADD COLUMN is_system_account INTEGER NOT NULL DEFAULT 0');
    queueIfMissing(alumniColSet, 'is_active', 'ALTER TABLE alumni ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1');
    queueIfMissing(alumniColSet, 'visibility_json', "ALTER TABLE alumni ADD COLUMN visibility_json TEXT DEFAULT '{}'");
    queueIfMissing(contentColSet, 'department', "ALTER TABLE content_items ADD COLUMN department TEXT DEFAULT ''");
    queueIfMissing(contentColSet, 'created_by_uid', "ALTER TABLE content_items ADD COLUMN created_by_uid TEXT DEFAULT ''");
    queueIfMissing(subColSet, 'department', "ALTER TABLE submissions ADD COLUMN department TEXT DEFAULT ''");
    queueIfMissing(subColSet, 'created_by_uid', "ALTER TABLE submissions ADD COLUMN created_by_uid TEXT DEFAULT ''");

    const postIndexSqls = [
      'CREATE INDEX IF NOT EXISTS idx_alumni_sys_acc ON alumni(is_system_account, role)',
      'CREATE INDEX IF NOT EXISTS idx_alumni_role ON alumni(role, admin_dept)',
      'CREATE INDEX IF NOT EXISTS idx_alumni_degree_lower ON alumni(LOWER(degree))',
      'CREATE INDEX IF NOT EXISTS idx_alumni_branch_lower ON alumni(LOWER(branch))',
      'CREATE INDEX IF NOT EXISTS idx_alumni_industry_lower ON alumni(LOWER(industry))',
      'CREATE INDEX IF NOT EXISTS idx_alumni_company_lower ON alumni(LOWER(company))',
      'CREATE INDEX IF NOT EXISTS idx_alumni_name_lower ON alumni(LOWER(name))',
      'CREATE INDEX IF NOT EXISTS idx_alumni_batch_label ON alumni(batch_label)',
      'CREATE INDEX IF NOT EXISTS idx_content_dept ON content_items(section, department)',
      'CREATE INDEX IF NOT EXISTS idx_submissions_dept ON submissions(department, created_at)'
    ];
    postIndexSqls.forEach(sql => migrationStatements.push({ sql, args: [] }));

    await db.batch(migrationStatements, 'write');
  })().catch(err => {
    schemaPromise = null;
    throw err;
  });

  return schemaPromise;
}

export function safeJsonParse(raw, fallback) {
  if (!raw) return fallback;
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function normalizeAccountRole(row) {
  if (!row) return ROLE_ALUMNI;
  const rawRole = String(row.role || '').trim().toLowerCase();
  const adminDept = normalizeDepartmentKey(row.admin_dept || row.adminDept || '');
  if (rawRole === ROLE_SUPER_ADMIN) return ROLE_SUPER_ADMIN;
  if (rawRole === ROLE_DEPT_ADMIN) {
    return adminDept ? ROLE_DEPT_ADMIN : ROLE_ALUMNI;
  }
  if (Number(row.is_admin) === 1 && (!rawRole || rawRole === ROLE_ALUMNI)) {
    return ROLE_SUPER_ADMIN;
  }
  return ROLE_ALUMNI;
}

export function serializeAlumnus(row, { includePrivate = false } = {}) {
  if (!row) return null;
  const visibility = normalizeVisibilityMap(
    safeJsonParse(row.visibility_json, {}),
    Boolean(Number(row.show_phone)),
    Boolean(Number(row.show_email))
  );
  const showPhone = Boolean(visibility.phone);
  const showEmail = Boolean(visibility.email);
  const isShown = (key) => includePrivate || visibility[key] !== false;

  const skills = safeJsonParse(row.skills_json, []);
  const achievements = safeJsonParse(row.achievements_json, []);
  const careerHistory = safeJsonParse(row.career_history_json, []);
  const higherStudies = safeJsonParse(row.higher_studies_json, []);
  const rawExtra = safeJsonParse(row.extra_json, {});
  const acad = normalizeAcademicProgram(row.degree, row.branch, row.roll_no);
  const role = normalizeAccountRole(row);
  const adminDept = role === ROLE_DEPT_ADMIN ? normalizeDepartmentKey(row.admin_dept) : '';
  const isAdmin = role === ROLE_SUPER_ADMIN || role === ROLE_DEPT_ADMIN;

  const rawDegreeVal = acad.programme || (row.degree || '');
  const rawBranchVal = acad.programme ? acad.course : (row.branch || '');
  const degreeOut = isShown('degree') ? rawDegreeVal : '';
  const branchOut = isShown('branch') ? rawBranchVal : '';
  const badgeOut = (isShown('degree') && isShown('branch'))
    ? acad.badge
    : [degreeOut, branchOut].filter(Boolean).join(' ');

  const extraOut = {};
  if (rawExtra && typeof rawExtra === 'object' && !Array.isArray(rawExtra)) {
    for (const [k, v] of Object.entries(rawExtra)) {
      if (v !== undefined && v !== null && String(v).trim() !== '' && isShown(k)) {
        extraOut[k] = v;
      }
    }
  }

  return {
    uid: row.uid,
    rollNo: includePrivate ? (row.roll_no || '') : '',
    name: row.name || '',
    email: isShown('email') ? (row.email || '') : '',
    personalEmail: isShown('email') ? (row.personal_email || '') : '',
    phone: isShown('phone') ? (row.phone || '') : '',
    gradYear: (isShown('gradYear') && row.grad_year) ? Number(row.grad_year) : null,
    batchLabel: isShown('gradYear') ? (row.batch_label || (row.grad_year ? String(row.grad_year) : '')) : '',
    degree: degreeOut,
    branch: branchOut,
    academicBadge: badgeOut,
    verified: Boolean(Number(row.verified)),
    featured: Boolean(Number(row.featured)),
    isAdmin,
    isSuperAdmin: role === ROLE_SUPER_ADMIN,
    role,
    adminDept,
    isSystemAccount: Boolean(Number(row.is_system_account)),
    isActive: row.is_active === undefined || row.is_active === null ? true : Boolean(Number(row.is_active)),
    profileComplete: Boolean(Number(row.profile_complete)),
    photoURL: isShown('photoURL') ? (row.photo_url || '') : '',
    headline: isShown('headline') ? (row.headline || '') : '',
    jobTitle: isShown('jobTitle') ? (row.job_title || '') : '',
    company: isShown('company') ? (row.company || '') : '',
    industry: isShown('industry') ? (row.industry || '') : '',
    city: isShown('city') ? (row.city || '') : '',
    country: isShown('country') ? (row.country || '') : '',
    experienceYears: isShown('experienceYears') ? (row.experience_years || '') : '',
    bio: isShown('bio') ? (row.bio || '') : '',
    skills: (isShown('skills') && Array.isArray(skills)) ? skills : [],
    achievements: (isShown('achievements') && Array.isArray(achievements)) ? achievements : [],
    careerHistory: (isShown('careerHistory') && Array.isArray(careerHistory)) ? careerHistory : [],
    higherStudies: (isShown('higherStudies') && Array.isArray(higherStudies)) ? higherStudies : [],
    campusClubs: isShown('campusClubs') ? (row.campus_clubs || '') : '',
    linkedin: isShown('linkedin') ? (row.linkedin || '') : '',
    github: isShown('github') ? (row.github || '') : '',
    website: isShown('website') ? (row.website || '') : '',
    twitter: isShown('social') ? (row.twitter || '') : '',
    instagram: isShown('instagram') ? (row.instagram || '') : '',
    showPhone,
    showEmail,
    openToMentor: isShown('availability') ? Boolean(Number(row.open_to_mentor)) : false,
    openToHire: isShown('availability') ? Boolean(Number(row.open_to_hire)) : false,
    openToSpeak: isShown('availability') ? Boolean(Number(row.open_to_speak)) : false,
    extra: extraOut,
    visibility: includePrivate ? visibility : {},
    createdAt: row.created_at || '',
    updatedAt: row.updated_at || ''
  };
}

export function serializeContentItem(row) {
  if (!row) return null;
  return {
    id: row.id,
    section: row.section,
    sortOrder: Number(row.sort_order || 0),
    title: row.title || '',
    subtitle: row.subtitle || '',
    category: row.category || '',
    badgeText: row.badge_text || '',
    dateLabel: row.date_label || '',
    timeLabel: row.time_label || '',
    location: row.location || '',
    organizerOrRole: row.organizer_or_role || '',
    companyOrOrg: row.company_or_org || '',
    batchLabel: row.batch_label || '',
    amountInr: Number(row.amount_inr || 0),
    description: row.description || '',
    body: row.body || '',
    imageURL: row.image_url || '',
    mediaUrl: row.media_url || '',
    embedId: row.embed_id || '',
    externalUrl: row.external_url || '',
    statusBadge: row.status_badge || '',
    verified: Boolean(Number(row.verified)),
    department: normalizeDepartmentKey(row.department || ''),
    createdByUid: row.created_by_uid || '',
    metadata: safeJsonParse(row.metadata_json, {}),
    createdAt: row.created_at || '',
    updatedAt: row.updated_at || ''
  };
}

export function serializeSubmission(row) {
  if (!row) return null;
  return {
    id: row.id,
    title: row.title || '',
    category: row.category || 'Campus',
    excerpt: row.excerpt || '',
    body: row.body || '',
    imageURL: row.image_url || '',
    authorName: row.author_name || 'GIET Alumni Contributor',
    authorUid: row.author_uid || '',
    authorRole: row.author_role || 'Alumni Contributor',
    department: normalizeDepartmentKey(row.department || ''),
    createdByUid: row.created_by_uid || '',
    status: row.status || 'pending',
    createdAt: row.created_at || '',
    reviewedAt: row.reviewed_at || null
  };
}

export function serializeProjectSubmission(row) {
  if (!row) return null;
  return {
    id: row.id,
    title: row.title || '',
    badgeText: row.badge_text || '',
    category: row.category || 'Research',
    organizerOrRole: row.organizer_or_role || '',
    submitterEmail: row.submitter_email || '',
    description: row.description || '',
    body: row.body || '',
    imageURL: row.image_url || '',
    department: normalizeDepartmentKey(row.department || ''),
    status: row.status || 'pending',
    createdAt: row.created_at || '',
    reviewedAt: row.reviewed_at || null
  };
}

export function serializeChatMessage(row, { includePrivate = false } = {}) {
  if (!row) return null;
  return {
    id: row.id,
    department: normalizeDepartmentKey(row.department || ''),
    senderUid: row.sender_uid || '',
    senderName: row.sender_name || 'GIET Member',
    senderRollNo: includePrivate ? (row.sender_roll_no || '') : '',
    senderRole: row.sender_role || 'alumni',
    senderGradYear: row.sender_grad_year ? Number(row.sender_grad_year) : null,
    senderPhotoUrl: row.sender_photo_url || '',
    message: row.message || '',
    isDeleted: Boolean(Number(row.is_deleted)),
    createdAt: row.created_at || ''
  };
}
