# GIET University Alumni Network

Official alumni website for GIET University, Gunupur (Odisha), built with vanilla HTML, CSS, ES Modules, and backed by **Turso (libSQL)** + **Vercel Serverless Functions (`/api/*`)** + **Vercel Blob**.

## Architecture

- **Frontend:** Static multi-page HTML/CSS/JS with PWA offline shell (`sw.js`, `manifest.json`)
- **Backend API (`/api/*`):**
  - `api/auth.js`: Sign in (Alumni ID + `scrypt`-hashed password only), sign up, session cookie (`HttpOnly`), password updates
  - `api/alumni.js`: Directory listing/filtering, conditional dossier endpoint, and self-service profile updates (all optional fields + portrait photo)
  - `api/content.js`: Unified DB-driven feed for Home, News & Gazette, Events, Videos, Donate, and community story/donation/subscriber endpoints
  - `api/upload.js` + `api/media.js`: Image uploader (Vercel Blob primary, Turso `media_blobs` fallback)
  - `api/admin.js`: Unified CMS console managing all website sections (`alumni`, `submissions`, `news_*`, `placement`, `timeline`, `key_highlight`, `event_*`, `video`, `donor`, `donations`, `home_*`, `subscribers`)
  - `api/sync-sheet.js`: Read-only Google Sheet sync endpoint for daily Vercel Cron and manual Admin Studio sync (never modifies source sheets; preserves existing alumni-edited fields)
- **Database Schema & Importer (`lib/`, `scripts/`):**
  - `lib/db.mjs`: Turso client, schema setup, privacy-safe serializers
  - `lib/security.mjs`: `scrypt` password hashing, HMAC cookie sessions, `guardAdmin` toggle (`ADMIN_AUTH_REQUIRED`)
  - `lib/spreadsheet-mapper.mjs`: Read-only college spreadsheet column normalizer
  - `lib/sheet-sync.mjs`: Non-destructive read-only Google Sheet downloader & diff-aware upserter
  - `scripts/init-db.mjs`: Initializes schema and seeds institutional campus data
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
5. Start the local full-stack dev server:
   ```bash
   node scripts/dev-server.mjs --port 3000
   ```
   Open `http://127.0.0.1:3000/admin.html` to manage any section across the website.

## Security Reminder

`ADMIN_AUTH_REQUIRED` defaults to `false` during initial content setup so `admin.html` opens directly. Set `ADMIN_AUTH_REQUIRED=true` in Vercel Environment Variables once setup is finished.
