import {
  getDb,
  ensureSchema,
  serializeAlumnus,
  serializeContentItem,
  serializeSubmission,
  serializeProjectSubmission
} from '../lib/db.mjs';
import { resolveDepartmentForAlumnus, normalizeDepartmentKey, ROLE_ALUMNI } from '../lib/departments.mjs';
import {
  getVerifiedSession,
  verifySameOrigin,
  hashClientIp,
  consumeRateLimitSlot,
  readJsonBody,
  sendJson,
  sanitizeText,
  sanitizeImageUrl
} from '../lib/security.mjs';

const PAGE_SECTIONS = {
  home: ['home_stat', 'home_ticker', 'home_voice', 'home_hub', 'home_giving', 'video', 'news_featured', 'news_latest'],
  news: ['news_featured', 'news_latest', 'news_essay', 'news_project', 'news_spotlight', 'news_yearbook', 'placement'],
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
      const bypassCache = url.searchParams.has('_fresh');
      const publicCacheOpt = bypassCache
        ? {}
        : { cacheControl: 'public, max-age=15, s-maxage=120, stale-while-revalidate=600' };

      if (section) {
        const rs = await db.execute({
          sql: 'SELECT * FROM content_items WHERE section = ? ORDER BY sort_order ASC, created_at DESC',
          args: [section]
        });
        return sendJson(
          res,
          200,
          {
            section,
            items: rs.rows.map(serializeContentItem)
          },
          publicCacheOpt
        );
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
      const authorUid = sanitizeText(url.searchParams.get('authorUid'), 120);
      const statusFilter = sanitizeText(url.searchParams.get('status') || 'approved', 40);
      const isPublicCatalogRead = !bypassCache && !authorUid && statusFilter.toLowerCase() === 'approved';

      if (!page || page === 'all' || page === 'home' || page === 'news') {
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

      if (!page || page === 'all' || page === 'news') {
        const projRs = await db.execute({
          sql: "SELECT * FROM project_submissions WHERE status = 'approved' ORDER BY COALESCE(reviewed_at, created_at) DESC, created_at DESC",
          args: []
        });
        payload.projectSubmissions = projRs.rows.map(serializeProjectSubmission);
      }

      if (!page || page === 'all' || page === 'home') {
        const [alumniRs, donorCountRs, countRs, cityCountRs] = await db.batch([
          { sql: "SELECT * FROM alumni WHERE featured = 1 AND COALESCE(is_system_account, 0) = 0 ORDER BY profile_complete DESC, (photo_url != '') DESC, grad_year DESC, name ASC", args: [] },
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

      return sendJson(
        res,
        200,
        payload,
        isPublicCatalogRead
          ? { cacheControl: 'public, max-age=15, s-maxage=120, stale-while-revalidate=600' }
          : {}
      );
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
        if (!session?.uid) {
          return sendJson(res, 401, { error: 'Please sign in with your Alumni account to share a story.' });
        }
        if (session.role !== ROLE_ALUMNI || session.isAdmin) {
          return sendJson(res, 403, { error: 'Only alumni accounts can add stories via Share Your Story. Administrators publish via News & Articles.' });
        }

        const title = sanitizeText(body.title, 220);
        const category = sanitizeText(body.category, 80) || 'Campus';
        const excerpt = sanitizeText(body.excerpt, 500) || title;
        const storyBody = sanitizeText(body.body, 15000);
        const imageUrl = sanitizeImageUrl(body.imageURL || body.image) || 'images/news/giet-tejas-startup-odisha.webp';

        if (!title || !storyBody) {
          return sendJson(res, 400, { error: 'Title and story body are required.' });
        }

        const authRs = await db.execute({
          sql: 'SELECT name, job_title, company, grad_year, degree, branch, roll_no FROM alumni WHERE uid = ? LIMIT 1',
          args: [session.uid]
        });
        const a = authRs.rows[0] || {};
        const authorName = a.name
          ? (a.grad_year ? `${a.name} ('${String(a.grad_year).slice(-2)})` : a.name)
          : (session.name || 'GIET Alumni Contributor');
        const authorUid = session.uid;
        const authorRole = [a.job_title, a.company].filter(Boolean).join(', ') || 'GIET Alumnus';
        const department = resolveDepartmentForAlumnus(a.degree, a.branch, a.roll_no) || normalizeDepartmentKey(body.department || '');

        const id = `story-${Date.now()}`;
        const createdAt = new Date().toISOString();

        await db.execute({
          sql: `INSERT INTO submissions (
            id, title, category, excerpt, body, image_url, author_name, author_uid, author_role, department, created_by_uid, status, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'approved', ?)`,
          args: [id, title, category, excerpt, storyBody, imageUrl, authorName, authorUid, authorRole, department, session.uid, createdAt]
        });

        return sendJson(res, 201, {
          submission: {
            id, title, category, excerpt, body: storyBody,
            imageURL: imageUrl, authorName, authorUid, authorRole,
            department, createdByUid: session.uid,
            status: 'approved', createdAt
          }
        });
      }

      if (type === 'project') {
        const ipHash = hashClientIp(req);
        const rl = await consumeRateLimitSlot(db, `proj-submit:${ipHash}`, {
          maxAttempts: 10,
          windowSec: 900,
          blockSec: 900
        });
        if (rl.blocked) {
          return sendJson(res, 429, { error: 'Too many project submissions from this network. Please wait a few minutes and try again.' });
        }

        const title = sanitizeText(body.title, 220);
        const category = sanitizeText(body.category, 80) || 'Innovation';
        const badgeText = sanitizeText(body.badgeText || category, 80);
        const organizerOrRole = sanitizeText(
          body.organizerOrRole || [body.authorName, body.authorAffiliation].filter(Boolean).join(' • '),
          180
        );
        const submitterEmail = sanitizeText(body.submitterEmail, 200).toLowerCase();
        const fullBody = sanitizeText(body.body || body.summary || body.description, 8000);
        const description = sanitizeText(body.description || body.summary || fullBody, 500);
        const imageUrl = sanitizeImageUrl(body.imageURL || body.image) || 'images/news/smart-bin-hackathon.webp';
        const department = normalizeDepartmentKey(body.department || '');

        if (!title || !organizerOrRole || !fullBody) {
          return sendJson(res, 400, { error: 'Project title, your name, and summary details are required.' });
        }

        const id = `proj-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;
        const createdAt = new Date().toISOString();

        await db.execute({
          sql: `INSERT INTO project_submissions (
            id, title, badge_text, category, organizer_or_role, submitter_email,
            description, body, image_url, department, status, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
          args: [id, title, badgeText, category, organizerOrRole, submitterEmail, description, fullBody, imageUrl, department, createdAt]
        });

        const saved = await db.execute({ sql: 'SELECT * FROM project_submissions WHERE id = ? LIMIT 1', args: [id] });
        return sendJson(res, 201, { project: serializeProjectSubmission(saved.rows[0]) });
      }

      if (type === 'voice') {
        if (!session?.uid) {
          return sendJson(res, 401, { error: 'Please sign in with your Alumni account to add a reflection.' });
        }
        if (session.role !== ROLE_ALUMNI || session.isAdmin) {
          return sendJson(res, 403, { error: 'Only alumni accounts can add to Forever Connected. Administrators have remove-only moderation access.' });
        }

        const quote = sanitizeText(body.quote ?? body.body ?? body.description, 600);
        const customLocation = sanitizeText(body.location, 120);
        if (!quote || quote.length < 10) {
          return sendJson(res, 400, { error: 'Please enter a reflection of at least 10 characters.' });
        }

        const authRs = await db.execute({
          sql: 'SELECT name, grad_year, job_title, company, city, country, photo_url, degree, branch, roll_no FROM alumni WHERE uid = ? LIMIT 1',
          args: [session.uid]
        });
        if (!authRs.rows.length) {
          return sendJson(res, 404, { error: 'Alumni profile not found.' });
        }
        const a = authRs.rows[0];
        const title = a.name || session.name || 'GIET Alumnus';
        const subtitle = [
          a.grad_year ? `Class of '${String(a.grad_year).slice(-2)}` : '',
          a.job_title,
          a.company
        ].filter(Boolean).join(' • ') || 'GIET University Alumnus';
        const location = customLocation || [a.city, a.country].filter(Boolean).join(', ') || 'GIET Alumni Network';
        const imageUrl = sanitizeImageUrl(a.photo_url || '');
        const externalUrl = `profile.html?id=${encodeURIComponent(session.uid)}`;
        const department = resolveDepartmentForAlumnus(a.degree, a.branch, a.roll_no);

        const id = `voice-${Date.now()}`;
        const now = new Date().toISOString();

        await db.execute({
          sql: `INSERT INTO content_items (
            id, section, sort_order, title, subtitle, location, description, body,
            image_url, external_url, verified, department, created_by_uid, created_at, updated_at
          ) VALUES (?, 'home_voice', 1, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`,
          args: [id, title, subtitle, location, quote, quote, imageUrl, externalUrl, department, session.uid, now, now]
        });

        const saved = await db.execute({ sql: 'SELECT * FROM content_items WHERE id = ? LIMIT 1', args: [id] });
        return sendJson(res, 201, { voice: serializeContentItem(saved.rows[0]) });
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
