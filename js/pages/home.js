/**
 * ==========================================================================
 * PAGE LOGIC: HOMEPAGE (index.html)
 * 100% DB-driven hydration via /api/content?page=home
 * ==========================================================================
 */

import { getPageContent } from '../storage-service.js';
import {
  escapeHTML,
  safeImageURL,
  safeExternalURL,
  safeLinkURL,
  getFallbackAvatarDataURI,
  formatAcademicCredential
} from '../nav.js';

const safeColorHex = (val, fallback) => (/^#[0-9a-fA-F]{3,8}$/.test(String(val || '').trim()) ? String(val).trim() : fallback);

function formatDate(isoString) {
  if (!isoString) return '';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

document.addEventListener('DOMContentLoaded', async () => {
  try {
    const data = await getPageContent('home');
    const bySection = data.bySection || {};
    const fallbackTicker = bySection.home_ticker || [];
    const spotlightList = data.alumniSpotlight || [];

    initStatsCounter(data.stats);
    if (!spotlightList.length) {
      renderTicker([], fallbackTicker);
    }
    initSpotlightAlumni(spotlightList, fallbackTicker);
    renderLatestStories(data.submissions || []);
    renderFeaturedVideos(bySection.video || []);
    renderHubs(bySection.home_hub || []);
    initVoicesCarousel(bySection.home_voice || [], data.alumniSpotlight || []);
    renderGivingBanner((bySection.home_giving || [])[0]);
  } catch (err) {
    console.error('Error initializing home page from Turso:', err);
  }
});

function initStatsCounter(stats = {}) {
  const runCounter = (id, target) => {
    const el = document.getElementById(id);
    if (!el) return;
    const numeric = Number(target || 0);
    if (numeric <= 0) {
      el.textContent = '0';
      return;
    }

    let start = 0;
    const duration = 750;
    const stepTime = 20;
    const steps = duration / stepTime;
    const increment = numeric / steps;

    const timer = setInterval(() => {
      start += increment;
      if (start >= numeric) {
        el.textContent = numeric.toLocaleString();
        clearInterval(timer);
      } else {
        el.textContent = Math.floor(start).toLocaleString();
      }
    }, stepTime);
  };

  const runAll = () => {
    runCounter('stat-total-alumni', stats.totalAlumni ?? 0);
    runCounter('stat-countries', stats.citiesCount ?? 0);
    runCounter('stat-chapters', stats.donorsCount ?? 0);
    runCounter('stat-years', stats.yearsCount ?? (new Date().getFullYear() - 1997));
  };

  const section = document.querySelector('.stats-bar');
  if (section && 'IntersectionObserver' in window) {
    const rect = section.getBoundingClientRect();
    if (rect.top < window.innerHeight && rect.bottom > 0) {
      runAll();
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting) {
        runAll();
        observer.disconnect();
      }
    }, { threshold: 0.05 });
    observer.observe(section);
  } else {
    runAll();
  }
}

function appendTickerItem(group, item, isFallback = false, isClone = false) {
  const appendDot = () => {
    const dot = document.createElement('span');
    dot.className = 'ticker-dot';
    dot.setAttribute('aria-hidden', 'true');
    dot.textContent = '\u2022';
    group.appendChild(dot);
  };

  if (isFallback) {
    const title = String(item?.title || '').trim();
    if (!title) return false;
    const span = document.createElement('span');
    span.className = 'ticker-fallback-item';
    span.textContent = title;
    group.appendChild(span);
    appendDot();
    return true;
  }

  const uid = String(item?.uid || '').trim();
  const name = String(item?.name || 'GIET Alumnus').trim();
  const batchTag = item?.gradYear
    ? `('${String(item.gradYear).slice(-2)})`
    : (item?.batchLabel ? `(${item.batchLabel})` : '');
  const roleCompany = (item?.jobTitle && item?.company)
    ? `${item.jobTitle}, ${item.company}`
    : (item?.jobTitle || item?.company || item?.headline || '');
  const acadBadge = formatAcademicCredential(item).badge;
  const detail = roleCompany || acadBadge;

  const linkOrSpan = document.createElement(uid ? 'a' : 'span');
  linkOrSpan.className = 'ticker-link';
  if (uid) {
    linkOrSpan.href = `profile.html?id=${encodeURIComponent(uid)}`;
    linkOrSpan.setAttribute('data-uid', uid);
    if (isClone) linkOrSpan.tabIndex = -1;
  }

  const strong = document.createElement('strong');
  strong.className = 'ticker-name';
  strong.textContent = name;
  linkOrSpan.appendChild(strong);

  if (batchTag) {
    linkOrSpan.appendChild(document.createTextNode(' '));
    const yrSpan = document.createElement('span');
    yrSpan.className = 'ticker-year';
    yrSpan.textContent = batchTag;
    linkOrSpan.appendChild(yrSpan);
  }

  if (detail) {
    linkOrSpan.appendChild(document.createTextNode(' '));
    const metaSpan = document.createElement('span');
    metaSpan.className = 'ticker-meta';
    metaSpan.textContent = `\u00B7 ${detail}`;
    linkOrSpan.appendChild(metaSpan);
  }

  group.appendChild(linkOrSpan);
  appendDot();
  return true;
}

