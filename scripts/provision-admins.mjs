/**
 * ==========================================================================
 * PROVISION SUPER ADMIN & ACADEMIC DEPARTMENT ADMIN ACCOUNTS
 * Usage:
 *   node --env-file=.env scripts/provision-admins.mjs [--rotate] [--dry-run]
 *
 * Security notes:
 * - Zero plaintext passwords are stored or hardcoded in source code.
 * - Cryptographically random passwords are generated per run using node:crypto,
 *   verified against password policy, and stored hashed (scrypt + random salt)
 *   into Turso DB with `is_system_account = 1` so admin logins never appear in
 *   the public Alumni Directory, Home Spotlight, or alumni statistics.
 * - Pass `--rotate` to regenerate passwords & revoke old tokens for existing admins.
 * ==========================================================================
 */

import crypto from 'node:crypto';
import { getDb, ensureSchema } from '../lib/db.mjs';
import { hashPasswordAsync, validatePasswordStrength } from '../lib/security.mjs';
import {
  DEPARTMENT_SPECS,
  ROLE_SUPER_ADMIN,
  ROLE_DEPT_ADMIN
} from '../lib/departments.mjs';

const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const LOWER = 'abcdefghijkmnopqrstuvwxyz';
const DIGITS = '23456789';
const SYMBOLS = '@#$!%';
const ALL_CHARS = UPPER + LOWER + DIGITS + SYMBOLS;

function pickChar(alphabet) {
  return alphabet[crypto.randomInt(0, alphabet.length)];
}

function generateStrongRandomPassword(length = 14, context = {}) {
  for (let attempt = 0; attempt < 25; attempt++) {
    const chars = [
      pickChar(UPPER),
      pickChar(UPPER),
      pickChar(LOWER),
      pickChar(LOWER),
      pickChar(DIGITS),
      pickChar(DIGITS),
      pickChar(SYMBOLS)
    ];
    while (chars.length < length) {
      chars.push(pickChar(ALL_CHARS));
    }
    // Fisher-Yates shuffle with CSPRNG
    for (let i = chars.length - 1; i > 0; i--) {
      const j = crypto.randomInt(0, i + 1);
      [chars[i], chars[j]] = [chars[j], chars[i]];
    }
    const candidate = chars.join('');
    if (validatePasswordStrength(candidate, context).ok) {
      return candidate;
    }
  }
  throw new Error('Failed to generate compliant random password.');
}

function parseFlags(argv) {
  return {
    rotate: argv.includes('--rotate') || argv.includes('--force'),
    dryRun: argv.includes('--dry-run')
  };
}

export function buildAdminRosterSpecs() {
  const roster = [
    {
      uid: 'sys-admin-super',
      loginId: 'ADMIN-SUPER',
      name: 'University Portal Super Admin',
      email: 'superadmin@giet.edu',
      role: ROLE_SUPER_ADMIN,
      adminDept: '',
      scopeLabel: 'Main Super Admin (Full God-Level Portal Access)',
      branches: ['All University Departments & Governance Sections']
    }
  ];

  for (const dept of DEPARTMENT_SPECS) {
    roster.push({
      uid: `sys-admin-${dept.key.toLowerCase()}`,
      loginId: dept.loginId,
      name: `${dept.name} Admin`,
      email: dept.email,
      role: ROLE_DEPT_ADMIN,
      adminDept: dept.key,
      scopeLabel: `${dept.name} (${dept.shortLabel})`,
      branches: dept.branches
    });
  }

  return roster;
}

export async function provisionAdminAccounts(db, { rotate = false, dryRun = false } = {}) {
  const roster = buildAdminRosterSpecs();
  const existingRs = await db.execute({
    sql: "SELECT uid, roll_no, email, role, admin_dept, COALESCE(token_version, 1) AS token_version, created_at FROM alumni WHERE COALESCE(is_system_account, 0) = 1 OR role IN ('super_admin', 'dept_admin')",
    args: []
  });

  const byUid = new Map();
  const byRoll = new Map();
  for (const row of existingRs.rows) {
    byUid.set(row.uid, row);
    if (row.roll_no) byRoll.set(String(row.roll_no).toUpperCase(), row);
  }

  const now = new Date().toISOString();
  const results = [];

  for (const spec of roster) {
    const existing = byUid.get(spec.uid) || byRoll.get(spec.loginId) || null;
    const uid = existing?.uid || spec.uid;
    const willSetPassword = !existing || rotate;
    const plainPassword = willSetPassword
      ? generateStrongRandomPassword(14, { alumniId: spec.loginId, name: spec.name, email: spec.email })
      : null;

    if (!dryRun) {
      if (existing) {
        const nextTv = willSetPassword ? (Number(existing.token_version || 1) + 1) : Number(existing.token_version || 1);
        const passwordHash = willSetPassword ? await hashPasswordAsync(plainPassword) : null;

        await db.execute({
          sql: willSetPassword
            ? `UPDATE alumni SET
                 roll_no = ?, email = ?, password_hash = ?, name = ?,
                 is_admin = 1, role = ?, admin_dept = ?, is_system_account = 1,
                 is_active = 1, token_version = ?, updated_at = ?
               WHERE uid = ?`
            : `UPDATE alumni SET
                 roll_no = ?, email = ?, name = ?,
                 is_admin = 1, role = ?, admin_dept = ?, is_system_account = 1,
                 is_active = 1, updated_at = ?
               WHERE uid = ?`,
          args: willSetPassword
            ? [spec.loginId, spec.email, passwordHash, spec.name, spec.role, spec.adminDept, nextTv, now, uid]
            : [spec.loginId, spec.email, spec.name, spec.role, spec.adminDept, now, uid]
        });
      } else {
        const passwordHash = await hashPasswordAsync(plainPassword);
        await db.execute({
          sql: `INSERT INTO alumni (
            uid, roll_no, email, password_hash, name, grad_year, batch_label,
            degree, branch, verified, featured, is_admin, role, admin_dept,
            is_system_account, is_active, profile_complete, token_version, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, NULL, '', '', '', 1, 0, 1, ?, ?, 1, 1, 0, 1, ?, ?)`,
          args: [uid, spec.loginId, spec.email, passwordHash, spec.name, spec.role, spec.adminDept, now, now]
        });
      }
    }

    results.push({
      uid,
      role: spec.role,
      adminDept: spec.adminDept || 'ALL',
      scopeLabel: spec.scopeLabel,
      branches: spec.branches,
      loginId: spec.loginId,
      status: existing ? (willSetPassword ? 'rotated' : 'kept') : 'created',
      password: plainPassword || '(unchanged — pass --rotate to regenerate)'
    });
  }

  return results;
}

const isCli = process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop());
if (isCli) {
  const flags = parseFlags(process.argv.slice(2));
  const db = getDb();
  try {
    await ensureSchema(db);
    const out = await provisionAdminAccounts(db, flags);
    console.log(flags.dryRun ? '[DRY RUN] Admin roster preview:' : `Provisioned ${out.length} admin accounts (hashed with scrypt):`);
    console.log(JSON.stringify(out, null, 2));
  } finally {
    try { db.close?.(); } catch {}
  }
}
