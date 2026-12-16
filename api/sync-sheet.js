/**
 * ==========================================================================
 * VERCEL API & CRON: /api/sync-sheet
 * Strictly read-only Google Sheet sync -> non-destructive Turso alumni merge.
 *   GET  /api/sync-sheet?mode=status -> Returns config state & last sync summary
 *   GET  /api/sync-sheet             -> Automated Vercel Cron sync (Bearer CRON_SECRET)
 *   POST /api/sync-sheet             -> Manual Admin Studio "Sync Google Sheet Now"
 * ==========================================================================
 */

import { getDb, ensureSchema, safeJsonParse } from '../lib/db.mjs';
import {
  guardAdminVerified,
  verifySameOrigin,
  constantTimeEqual,
  logSecurityEvent,
  sendJson
} from '../lib/security.mjs';
import { fetchGoogleSheetRows, syncAlumniRowsToDb } from '../lib/sheet-sync.mjs';

function isAuthorizedCronGet(req) {
  const cronSecret = String(process.env.CRON_SECRET || '').trim();
  const authHeader = String(req.headers?.authorization || '').trim();

  if (cronSecret) {
    return constantTimeEqual(authHeader, `Bearer ${cronSecret}`);
  }
  return String(req.headers?.['x-vercel-cron'] || '') === '1';
}

async function getLastSyncStatus(db) {
  try {
    const rs = await db.execute({
      sql: `SELECT success, details, created_at FROM security_audit_logs
            WHERE event_type = 'sheet_sync'
            ORDER BY created_at DESC LIMIT 1`,
      args: []
    });
    if (!rs.rows.length) return null;
    const row = rs.rows[0];
    const parsedDetails = safeJsonParse(row.details, null);
    return {
      success: Boolean(Number(row.success)),
      syncedAt: row.created_at,
      ...(parsedDetails && typeof parsedDetails === 'object' ? parsedDetails : { message: row.details || '' })
    };
  } catch {
    return null;
  }
}

export default async function handler(req, res) {
  const url = new URL(req.url || '/', 'http://localhost');
  const mode = (url.searchParams.get('mode') || '').toLowerCase();

  try {
    const db = getDb();
    await ensureSchema(db);

    const gsheetUrl = String(process.env.ALUMNI_GSHEET_URL || '').trim();
    const gsheetTab = String(process.env.ALUMNI_GSHEET_TAB || '').trim();
    const gsheetGid = String(process.env.ALUMNI_GSHEET_GID || '').trim();

    if (req.method === 'GET' && mode === 'status') {
      const guard = await guardAdminVerified(req, db, { requireSuperAdmin: true });
      if (!guard.ok) {
        return sendJson(res, guard.status || 401, { error: guard.error || 'Unauthorized' });
      }
      const lastSync = await getLastSyncStatus(db);
      return sendJson(res, 200, {
        ok: true,
        configured: Boolean(gsheetUrl),
        hasCronSecret: Boolean(process.env.CRON_SECRET),
        lastSync
      });
    }

    if (req.method === 'GET') {
      const cronOk = isAuthorizedCronGet(req);
      if (!cronOk) {
        if (process.env.CRON_SECRET) {
          return sendJson(res, 401, { error: 'Unauthorized cron sync request.' });
        }
        const guard = await guardAdminVerified(req, db, { requireSuperAdmin: true });
        if (!guard.ok) {
          return sendJson(res, guard.status || 401, { error: guard.error || 'Unauthorized' });
        }
      }
    } else if (req.method === 'POST') {
      const originCheck = verifySameOrigin(req);
      if (!originCheck.ok) {
        return sendJson(res, 403, { error: originCheck.error });
      }
      const guard = await guardAdminVerified(req, db, { requireSuperAdmin: true });
      if (!guard.ok) {
        return sendJson(res, guard.status || 401, { error: guard.error || 'Unauthorized' });
      }
    } else {
      return sendJson(res, 405, { error: 'Method not allowed.' });
    }

    if (!gsheetUrl) {
      return sendJson(res, 400, {
        error: 'ALUMNI_GSHEET_URL environment variable is not configured. Add your college Google Sheet link in .env / Vercel Environment Variables.'
      });
    }

    const parsed = await fetchGoogleSheetRows(gsheetUrl, {
      sheetName: gsheetTab,
      gid: gsheetGid
    });

    if (!parsed.rows.length) {
      await logSecurityEvent(db, req, {
        eventType: 'sheet_sync',
        success: false,
        details: JSON.stringify({ error: 'No valid alumni rows found in sheet.', sheetName: parsed.sheetName })
      });
      return sendJson(res, 422, { error: 'No valid alumni rows with a Name column were found in the Google Sheet.' });
    }

    const result = await syncAlumniRowsToDb(db, parsed.rows, { overwritePasswords: false });
    const cntRs = await db.execute({ sql: 'SELECT COUNT(*) AS total FROM alumni WHERE COALESCE(is_system_account, 0) = 0', args: [] });
    const totalInDb = Number(cntRs.rows[0]?.total || 0);

    const summary = {
      sheetName: parsed.sheetName,
      totalParsed: result.totalParsed,
      uniqueRecords: result.uniqueRecords,
      inserted: result.inserted,
      updated: result.updated,
      skippedUnchanged: result.skippedUnchanged,
      totalInDb
    };

    await logSecurityEvent(db, req, {
      eventType: 'sheet_sync',
      success: true,
      details: JSON.stringify(summary)
    });

    return sendJson(res, 200, {
      ok: true,
      ...summary,
      syncedAt: result.syncedAt
    });
  } catch (err) {
    console.error('[/api/sync-sheet] Error:', err);
    return sendJson(res, err?.statusCode || 500, { error: err.message || 'Google Sheet sync failed.' });
  }
}
