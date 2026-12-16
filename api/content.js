/**
 * ==========================================================================
 * VERCEL API: /api/content
 * Unified public content feed & submission/donation/subscriber endpoints
 * ==========================================================================
 */

import {
  getDb,
  ensureSchema,
  serializeAlumnus,
  serializeContentItem,
  serializeSubmission
} from '../lib/db.mjs';
import { resolveDepartmentForAlumnus, normalizeDepartmentKey, ROLE_DEPT_ADMIN } from '../lib/departments.mjs';
import {
  getVerifiedSession,
  verifySameOrigin,
  readJsonBody,
  sendJson,
  sanitizeText,
  sanitizeImageUrl
} from '../lib/security.mjs';

const PAGE_SECTIONS = {
  home: ['home_stat', 'home_ticker', 'home_voice', 'home_hub', 'home_giving', 'video'],
  news: ['news_featured', 'news_essay', 'news_project', 'news_highlight', 'news_spotlight', 'placement', 'key_highlight', 'timeline', 'video'],
  events: ['event_past', 'event_upcoming'],
  videos: ['video'],
  donate: ['donor']
};

export default async function handler(req, res) {
  const url = new URL(req.url, 'http://localhost');

  try {
    const db = getDb();
    await ensureSchema(db);
    if (req.method === 'GET') {
      const section = sanitizeText(url.searchParams.get('section'), 80);
      const page = sanitizeText(url.searchParams.get('page'), 40).toLowerCase();

      if (section) {
        const rs = await db.execute({
          sql: 'SELECT * FROM content_items WHERE section = ? ORDER BY sort_order ASC, created_at DESC',
          args: [section]
        });
        return sendJson(res, 200, {
          section,
          items: rs.rows.map(serializeContentItem)
        });
      }

      const sectionsToLoad = PAGE_SECTIONS[page];
      let contentRows = [];
      if (sectionsToLoad) {
        const placeholders = sectionsToLoad.map(() => '?').join(', ');
        const rs = await db.execute({
          sql: `SELECT * FROM content_items WHERE section IN (${placeholders}) ORDER BY sort_order ASC, created_at DESC`,
          args: sectionsToLoad
        });
        contentRows = rs.rows;
      } else {
        const rs = await db.execute({
          sql: 'SELECT * FROM content_items ORDER BY section ASC, sort_order ASC, created_at DESC',
          args: []
        });
        contentRows = rs.rows;
      }

      const bySection = {};
      contentRows.forEach(row => {
        const item = serializeContentItem(row);
        if (!bySection[item.section]) bySection[item.section] = [];
        bySection[item.section].push(item);
      });

      const payload = { bySection };

      // Attach submissions & stats for home / news
      if (!page || page === 'all' || page === 'home' || page === 'news') {
        const authorUid = sanitizeText(url.searchParams.get('authorUid'), 120);
        const statusFilter = sanitizeText(url.searchParams.get('status') || 'approved', 40);

        let subSql = 'SELECT * FROM submissions';
        const subArgs = [];
        if (authorUid) {
          const session = await getVerifiedSession(req, db);
          if (session?.uid === authorUid || session?.isAdmin) {
            subSql += ' WHERE author_uid = ?';
            subArgs.push(authorUid);
          } else {
            subSql += ' WHERE status = ? AND author_uid = ?';
            subArgs.push('approved', authorUid);
          }
        } else if (statusFilter) {
          subSql += ' WHERE status = ?';
          subArgs.push(statusFilter);
        }
        subSql += ' ORDER BY created_at DESC';

        const subRs = await db.execute({ sql: subSql, args: subArgs });
        payload.submissions = subRs.rows.map(serializeSubmission);
      }

      if (!page || page === 'all' || page === 'home') {
        const [alumniRs, donorCountRs, countRs, cityCountRs] = await db.batch([
          { sql: "SELECT * FROM alumni WHERE COALESCE(is_system_account, 0) = 0 ORDER BY featured DESC, profile_complete DESC, (photo_url != '') DESC, grad_year DESC, name ASC LIMIT 25", args: [] },
          { sql: "SELECT COUNT(*) AS cnt FROM content_items WHERE section = 'donor'", args: [] },
          { sql: 'SELECT COUNT(*) AS total FROM alumni WHERE COALESCE(is_system_account, 0) = 0', args: [] },
          { sql: "SELECT COUNT(DISTINCT LOWER(TRIM(city))) AS cnt FROM alumni WHERE city != '' AND COALESCE(is_system_account, 0) = 0", args: [] }
        ], 'read');

        const alumni = alumniRs.rows.map(r => serializeAlumnus(r, { includePrivate: false }));
        const totalAlumni = Number(countRs.rows[0]?.total || 0);
        const hubsCount = Number(cityCountRs.rows[0]?.cnt || 0) || (bySection.home_hub?.length || 0);
        const donorsCount = Number(donorCountRs.rows[0]?.cnt || 0);

        const overrideMap = {};
        (bySection.home_stat || []).forEach(s => { overrideMap[s.id] = s; });

        payload.alumniSpotlight = alumni;
        payload.stats = {
          totalAlumni: Number(overrideMap['stat-alumni']?.amountInr) || totalAlumni,
          citiesCount: Number(overrideMap['stat-cities']?.amountInr) || hubsCount,
          donorsCount: Number(overrideMap['stat-donors']?.amountInr) || donorsCount,
          yearsCount: Number(overrideMap['stat-years']?.amountInr) || (new Date().getFullYear() - 1997)
        };
      }

      if (!page || page === 'all' || page === 'donate') {
        const pledgeRs = await db.execute({
          sql: 'SELECT * FROM donations WHERE verified = 1 ORDER BY created_at DESC',
          args: []
        });
        payload.pledges = pledgeRs.rows.map(r => ({
          id: r.id,
          serial: r.serial,
          name: r.name,
          batch: r.batch,
          organization: r.organization,
          location: r.location,
          amount: Number(r.amount || 0),
          fund: r.fund,
          donationItem: r.fund,
          donationType: r.donation_type || 'Alumni Contribution',
          isAnonymous: Boolean(Number(r.is_anonymous)),
          verified: Boolean(Number(r.verified)),
          createdAt: r.created_at
        }));
      }

      return sendJson(res, 200, payload);
    }

    if (req.method === 'POST') {
      const originCheck = verifySameOrigin(req);
      if (!originCheck.ok) {
        return sendJson(res, 403, { error: originCheck.error });
      }
      const type = sanitizeText(url.searchParams.get('type'), 40).toLowerCase();
      const body = await readJsonBody(req);
      const session = await getVerifiedSession(req, db);

      if (type === 'submission') {
        const title = sanitizeText(body.title, 220);
        const category = sanitizeText(body.category, 80) || 'Campus';
        const excerpt = sanitizeText(body.excerpt, 500) || title;
        const storyBody = sanitizeText(body.body, 15000);
        const imageUrl = sanitizeImageUrl(body.imageURL || body.image) || 'images/news/giet-tejas-startup-odisha.webp';

        if (!title || !storyBody) {
          return sendJson(res, 400, { error: 'Title and story body are required.' });
        }

        let authorName = sanitizeText(body.authorName, 140) || 'GIET Alumni Contributor';
        let authorUid = session?.uid || sanitizeText(body.authorUid, 120) || '';
        let authorRole = sanitizeText(body.authorRole, 120) || 'Alumni Contributor';
        let department = normalizeDepartmentKey(body.department || '');

        if (session?.uid) {
          if (session.role === ROLE_DEPT_ADMIN && session.adminDept) {
            department = session.adminDept;
          }
          const authRs = await db.execute({
            sql: 'SELECT name, job_title, company, grad_year, degree, branch, roll_no FROM alumni WHERE uid = ? LIMIT 1',
            args: [session.uid]
          });
          if (authRs.rows.length) {
            const a = authRs.rows[0];
            authorName = a.grad_year ? `${a.name} ('${String(a.grad_year).slice(-2)})` : a.name;
            authorRole = [a.job_title, a.company].filter(Boolean).join(', ') || 'GIET Alumnus';
            if (!department) {
              department = resolveDepartmentForAlumnus(a.degree, a.branch, a.roll_no);
            }
          }
        }

        const id = `story-${Date.now()}`;
        const createdAt = new Date().toISOString();

        await db.execute({
          sql: `INSERT INTO submissions (
            id, title, category, excerpt, body, image_url, author_name, author_uid, author_role, department, created_by_uid, status, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
          args: [id, title, category, excerpt, storyBody, imageUrl, authorName, authorUid, authorRole, department, session?.uid || '', createdAt]
        });

        return sendJson(res, 201, {
          submission: {
            id, title, category, excerpt, body: storyBody,
            imageURL: imageUrl, authorName, authorUid, authorRole,
            department, createdByUid: session?.uid || '',
            status: 'pending', createdAt
          }
        });
      }

      if (type === 'donation') {
        const name = sanitizeText(body.name, 160);
        const email = sanitizeText(body.email, 200);
        const batch = sanitizeText(body.batch, 40);
        const organization = sanitizeText(body.organization, 160) || 'GIET Alumni Network';
        const location = sanitizeText(body.location, 120);
        const amount = parseInt(body.amount, 10) || 0;
        const fund = sanitizeText(body.fund || body.donationItem, 160) || 'Alumni Endowment Fund';
        const paymentMethod = sanitizeText(body.paymentMethod, 80) || 'Online UPI / NetBanking';
        const isAnonymous = Number(Boolean(body.isAnonymous));

        if (!name || !email || amount < 100) {
          return sendJson(res, 400, { error: 'Donor name, email, and contribution amount (>= ₹100) are required.' });
        }

        const id = `don-${Date.now()}`;
        const serial = sanitizeText(body.serial, 60) || `GIET-DON-${new Date().getFullYear()}-${String(Math.floor(1000 + Math.random() * 9000))}`;
        const createdAt = new Date().toISOString();

        await db.execute({
          sql: `INSERT INTO donations (
            id, serial, name, batch, email, organization, location, amount, fund,
            donation_type, payment_method, is_anonymous, verified, payment_status, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Alumni Contribution', ?, ?, 1, 'SUCCESS', ?)`,
          args: [id, serial, name, batch, email, organization, location, amount, fund, paymentMethod, isAnonymous, createdAt]
        });

        return sendJson(res, 201, {
          donation: {
            id, serial, name, batch, organization, location, amount, fund,
            donationItem: fund, donationType: 'Alumni Contribution',
            isAnonymous: Boolean(isAnonymous), verified: true, payment_status: 'SUCCESS', createdAt
          }
        });
      }

      if (type === 'subscriber') {
        const email = sanitizeText(body.email, 200).toLowerCase();
        if (!email || !email.includes('@')) {
          return sendJson(res, 400, { error: 'Please enter a valid email address.' });
        }
        const id = `sub-${Date.now()}`;
        await db.execute({
          sql: 'INSERT OR IGNORE INTO subscribers (id, email, subscribed_at) VALUES (?, ?, ?)',
          args: [id, email, new Date().toISOString()]
        });
        return sendJson(res, 201, { success: true });
      }

      return sendJson(res, 400, { error: 'Unsupported submission type.' });
    }

    return sendJson(res, 405, { error: 'Method not allowed.' });
  } catch (err) {
    console.error('[/api/content] Error:', err);
    return sendJson(res, 500, { error: err.message || 'Content API error.' });
  }
}
