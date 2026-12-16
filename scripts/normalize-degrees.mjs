/**
 * ==========================================================================
 * ONE-TIME / IDEMPOTENT DB ACADEMIC PROGRAMME & COURSE NORMALIZER
 * Updates only `degree` and `branch` columns where missing or non-canonical
 * so every card, filter, and search query uses clean "PROGRAMME COURSE"
 * (e.g. "BTECH CSE", "BTECH EE", "MTECH SE", "MSC CHEM", "BSC AGRI", "MBA").
 * Usage:
 *   node --env-file=.env scripts/normalize-degrees.mjs --dry-run
 *   node --env-file=.env scripts/normalize-degrees.mjs
 * ==========================================================================
 */

import { getDb, ensureSchema } from '../lib/db.mjs';
import { normalizeAcademicProgram } from '../lib/academic.mjs';

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  const db = getDb();
  await ensureSchema(db);

  const rs = await db.execute({
    sql: 'SELECT uid, roll_no, degree, branch FROM alumni',
    args: []
  });

  const updates = [];
  for (const row of rs.rows) {
    const oldDeg = row.degree || '';
    const oldBr = row.branch || '';
    const acad = normalizeAcademicProgram(oldDeg, oldBr, row.roll_no);
    const nextDeg = acad.programme || oldDeg;
    const nextBr = acad.programme ? acad.course : oldBr;

    if (nextDeg !== oldDeg || nextBr !== oldBr) {
      updates.push({
        uid: row.uid,
        oldPair: `${oldDeg} | ${oldBr}`,
        nextDeg,
        nextBr,
        badge: acad.badge
      });
    }
  }

  console.log(`Scanned ${rs.rows.length} alumni rows; ${updates.length} rows need academic normalization.`);
  console.log('Sample transitions:', updates.slice(0, 12));

  if (dryRun || !updates.length) {
    console.log(dryRun ? '[Dry Run] No DB writes performed.' : 'Already normalized!');
    return;
  }

  for (let i = 0; i < updates.length; i += 250) {
    const chunk = updates.slice(i, i + 250);
    await db.batch(
      chunk.map(u => ({
        sql: 'UPDATE alumni SET degree = ?, branch = ? WHERE uid = ?',
        args: [u.nextDeg, u.nextBr, u.uid]
      })),
      'write'
    );
    if ((i + chunk.length) % 2500 < 250 || i + chunk.length === updates.length) {
      console.log(`Updated ${Math.min(i + chunk.length, updates.length)} / ${updates.length}...`);
    }
  }

  console.log('Academic normalization complete!');
}

main().catch(err => {
  console.error('[Normalize Degrees Error]:', err);
  process.exit(1);
});