function renderTicker(spotlightItems = [], fallbackItems = []) {
  const track = document.getElementById('home-ticker-track');
  if (!track) return;

  const useSpotlight = Array.isArray(spotlightItems) && spotlightItems.length > 0;
  const source = useSpotlight ? spotlightItems : (Array.isArray(fallbackItems) ? fallbackItems : []);
  if (!source.length) return;

  const isFallback = !useSpotlight;
  const repeats = Math.max(1, Math.ceil(6 / source.length));

  const buildGroup = (asClone) => {
    const group = document.createElement('div');
    group.className = 'ticker-group';
    if (asClone) group.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < repeats; i++) {
      source.forEach(item => appendTickerItem(group, item, isFallback, asClone));
    }
    return group;
  };

  const firstGroup = buildGroup(false);
  if (!firstGroup.childElementCount) return;
  const secondGroup = buildGroup(true);

  track.replaceChildren(firstGroup, secondGroup);

  // Scale marquee duration proportionally to rendered text length so scroll pace stays steady
  const approxChars = firstGroup.textContent?.length || 120;
  const durationSec = Math.round(Math.min(120, Math.max(24, approxChars * 0.14)));
  track.style.setProperty('--ticker-duration', `${durationSec}s`);
}

function initSpotlightAlumni(alumniList, fallbackTickerItems = []) {
  const container = document.getElementById('spotlight-container');
  const pillGroup = document.getElementById('spotlight-filter-pills');
  if (!container) return;

  if (!alumniList.length) {
    container.innerHTML = `
      <div class="empty-state" style="padding: var(--space-10); text-align:center;">
        <h3 style="color:var(--color-primary); margin-bottom:var(--space-2);">Alumni Profiles Coming Online</h3>
        <p style="color:var(--color-text-secondary); margin-bottom:var(--space-4);">Verified graduate records imported via the college spreadsheet will highlight here automatically.</p>
        <a href="directory.html" class="btn btn-outline btn-sm">Open Alumni Directory &rarr;</a>
      </div>
    `;
    return;
  }

  const DOMAIN_MATCHERS = {
    all: () => true,
    tech: (a) => /\b(software|it|cloud|cse|developer|tester|qa|aws|tcs|tata consultancy|infosys|wipro|accenture|cognizant|chatbot|genpact|sap|oracle)\b/i.test(`${a.industry} ${a.degree} ${a.branch} ${a.jobTitle} ${a.company}`),
    business: (a) => /\b(core|manufact\w*|embed\w*|mech\w*|civil|chem\w*|ee|eee|energy|siemens|power|metal\w*|arcelormittal|qualitek|biotech)\b/i.test(`${a.industry} ${a.degree} ${a.branch} ${a.jobTitle} ${a.company}`),
    impact: (a) => /\b(telecom|infra\w*|consult\w*|deloitte|ey|bank\w*|finance|icici|state bank|sbi|manage\w*|director|mba|bba|founder|zte)\b/i.test(`${a.industry} ${a.degree} ${a.branch} ${a.jobTitle} ${a.company}`)
  };

  const renderBento = (domainKey = 'all') => {
    const matcher = DOMAIN_MATCHERS[domainKey] || DOMAIN_MATCHERS.all;
    const filtered = alumniList.filter(matcher);
    const pool = filtered.length ? filtered : alumniList;
    const featured = pool[0];
    const sideAlumni = pool.filter(a => a.uid !== featured.uid).slice(0, 4);
    renderTicker([featured, ...sideAlumni], fallbackTickerItems);

    const featFallback = getFallbackAvatarDataURI(featured.name);
    const featPhoto = safeImageURL(featured.photoURL, featFallback);
    const featLinkedin = safeExternalURL(featured.linkedin, '');
    const featAcad = formatAcademicCredential(featured);
    const featDomain = featAcad.badge || ((featured.industry || 'GIET ALUMNI').split('&')[0]).trim();
    const featYear = featured.gradYear ? `Class of '${String(featured.gradYear).slice(-2)}` : (featured.batchLabel || '');
    const featRole = [featured.jobTitle, featured.company].filter(Boolean).join(' • ') || featured.headline || featAcad.badge;

    container.innerHTML = `
      <div class="stitch-bento-grid">
        <article class="stitch-featured-card">
          <img src="${escapeHTML(featPhoto)}" data-fallback="${escapeHTML(featFallback)}" alt="${escapeHTML(featured.name)}" class="stitch-featured-img" loading="lazy" decoding="async" />
          <div class="stitch-featured-top">
            <span class="stitch-domain-tag">${escapeHTML(featDomain)}</span>
          </div>
          <div class="stitch-featured-body">
            <div class="stitch-featured-head">
              <h3 class="stitch-featured-name">${escapeHTML(featured.name)}</h3>
              ${featYear ? `<span class="stitch-featured-class">${escapeHTML(featYear)}</span>` : ''}
            </div>
            ${featRole ? `<div class="stitch-featured-role">${escapeHTML(featRole)}</div>` : ''}
            ${featured.bio ? `<p class="stitch-featured-bio">${escapeHTML(featured.bio)}</p>` : ''}
            <div class="stitch-featured-actions">
              ${featLinkedin ? `<a href="${escapeHTML(featLinkedin)}" target="_blank" rel="noopener noreferrer" class="stitch-ext-link">LinkedIn &#8599;</a>` : '<span></span>'}
              <a href="profile.html?id=${encodeURIComponent(featured.uid)}" class="btn btn-accent btn-sm">View Profile</a>
            </div>
          </div>
        </article>

        <div class="stitch-mini-grid">
          ${sideAlumni.map((alum, idx) => {
            const fb = getFallbackAvatarDataURI(alum.name);
            const photo = safeImageURL(alum.photoURL, fb);
            const linkedin = safeExternalURL(alum.linkedin, '');
            const acad = formatAcademicCredential(alum);
            const domain = acad.badge || ((alum.industry || 'GIET ALUMNI').split('&')[0]).trim();
            const yr = alum.gradYear ? `'${String(alum.gradYear).slice(-2)}` : (alum.batchLabel || '');
            const roleStr = [alum.jobTitle, alum.company].filter(Boolean).join(', ') || alum.headline || '';
            return `
              <article class="stitch-mini-card" data-tint="${idx % 4}">
                <div>
                  <div class="stitch-mini-head">
                    <img src="${escapeHTML(photo)}" data-fallback="${escapeHTML(fb)}" alt="${escapeHTML(alum.name)}" class="stitch-mini-avatar" loading="lazy" decoding="async" />
                    <div style="min-width: 0;">
                      <span class="stitch-mini-badge">${escapeHTML(domain)}</span>
                      <h3 class="stitch-mini-name">${escapeHTML(alum.name)}</h3>
                      ${(yr || roleStr) ? `<div class="stitch-mini-role">${yr ? `Class of ${escapeHTML(yr)}` : ''}${yr && roleStr ? ' &bull; ' : ''}${escapeHTML(roleStr)}</div>` : ''}
                    </div>
                  </div>
                  ${alum.bio ? `<p class="stitch-mini-bio" style="margin-top: 12px;">${escapeHTML(alum.bio)}</p>` : ''}
                </div>
                <div class="stitch-mini-footer">
                  ${linkedin ? `<a href="${escapeHTML(linkedin)}" target="_blank" rel="noopener noreferrer" class="stitch-ext-link">LinkedIn &#8599;</a>` : '<span></span>'}
                  <a href="profile.html?id=${encodeURIComponent(alum.uid)}" class="btn btn-outline btn-sm">View Profile</a>
                </div>
              </article>
            `;
          }).join('')}
        </div>
      </div>
    `;

    container.querySelectorAll('img[data-fallback]').forEach(img => {
      img.addEventListener('error', () => {
        const fb = img.getAttribute('data-fallback');
        if (fb && img.src !== fb) img.src = fb;
      }, { once: true });
    });
  };

  renderBento('all');

  if (pillGroup && pillGroup.dataset.bound !== 'true') {
    pillGroup.dataset.bound = 'true';
    pillGroup.addEventListener('click', (e) => {
      const btn = e.target instanceof Element ? e.target.closest('.stitch-pill') : null;
      if (!btn) return;
      const domain = btn.getAttribute('data-domain') || 'all';
      pillGroup.querySelectorAll('.stitch-pill').forEach(p => {
        const active = p === btn;
        p.classList.toggle('active', active);
        p.setAttribute('aria-pressed', String(active));
      });
      renderBento(domain);
    });
  }
}

function initVoicesCarousel(voiceItems, alumniList) {
  const quoteEl = document.getElementById('voice-quote-text');
  const pillEl = document.getElementById('voice-chapter-pill');
  const linkEl = document.getElementById('voice-author-link');
  const avatarEl = document.getElementById('voice-author-avatar');
  const nameEl = document.getElementById('voice-author-name');
  const roleEl = document.getElementById('voice-author-role');
  const counterEl = document.getElementById('voice-counter');
  const dotsEl = document.getElementById('voice-dots');
  const prevBtn = document.getElementById('voice-prev-btn');
  const nextBtn = document.getElementById('voice-next-btn');

  if (!quoteEl || !prevBtn || !nextBtn) return;

  const voices = (voiceItems && voiceItems.length)
    ? voiceItems.map(v => ({
        uid: v.externalUrl || '',
        name: v.title,
        role: v.subtitle,
        chapter: v.location || 'GIET Hub',
        quote: v.body || v.description,
        photoURL: v.imageURL
      }))
    : alumniList
        .filter(a => a.bio && a.bio.length > 20)
        .slice(0, 5)
        .map(a => ({
          uid: `profile.html?id=${encodeURIComponent(a.uid)}`,
          name: a.name,
          role: [a.gradYear ? `Class of '${String(a.gradYear).slice(-2)}` : '', a.jobTitle, a.company].filter(Boolean).join(' • '),
          chapter: [a.city, a.country].filter(Boolean)[0] || 'India',
          quote: a.bio,
          photoURL: a.photoURL
        }));

  if (!voices.length) {
    quoteEl.textContent = 'Alumni stories and voices will appear here as graduates share their experiences.';
    if (counterEl) counterEl.textContent = '0 / 0';
    return;
  }

  let index = 0;

  if (dotsEl) {
    dotsEl.innerHTML = voices.map((v, i) => `
      <button type="button" class="voice-dot-btn${i === 0 ? ' active' : ''}" data-voice-idx="${i}" role="tab" aria-selected="${i === 0}" aria-label="View highlight for ${escapeHTML(v.name)}"></button>
    `).join('');
  }

  const renderVoice = (idx, animate = false) => {
    const item = voices[idx];
    const fb = getFallbackAvatarDataURI(item.name);
    const photo = safeImageURL(item.photoURL, fb);

    const applyUpdate = () => {
      quoteEl.textContent = item.quote;
      if (pillEl) pillEl.textContent = item.chapter || 'GIET Alumni Network';
      if (linkEl) linkEl.href = safeLinkURL(item.uid, 'directory.html');
      if (nameEl) nameEl.textContent = item.name;
      if (roleEl) roleEl.textContent = item.role || 'GIET University Alumnus';
      if (counterEl) counterEl.textContent = `${idx + 1} / ${voices.length}`;
      if (avatarEl) {
        avatarEl.src = photo;
        avatarEl.alt = item.name;
        avatarEl.onerror = () => { if (avatarEl.src !== fb) avatarEl.src = fb; };
      }
      dotsEl?.querySelectorAll('.voice-dot-btn').forEach((d, i) => {
        const active = i === idx;
        d.classList.toggle('active', active);
        d.setAttribute('aria-selected', String(active));
      });
      quoteEl.classList.remove('is-switching');
    };

    if (animate && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      quoteEl.classList.add('is-switching');
      setTimeout(applyUpdate, 130);
    } else {
      applyUpdate();
    }
  };

  renderVoice(0, false);

  prevBtn.addEventListener('click', () => {
    index = (index - 1 + voices.length) % voices.length;
    renderVoice(index, true);
  });
  nextBtn.addEventListener('click', () => {
    index = (index + 1) % voices.length;
    renderVoice(index, true);
  });
  dotsEl?.addEventListener('click', (e) => {
    const btn = e.target instanceof Element ? e.target.closest('.voice-dot-btn') : null;
    if (!btn) return;
    index = Number(btn.getAttribute('data-voice-idx') || 0);
    renderVoice(index, true);
  });
}

function renderLatestStories(stories) {
  const container = document.getElementById('home-stories-grid');
  if (!container) return;

  if (!stories.length) {
    container.innerHTML = '<div class="empty-state"><p>No published stories yet.</p></div>';
    return;
  }

  const displayStories = stories.slice(0, 3);
  const lead = displayStories[0];
  const minis = displayStories.slice(1);
  const defaultStoryImg = 'images/news/giet-tejas-startup-odisha.webp';
  const leadImg = safeImageURL(lead.imageURL, defaultStoryImg);

  let html = `
    <a href="news.html#latest-giet" class="stitch-story-lead">
      <div class="stitch-story-lead-media">
        <img src="${escapeHTML(leadImg)}" alt="${escapeHTML(lead.title)}" loading="lazy" decoding="async" class="story-home-img" />
        <span class="stitch-story-pill">Featured &middot; ${escapeHTML(lead.category || 'Gazette')}</span>
      </div>
      <div class="stitch-story-lead-body">
        <div class="stitch-story-quote-mark" aria-hidden="true">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M10 11H6a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v7c0 2.2-1.8 4-4 4H5"/>
            <path d="M20 11h-4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v7c0 2.2-1.8 4-4 4h-1"/>
          </svg>
        </div>
        <h3 class="stitch-story-lead-title">${escapeHTML(lead.title)}</h3>
        <div class="stitch-story-byline">${escapeHTML(lead.authorName || 'GIET Alumni Contributor')}${lead.createdAt ? ` &bull; ${formatDate(lead.createdAt)}` : ''}</div>
        <p class="stitch-story-excerpt">${escapeHTML(lead.excerpt || (lead.body ? lead.body.slice(0, 170) + '...' : ''))}</p>
        <span class="btn btn-primary btn-sm">Read Full Story &rarr;</span>
      </div>
    </a>
  `;

  if (minis.length > 0) {
    html += `<div class="stitch-stories-row">`;
    minis.forEach(story => {
      const sImg = safeImageURL(story.imageURL, defaultStoryImg);
      html += `
        <a href="news.html#latest-giet" class="stitch-story-mini">
          <div class="stitch-story-mini-media">
            <img src="${escapeHTML(sImg)}" alt="${escapeHTML(story.title)}" loading="lazy" decoding="async" class="story-home-img" />
          </div>
          <div class="stitch-story-mini-body">
            <span class="stitch-story-mini-kicker">${escapeHTML(story.category || 'Gazette Story')}${story.authorName ? ` &bull; ${escapeHTML(story.authorName)}` : ''}</span>
            <h4 class="stitch-story-mini-title">${escapeHTML(story.title)}</h4>
            <p class="stitch-story-mini-excerpt">${escapeHTML(story.excerpt || (story.body ? story.body.slice(0, 110) + '...' : ''))}</p>
            <span class="stitch-story-read-link">Read Full Story &rarr;</span>
          </div>
        </a>
      `;
    });
    html += `</div>`;
  }

  container.innerHTML = html;
  container.querySelectorAll('.story-home-img').forEach(img => {
    img.addEventListener('error', () => { img.src = defaultStoryImg; }, { once: true });
  });
}

function renderFeaturedVideos(videos) {
  const container = document.getElementById('home-videos-grid');
  if (!container) return;

  if (!videos.length) {
    container.innerHTML = '<div class="empty-state"><p>No video highlights published yet.</p></div>';
    return;
  }

  const displayVideos = videos.slice(0, 3);
  const lead = displayVideos[0];
  const sidebars = displayVideos.slice(1);
  const leadThumb = safeImageURL(lead.imageURL, 'videos images/campus1.webp');

  let html = `
    <a href="videos.html" class="video-lead" style="text-decoration:none; color:inherit; display:block;">
      <div style="position: relative; overflow: hidden; border-radius: var(--radius-sm); aspect-ratio: 16/9; background: #0B192C;">
        <img src="${escapeHTML(leadThumb)}" alt="${escapeHTML(lead.title)}" style="width: 100%; height: 100%; object-fit: cover;" loading="lazy" decoding="async" class="home-video-img" />
        <div style="position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; background: rgba(11,25,44,0.35);">
          <div style="width: 52px; height: 52px; border-radius: 50%; background: var(--color-accent); display: flex; align-items: center; justify-content: center; color: var(--color-primary);">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>
          </div>
        </div>
      </div>
      <h3 style="margin-top: var(--space-4); font-family: var(--font-heading); font-size: var(--text-xl); color: var(--color-primary);">${escapeHTML(lead.title)}</h3>
      <p style="font-size: var(--text-sm); color: var(--color-text-secondary); margin-top: var(--space-1);">${escapeHTML(lead.description || '')}</p>
    </a>
  `;

  if (sidebars.length > 0) {
    html += `<div class="video-sidebar">`;
    sidebars.forEach(video => {
      const thumb = safeImageURL(video.imageURL, 'videos images/campus1.webp');
      html += `
        <a href="videos.html" class="video-sidebar-item" style="text-decoration:none; color:inherit;">
          <div style="position: relative; border-radius: var(--radius-xs); overflow: hidden; width: 120px; aspect-ratio: 16/9; flex-shrink: 0; background: #0B192C;">
            <img src="${escapeHTML(thumb)}" alt="${escapeHTML(video.title)}" style="width: 100%; height: 100%; object-fit: cover;" loading="lazy" decoding="async" class="home-video-img" />
          </div>
          <div>
            <span class="badge badge-subtle" style="font-size: 0.65rem;">${escapeHTML(video.category || 'Feature')}</span>
            <h4 style="font-size: var(--text-sm); margin-top: 2px; color: var(--color-primary);">${escapeHTML(video.title)}</h4>
          </div>
        </a>
      `;
    });
    html += `</div>`;
  }

  container.innerHTML = html;
  container.querySelectorAll('.home-video-img').forEach(img => {
    img.addEventListener('error', () => { img.src = 'videos images/campus1.webp'; }, { once: true });
  });
}

function renderHubs(hubs) {
  const grid = document.getElementById('home-hubs-grid');
  if (!grid || !hubs.length) return;

  grid.innerHTML = hubs.map(h => `
    <a href="${escapeHTML(safeLinkURL(h.externalUrl, 'directory.html'))}" class="chapter-stat-card">
      <div class="chapter-card-top">
        <span class="chapter-country" style="color: ${escapeHTML(safeColorHex(h.description, '#FCD34D'))};">${escapeHTML(h.subtitle || 'Alumni Hub')}</span>
        <span class="chapter-dot" style="background: ${escapeHTML(safeColorHex(h.badgeText, '#D4AF37'))};"></span>
      </div>
      <div class="chapter-hub">${escapeHTML(h.title)}</div>
    </a>
  `).join('');
}

function renderGivingBanner(item) {
  if (!item) return;
  const titleEl = document.getElementById('home-giving-title');
  const descEl = document.getElementById('home-giving-desc');
  const ctaEl = document.getElementById('home-giving-cta');
  if (titleEl && item.title) titleEl.textContent = item.title;
  if (descEl && item.description) descEl.textContent = item.description;
  if (ctaEl) {
    if (item.badgeText) ctaEl.textContent = item.badgeText;
    if (item.externalUrl) ctaEl.href = safeLinkURL(item.externalUrl, 'donate.html');
  }
}
