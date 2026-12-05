/**
 * ==========================================================================
 * PAGE LOGIC: HOMEPAGE (index.html)
 * Animated stats, Generations timeline, Spotlight, Gazette stories, Videos
 * ==========================================================================
 */

import { getAlumni, getSubmissions, getVideos, getStats } from '../storage-service.js';
import { escapeHTML, safeImageURL, getFallbackAvatarDataURI } from '../nav.js';

function formatDate(isoString) {
  if (!isoString) return '';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

document.addEventListener('DOMContentLoaded', () => {
  Promise.all([
    initStatsCounter(),
    initSpotlightAlumni(),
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
 * 2. Distinguished Alumni Spotlight
 */
async function initSpotlightAlumni() {
  const container = document.getElementById('spotlight-container');
  if (!container) return;

  try {
    const alumniList = await getAlumni();
    if (!alumniList || alumniList.length === 0) return;

    const featured = alumniList.find(a => a.uid === 'alumni-001') || alumniList[0];
    const quote = featured.bio || "Where lasting legacy shapes the next horizon.";
    const fallbackAvatar = getFallbackAvatarDataURI(featured.name);
    const photo = safeImageURL(featured.photoURL, fallbackAvatar);
    const industryLabel = featured.industry ? featured.industry.split('&')[0].trim() : 'Alumni';
    const classSuffix = featured.gradYear ? `'${String(featured.gradYear).slice(-2)}` : '';

    container.innerHTML = `
      <div class="spotlight-card">
        <div class="spotlight-image-col">
          <img src="${escapeHTML(photo)}" alt="${escapeHTML(featured.name)}" class="spotlight-img" loading="lazy" />
        </div>
        <div class="spotlight-content-col">
          <blockquote class="spotlight-quote">
            "${escapeHTML(quote)}"
          </blockquote>
          <div class="spotlight-meta">
            <div class="spotlight-name">${escapeHTML(featured.name)}</div>
            <div class="spotlight-details">${escapeHTML(featured.jobTitle || 'Fellow')} at <strong>${escapeHTML(featured.company || 'GIET Network')}</strong>${classSuffix ? ` &bull; Class of ${escapeHTML(classSuffix)}` : ''}</div>
          </div>
          <div style="margin-top: var(--space-6); display:flex; gap:var(--space-3); flex-wrap:wrap;">
            <a href="profile.html?id=${encodeURIComponent(featured.uid)}" class="btn btn-accent btn-sm">
              View Full Editorial Profile &rarr;
            </a>
            ${featured.industry ? `
              <a href="directory.html?industry=${encodeURIComponent(featured.industry)}" class="btn btn-outline-white btn-sm">
                More in ${escapeHTML(industryLabel)}
              </a>
            ` : ''}
          </div>
        </div>
      </div>
    `;

    const img = container.querySelector('.spotlight-img');
    if (img) {
      img.addEventListener('error', () => {
        img.src = fallbackAvatar;
      }, { once: true });
    }
  } catch (error) {
    console.error('Error loading spotlight alumni:', error);
  }
}

/**
 * 4. Gazette Stories (2/3 Lead + 1/3 Sidebar)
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

    const displayStories = stories.slice(0, 4);
    const lead = displayStories[0];
    const sidebars = displayStories.slice(1);
    const defaultStoryImg = 'images/news/giet-tejas-startup-odisha.webp';

    const leadImg = safeImageURL(lead.imageURL || lead.image, defaultStoryImg);

    let html = `
      <a href="news.html#latest-giet" class="story-lead" style="text-decoration:none; color:inherit;">
        <img src="${escapeHTML(leadImg)}" alt="${escapeHTML(lead.title)}" loading="lazy" class="story-home-img" />
        <div class="story-lead-body">
          <span class="badge badge-accent">${escapeHTML(lead.category || 'Gazette Feature')}</span>
          <h3 style="margin-top: var(--space-3); font-family: var(--font-heading); font-size: var(--text-2xl); color: var(--color-primary);">
            ${escapeHTML(lead.title)}
          </h3>
          <p style="font-size: var(--text-sm); color: var(--color-text-secondary); line-height: var(--leading-relaxed); margin-top: var(--space-2);">
            ${escapeHTML(lead.excerpt || (lead.body ? lead.body.slice(0, 160) + '...' : ''))}
          </p>
          <div style="font-size: var(--text-xs); color: var(--color-text-muted); margin-top: var(--space-4); border-top: 1px solid var(--color-border-subtle); padding-top: var(--space-3);">
            By <strong>${escapeHTML(lead.authorName || 'Alumni Contributor')}</strong>${lead.createdAt ? ` &bull; ${formatDate(lead.createdAt)}` : ''}
          </div>
        </div>
      </a>
    `;

    if (sidebars.length > 0) {
      html += `<div class="story-sidebar">`;
      sidebars.forEach(story => {
        const sImg = safeImageURL(story.imageURL || story.image, defaultStoryImg);
        html += `
          <a href="news.html#latest-giet" class="story-sidebar-item" style="text-decoration:none; color:inherit;">
            <img src="${escapeHTML(sImg)}" alt="${escapeHTML(story.title)}" loading="lazy" class="story-home-img" />
            <div class="story-sidebar-content">
              <span class="badge badge-subtle" style="font-size: 0.65rem;">${escapeHTML(story.category || 'News')}</span>
              <h4>${escapeHTML(story.title)}</h4>
              <span style="font-size: var(--text-xs); color: var(--color-text-muted);">${formatDate(story.createdAt)}</span>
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
