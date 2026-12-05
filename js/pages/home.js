/**
 * ==========================================================================
 * PAGE LOGIC: HOMEPAGE (index.html)
 * Animated stats, Generations timeline, Spotlight, Gazette stories, Videos
 * ==========================================================================
 */

import { getAlumni, getSubmissions, getVideos, getStats } from '../storage-service.js';
import { escapeHTML, safeImageURL, safeExternalURL, getFallbackAvatarDataURI } from '../nav.js';

function formatDate(isoString) {
  if (!isoString) return '';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

document.addEventListener('DOMContentLoaded', () => {
  Promise.all([
    initStatsCounter(),
    initSpotlightAndVoices(),
    initLatestStories(),
    initFeaturedVideos()
  ]).catch(err => console.error('Error initializing home page components:', err));
});

/**
 * 1. Stats Counters
 */
async function initStatsCounter() {
  try {
    const stats = await getStats();
    const runCounter = (id, target) => {
      const el = document.getElementById(id);
      if (!el || !target) return;

      let start = 0;
      const duration = 900;
      const stepTime = 20;
      const steps = duration / stepTime;
      const increment = target / steps;

      const timer = setInterval(() => {
        start += increment;
        if (start >= target) {
          el.textContent = target.toLocaleString();
          clearInterval(timer);
        } else {
          el.textContent = Math.floor(start).toLocaleString();
        }
      }, stepTime);
    };

    const runAll = () => {
      runCounter('stat-total-alumni', stats.totalAlumni || 28450);
      runCounter('stat-countries', stats.countriesRepresented || 52);
      runCounter('stat-chapters', stats.activeChapters || 38);
      runCounter('stat-years', stats.yearsOfExcellence || 29);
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
  } catch (error) {
    console.error('Error loading stats:', error);
  }
}

/**
 * 2. Distinguished Alumni Spotlight (Stitch Bento + Filter Pills) & Voices Carousel
 */
async function initSpotlightAndVoices() {
  const alumniList = await getAlumni();
  if (!alumniList || alumniList.length === 0) return;

  initSpotlightAlumni(alumniList);
  initVoicesCarousel(alumniList);
}

function initSpotlightAlumni(alumniList) {
  const container = document.getElementById('spotlight-container');
  const pillGroup = document.getElementById('spotlight-filter-pills');
  if (!container) return;

  const DOMAIN_MATCHERS = {
    all: () => true,
    tech: (a) => /ai|artificial|software|aerospace|architecture|fintech/i.test(a.industry || ''),
    business: (a) => /venture|finance|consulting|fintech|media/i.test(a.industry || ''),
    impact: (a) => /biotech|health|energy|sustain|law|policy/i.test(a.industry || '')
  };

  const renderBento = (domainKey = 'all') => {
    const matcher = DOMAIN_MATCHERS[domainKey] || DOMAIN_MATCHERS.all;
    const filtered = alumniList.filter(matcher);
    const pool = filtered.length ? filtered : alumniList;
    const featured = domainKey === 'all'
      ? (pool.find(a => a.uid === 'alumni-001') || pool[0])
      : pool[0];
    const sideAlumni = pool.filter(a => a.uid !== featured.uid).slice(0, 4);

    const featFallback = getFallbackAvatarDataURI(featured.name);
    const featPhoto = safeImageURL(featured.photoURL, featFallback);
    const featLinkedin = safeExternalURL(featured.linkedin, '');
    const featDomain = (featured.industry || 'Alumni Fellow').split('&')[0].trim();
    const featYear = featured.gradYear ? `Class of '${String(featured.gradYear).slice(-2)}` : 'Alumni Fellow';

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
              <span class="stitch-featured-class">${escapeHTML(featYear)}</span>
            </div>
            <div class="stitch-featured-role">${escapeHTML(featured.jobTitle || 'Alumnus')} &bull; ${escapeHTML(featured.company || 'GIET Network')}</div>
            <p class="stitch-featured-bio">${escapeHTML(featured.bio || 'Shaping global innovation and mentoring GIET cohorts.')}</p>
            <div class="stitch-featured-actions">
              ${featLinkedin && featLinkedin !== '#'
                ? `<a href="${escapeHTML(featLinkedin)}" target="_blank" rel="noopener noreferrer" class="stitch-ext-link">LinkedIn &#8599;</a>`
                : `<span></span>`}
              <a href="profile.html?id=${encodeURIComponent(featured.uid)}" class="btn btn-accent btn-sm">View Profile</a>
            </div>
          </div>
        </article>

        <div class="stitch-mini-grid">
          ${sideAlumni.map((alum, idx) => {
            const fb = getFallbackAvatarDataURI(alum.name);
            const photo = safeImageURL(alum.photoURL, fb);
            const linkedin = safeExternalURL(alum.linkedin, '');
            const domain = (alum.industry || 'Alumni').split('&')[0].trim();
            const yr = alum.gradYear ? `'${String(alum.gradYear).slice(-2)}` : '';
            return `
              <article class="stitch-mini-card" data-tint="${idx % 4}">
                <div>
                  <div class="stitch-mini-head">
                    <img src="${escapeHTML(photo)}" data-fallback="${escapeHTML(fb)}" alt="${escapeHTML(alum.name)}" class="stitch-mini-avatar" loading="lazy" decoding="async" />
                    <div style="min-width: 0;">
                      <span class="stitch-mini-badge">${escapeHTML(domain)}</span>
                      <h3 class="stitch-mini-name">${escapeHTML(alum.name)}</h3>
                      <div class="stitch-mini-role">${yr ? `Class of ${escapeHTML(yr)} &bull; ` : ''}${escapeHTML(alum.jobTitle || 'Fellow')}, ${escapeHTML(alum.company || 'GIET')}</div>
                    </div>
                  </div>
                  <p class="stitch-mini-bio" style="margin-top: 12px;">${escapeHTML(alum.bio || 'Contributing leadership across global chapters.')}</p>
                </div>
                <div class="stitch-mini-footer">
                  ${linkedin && linkedin !== '#'
                    ? `<a href="${escapeHTML(linkedin)}" target="_blank" rel="noopener noreferrer" class="stitch-ext-link">LinkedIn &#8599;</a>`
                    : `<span></span>`}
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

/**
 * 3. Alumni Voices Testimonial Carousel
 */
function initVoicesCarousel(alumniList) {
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

  const FIRST_PERSON_REFLECTIONS = {
    'alumni-001': 'The research rigor and mentorship I received during my graduate studies gave me the confidence to build targeted mRNA therapies and mentor emerging scientists.',
    'alumni-002': 'The analytical foundation and lifelong bonds built on campus continue to anchor my global ventures—connecting me with inspiring founders across chapters.',
    'alumni-003': 'Leading the student AI & Robotics Society sparked my passion for multimodal intelligence and connected me with peers pushing frontiers around the world.',
    'alumni-004': 'Turning an undergraduate power-systems thesis into rural solar microgrids that now serve over 200,000 households started with mentors who believed early.',
    'alumni-007': 'Late nights in the campus fabrication bay with our rocketry team shaped how I solve propulsion integration challenges on orbital vehicles today.'
  };

  const voices = alumniList
    .filter(a => FIRST_PERSON_REFLECTIONS[a.uid] || (a.bio && a.bio.length > 35))
    .slice(0, 5);
  if (!voices.length) return;

  let index = 0;

  if (dotsEl) {
    dotsEl.innerHTML = voices.map((v, i) => `
      <button type="button" class="voice-dot-btn${i === 0 ? ' active' : ''}" data-voice-idx="${i}" role="tab" aria-selected="${i === 0}" aria-label="View reflection from ${escapeHTML(v.name)}"></button>
    `).join('');
  }

  const renderVoice = (idx, animate = false) => {
    const item = voices[idx];
    const fb = getFallbackAvatarDataURI(item.name);
    const photo = safeImageURL(item.photoURL, fb);
    const yr = item.gradYear ? `Class of '${String(item.gradYear).slice(-2)} \u2022 ` : '';
    const quoteText = FIRST_PERSON_REFLECTIONS[item.uid] || item.bio;
    const chapterText = [item.city, item.country].filter(Boolean)[0] || 'Global';

    const applyUpdate = () => {
      quoteEl.textContent = `\u201C${quoteText}\u201D`;
      if (pillEl) pillEl.textContent = `${item.verified ? 'Verified Alumnus' : 'Alumni Fellow'} \u2022 ${chapterText} Chapter`;
      if (linkEl) linkEl.href = `profile.html?id=${encodeURIComponent(item.uid)}`;
      if (nameEl) nameEl.textContent = item.name;
      if (roleEl) roleEl.textContent = `${yr}${item.jobTitle || 'Alumnus'}, ${item.company || 'GIET University'}`;
      if (counterEl) counterEl.textContent = `${idx + 1} / ${voices.length}`;
      if (avatarEl) {
        avatarEl.src = photo;
        avatarEl.alt = item.name;
        avatarEl.onerror = () => {
          if (avatarEl.src !== fb) avatarEl.src = fb;
        };
      }
      if (dotsEl) {
        dotsEl.querySelectorAll('.voice-dot-btn').forEach((d, i) => {
          const active = i === idx;
          d.classList.toggle('active', active);
          d.setAttribute('aria-selected', String(active));
        });
      }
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

  if (prevBtn.dataset.bound !== 'true') {
    prevBtn.dataset.bound = 'true';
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
}

/**
 * 4. Gazette Stories (Stitch Split Showcase + 2-Card Strip)
 */
async function initLatestStories() {
  const container = document.getElementById('home-stories-grid');
  if (!container) return;

  try {
    const stories = await getSubmissions('approved');
    if (!stories || stories.length === 0) {
      container.innerHTML = '<div class="empty-state"><p>No published stories yet.</p></div>';
      return;
    }

    const displayStories = stories.slice(0, 3);
    const lead = displayStories[0];
    const minis = displayStories.slice(1);
    const defaultStoryImg = 'images/news/giet-tejas-startup-odisha.webp';
    const leadImg = safeImageURL(lead.imageURL || lead.image, defaultStoryImg);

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
        const sImg = safeImageURL(story.imageURL || story.image, defaultStoryImg);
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
      img.addEventListener('error', () => {
        img.src = defaultStoryImg;
      }, { once: true });
    });
  } catch (error) {
    console.error('Error loading latest stories:', error);
  }
}

/**
 * 5. Featured Talks & Multimedia
 */
async function initFeaturedVideos() {
  const container = document.getElementById('home-videos-grid');
  if (!container) return;

  try {
    const videos = await getVideos();
    if (!videos || videos.length === 0) return;

    const displayVideos = videos.slice(0, 3);
    const localVideoThumbs = {
      'video-001': 'videos images/reunioun2.webp',
      'video-002': 'videos images/interview 2.webp',
      'video-003': 'videos images/campus1.webp',
      'video-004': 'videos images/event2.webp'
    };
    const resolveVideoThumb = (vid, idx) => {
      const localList = ['videos images/reunioun2.webp', 'videos images/interview 2.webp', 'videos images/campus1.webp', 'videos images/event2.webp'];
      return safeImageURL(
        vid.thumb || vid.imageOverride || localVideoThumbs[vid.id] || localList[idx % localList.length],
        'videos images/campus1.webp'
      );
    };

    const lead = displayVideos[0];
    const sidebars = displayVideos.slice(1);
    const leadThumb = resolveVideoThumb(lead, 0);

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
      sidebars.forEach((video, i) => {
        const thumb = resolveVideoThumb(video, i + 1);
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
      img.addEventListener('error', () => {
        img.src = 'videos images/campus1.webp';
      }, { once: true });
    });
  } catch (error) {
    console.error('Error loading featured videos:', error);
  }
}
