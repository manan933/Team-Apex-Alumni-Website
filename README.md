# GIET University Alumni Network

Official alumni website for GIET University, Gunupur (Odisha), built with vanilla HTML, CSS, ES Modules, and backed by **Turso (libSQL)** + **Vercel Serverless Functions (`/api/*`)** + **Vercel Blob**.

## Architecture

- **Frontend:** Static multi-page HTML/CSS/JS with PWA offline shell (`sw.js`, `manifest.json`)
- **Backend API (`/api/*`):**
  - `api/auth.js`: Sign in (Alumni ID + `scrypt`-hashed password only), sign up, session cookie (`HttpOnly`), password updates
  - `api/alumni.js`: Directory listing/filtering, conditional dossier endpoint, and self-service profile updates (all optional fields + portrait photo)
  - `api/content.js`: Unified DB-driven feed for Home, News & Gazette, Events, Videos, Donate, and community story/donation/subscriber endpoints
  - `api/upload.js` + `api/media.js`: Image uploader (Vercel Blob primary, Turso `media_blobs` fallback)
  - `api/admin.js`: Role-based CMS studio (`super_admin` full portal + admin account governance; `dept_admin` scoped strictly to their department's events, news, videos, placements, submissions, and department alumni)
  - `api/sync-sheet.js`: Read-only Google Sheet sync endpoint for daily Vercel Cron and Super Admin Studio sync (never modifies source sheets; preserves existing alumni-edited fields)
- **Database Schema & Importer (`lib/`, `scripts/`):**
  - `lib/db.mjs`: Turso client, schema setup, non-destructive role/department migrations, privacy-safe serializers
  - `lib/departments.mjs`: Shared academic branch-to-department mapping and RBAC scope validators
  - `lib/security.mjs`: `scrypt` password hashing, HMAC cookie sessions with `role` + `adminDept`, and RBAC `guardAdminVerified`
  - `lib/spreadsheet-mapper.mjs`: Read-only college spreadsheet column normalizer
  - `lib/sheet-sync.mjs`: Non-destructive read-only Google Sheet downloader & diff-aware upserter
  - `scripts/init-db.mjs`: Initializes schema and seeds institutional campus data
  - `scripts/provision-admins.mjs`: Provisions `scrypt`-hashed Super Admin and Department Admin system logins
  - `scripts/import-alumni.mjs`: Read-only CLI `.xlsx`/`.csv` importer (never modifies source college spreadsheets)

## Local Setup & Commands

1. Copy `.env.example` to `.env` and fill in `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `SESSION_SECRET`, and (optional) `BLOB_READ_WRITE_TOKEN`, `ALUMNI_GSHEET_URL`, and `CRON_SECRET`.
2. Install runtime packages:
   ```bash
   npm install
   ```
3. Initialize Turso tables & institutional content:
   ```bash
   npm run db:init
   ```
4. Import your college spreadsheet (download as `.xlsx` or `.csv` read-only — source spreadsheet is never modified):
   ```bash
   node scripts/import-alumni.mjs --file "./alumni.xlsx" --dry-run
   node scripts/import-alumni.mjs --file "./alumni.xlsx" --replace
   ```
5. Provision Super Admin & Department Admin logins (`scrypt`-hashed into Turso; no plaintext passwords stored in git):
   ```bash
   node --env-file=.env scripts/provision-admins.mjs
   ```
6. Start the local full-stack dev server:
   ```bash
   node --env-file=.env scripts/dev-server.mjs --port 3000
   ```
   Sign in via `http://127.0.0.1:3000/login.html` with your Super Admin or Department Admin ID to open `admin.html`.

## Role-Based Admin Security

Authenticated role-based access control is enabled by default (`ADMIN_AUTH_REQUIRED=true` in `.env` and enforced unconditionally on Vercel). Ensure `ADMIN_AUTH_REQUIRED=true` is also set in your Vercel Project Settings -> Environment Variables.
