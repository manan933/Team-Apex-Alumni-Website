/**
 * ==========================================================================
 * PAGE LOGIC: ALUMNI EVENTS & REUNIONS (events.html)
 * 100% DB-driven via /api/content?page=events
 * ==========================================================================
 */

import { getPageContent } from '../storage-service.js';
import {
  escapeHTML,
  safeImageURL,
  safeExternalURL,
  openAccessibleModal,
  closeAccessibleModal
} from '../nav.js';

const PAGE_SIZE = 6;
const EVENT_FALLBACK_IMG = 'giet-logo.webp';

let pastEventsData = [];
let upcomingEventsData = [];
let pastEventsCurrentPage = 1;
let upcomingEventsCurrentPage = 1;

const pastEventsList = document.getElementById('past-events-list');
const pastEventsPagination = document.getElementById('past-events-pagination');
const upcomingEventsList = document.getElementById('upcoming-events-list');
const upcomingEventsPagination = document.getElementById('upcoming-events-pagination');

const mediaModal = document.getElementById('media-modal');
const closeMediaModalBtn = document.getElementById('close-media-modal');
const mediaModalCloseBtn = document.getElementById('media-modal-close-btn');
const mediaModalBody = document.getElementById('media-modal-body');
const mediaModalTitle = document.getElementById('media-modal-title');
const mediaModalBadge = document.getElementById('media-modal-badge');
const mediaExternalLink = document.getElementById('media-external-link');

function normalizeEvent(item) {
  const meta = item.metadata || {};
  const parts = String(item.dateLabel || '').trim().split(/[\s,]+/);
  return {
    id: item.id,
    title: item.title,
    month: meta.month || (parts[0] || 'EVENT').toUpperCase().slice(0, 3),
    day: meta.day || (parts[1] || '01'),
    year: meta.year || (parts[2] || ''),
    dateDisplay: meta.dateDisplay || item.dateLabel || '',
    time: item.timeLabel || '',
    location: item.location || '',
    speaker: item.organizerOrRole || '',
    description: item.description || item.body || '',
    coverImage: safeImageURL(item.imageURL, EVENT_FALLBACK_IMG),
    mediaType: item.category || (String(item.mediaUrl || '').includes('instagram') ? 'Instagram' : 'YouTube'),
    mediaUrl: item.mediaUrl || '',
    embedUrl: item.embedId || '',
    statusNote: item.statusBadge || 'Open to All Alumni & Students'
  };
}

function createPastEventCardHTML(event) {
  return `
    <article class="event-card" data-event-id="${escapeHTML(event.id)}">
      <div class="event-card-img-wrap">
        <img src="${escapeHTML(event.coverImage)}" alt="${escapeHTML(event.title)}" class="event-card-img" loading="lazy" />
        <div class="event-card-date-floating event-date-badge" aria-label="Date: ${escapeHTML(event.month)} ${escapeHTML(event.day)}">
          <span class="event-date-month">${escapeHTML(event.month)}</span>
          <span class="event-date-day">${escapeHTML(event.day)}</span>
        </div>
      </div>
      <div class="event-card-body">
        <h3 class="event-card-title">${escapeHTML(event.title)}</h3>
        ${event.description ? `<p class="event-card-desc">${escapeHTML(event.description)}</p>` : ''}
        <div class="event-meta-list">
          ${event.time ? `
            <div class="event-meta-item">
              <svg class="event-meta-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
              <span>${escapeHTML(event.time)}</span>
            </div>` : ''}
          ${event.location ? `
            <div class="event-meta-item">
              <svg class="event-meta-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg>
              <span>${escapeHTML(event.location)}</span>
            </div>` : ''}
          ${event.speaker ? `
            <div class="event-meta-item">
              <svg class="event-meta-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
              <span>${escapeHTML(event.speaker)}</span>
            </div>` : ''}
        </div>
      </div>
      ${(event.mediaUrl || event.embedUrl || event.description) ? `
        <div class="event-card-actions">
          <button type="button" class="btn btn-outline btn-sm view-media-btn" data-event-id="${escapeHTML(event.id)}">
            View Event Media &rarr;
          </button>
        </div>` : ''}
    </article>
  `;
}

function createUpcomingEventCardHTML(event) {
  return `
    <article class="event-card" data-event-id="${escapeHTML(event.id)}">
      <div class="event-card-img-wrap">
        <img src="${escapeHTML(event.coverImage)}" alt="${escapeHTML(event.title)}" class="event-card-img" loading="lazy" />
        <div class="event-card-date-floating event-date-badge" aria-label="Date: ${escapeHTML(event.month)} ${escapeHTML(event.day)}">
          <span class="event-date-month">${escapeHTML(event.month)}</span>
          <span class="event-date-day">${escapeHTML(event.day)}</span>
        </div>
      </div>
      <div class="event-card-body">
        <h3 class="event-card-title">${escapeHTML(event.title)}</h3>
        ${event.description ? `<p class="event-card-desc">${escapeHTML(event.description)}</p>` : ''}
        <div class="event-meta-list">
          ${event.time ? `
            <div class="event-meta-item">
              <svg class="event-meta-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
              <span>${escapeHTML(event.time)}</span>
            </div>` : ''}
          ${event.location ? `
            <div class="event-meta-item">
              <svg class="event-meta-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg>
              <span>${escapeHTML(event.location)}</span>
            </div>` : ''}
          ${event.speaker ? `
            <div class="event-meta-item">
              <svg class="event-meta-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
              <span>${escapeHTML(event.speaker)}</span>
            </div>` : ''}
        </div>
      </div>
      <div class="event-card-actions">
        <span class="upcoming-status-badge">
          <span class="status-dot" aria-hidden="true"></span>
          ${escapeHTML(event.statusNote || 'Upcoming Gathering')}
        </span>
      </div>
    </article>
  `;
}

function attachCardImageFallbacks(container) {
  container?.querySelectorAll('.event-card-img').forEach(img => {
    img.addEventListener('error', () => {
      if (!img.src.endsWith(EVENT_FALLBACK_IMG)) img.src = EVENT_FALLBACK_IMG;
    }, { once: true });
  });
}

function renderPastEvents(page = 1) {
  if (!pastEventsList) return;
  pastEventsCurrentPage = page;

  if (!pastEventsData.length) {
    pastEventsList.innerHTML = '<div class="empty-state" style="grid-column:1/-1; padding: var(--space-8);"><p class="empty-text">No past events recorded yet.</p></div>';
    renderPaginationControls('past', 0, PAGE_SIZE, 1);
    return;
  }

  const startIndex = (page - 1) * PAGE_SIZE;
  const pageItems = pastEventsData.slice(startIndex, startIndex + PAGE_SIZE);
  pastEventsList.innerHTML = pageItems.map(createPastEventCardHTML).join('');
  attachCardImageFallbacks(pastEventsList);
  renderPaginationControls('past', pastEventsData.length, PAGE_SIZE, page);
}

function renderUpcomingEvents(page = 1) {
  if (!upcomingEventsList) return;
  upcomingEventsCurrentPage = page;

  if (!upcomingEventsData.length) {
    upcomingEventsList.innerHTML = '<div class="empty-state" style="grid-column:1/-1; padding: var(--space-8);"><p class="empty-text">No upcoming events scheduled yet.</p></div>';
    renderPaginationControls('upcoming', 0, PAGE_SIZE, 1);
    return;
  }

  const startIndex = (page - 1) * PAGE_SIZE;
  const pageItems = upcomingEventsData.slice(startIndex, startIndex + PAGE_SIZE);
  upcomingEventsList.innerHTML = pageItems.map(createUpcomingEventCardHTML).join('');
  attachCardImageFallbacks(upcomingEventsList);
  renderPaginationControls('upcoming', upcomingEventsData.length, PAGE_SIZE, page);
}

function renderPaginationControls(type, totalItems, pageSize, currentPage) {
  const container = type === 'past' ? pastEventsPagination : upcomingEventsPagination;
  if (!container) return;

  const totalPages = Math.ceil(totalItems / pageSize) || 1;
  if (totalPages <= 1) {
    container.style.display = 'none';
    container.innerHTML = '';
    return;
  }
  container.style.display = 'flex';

  let pagesHTML = '';
  for (let i = 1; i <= totalPages; i++) {
    const isActive = i === currentPage;
    pagesHTML += `<button type="button" class="page-number ${isActive ? 'active' : ''}" data-page="${i}" ${isActive ? 'aria-current="page"' : ''}>${i}</button>`;
  }

  container.innerHTML = `
    <nav class="pagination-nav" aria-label="${type === 'past' ? 'Past' : 'Upcoming'} events navigation">
      <button type="button" class="pagination-btn pagination-prev" ${currentPage <= 1 ? 'disabled' : ''}>&larr; Previous</button>
      <div class="pagination-pages">${pagesHTML}</div>
      <button type="button" class="pagination-btn pagination-next" ${currentPage >= totalPages ? 'disabled' : ''}>Next &rarr;</button>
    </nav>
  `;

  container.querySelector('.pagination-prev')?.addEventListener('click', () => {
    if (currentPage > 1) {
      type === 'past' ? renderPastEvents(currentPage - 1) : renderUpcomingEvents(currentPage - 1);
      document.getElementById(`${type}-events-section`)?.scrollIntoView({ behavior: 'smooth' });
    }
  });
  container.querySelector('.pagination-next')?.addEventListener('click', () => {
    if (currentPage < totalPages) {
      type === 'past' ? renderPastEvents(currentPage + 1) : renderUpcomingEvents(currentPage + 1);
      document.getElementById(`${type}-events-section`)?.scrollIntoView({ behavior: 'smooth' });
    }
  });
  container.querySelectorAll('.page-number').forEach(btn => {
    btn.addEventListener('click', () => {
      const p = parseInt(btn.dataset.page, 10);
      if (p && p !== currentPage) {
        type === 'past' ? renderPastEvents(p) : renderUpcomingEvents(p);
        document.getElementById(`${type}-events-section`)?.scrollIntoView({ behavior: 'smooth' });
      }
    });
  });
}

function extractYouTubeId(url) {
  if (!url) return '';
  const trimmed = String(url).trim();
  if (!/^https?:\/\//i.test(trimmed)) {
    return /^[a-zA-Z0-9_-]{6,}$/.test(trimmed) ? trimmed : '';
  }
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.replace(/^www\.|^m\./gi, '');
    if (host === 'youtu.be') return parsed.pathname.split('/').filter(Boolean)[0] || '';
    if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      if (parsed.pathname === '/watch') return parsed.searchParams.get('v') || '';
      const match = parsed.pathname.match(/^\/(?:live|shorts|embed)\/([^/?#]+)/);
      if (match) return match[1];
    }
  } catch {}
  return '';
}

function getYouTubeEmbedSrc(event) {
  const videoId = extractYouTubeId(event.mediaUrl) || extractYouTubeId(event.embedUrl);
  return videoId ? `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&rel=0&modestbranding=1` : '';
}

function openMediaModal(event, triggerBtn = null) {
  if (!mediaModal || !event) return;
  if (mediaModalTitle) mediaModalTitle.textContent = `${event.title} — Event Media`;
  if (mediaModalBadge) mediaModalBadge.textContent = event.mediaType === 'Instagram' ? 'Instagram Reel' : 'Event Highlight';

  const safeExtUrl = safeExternalURL(event.mediaUrl) || '#';
  if (mediaExternalLink) {
    mediaExternalLink.href = safeExtUrl;
    mediaExternalLink.textContent = event.mediaType === 'Instagram' ? 'Open Reel on Instagram ↗' : 'Open Link ↗';
    mediaExternalLink.style.display = safeExtUrl === '#' ? 'none' : 'inline-flex';
  }

  openAccessibleModal(mediaModal, closeMediaModalBtn, triggerBtn);

  if (mediaModalBody) {
    const embedSrc = getYouTubeEmbedSrc(event);
    if (embedSrc) {
      mediaModalBody.innerHTML = `
        <div class="media-video-container">
          <iframe src="${escapeHTML(embedSrc)}" title="${escapeHTML(event.title)}" width="100%" height="100%" frameborder="0" referrerpolicy="strict-origin-when-cross-origin" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe>
        </div>
        <div class="media-info-block">
          <p class="media-meta-text">${[event.dateDisplay, event.location].filter(Boolean).map(escapeHTML).join(' &bull; ')}</p>
          <p class="media-desc-text">${escapeHTML(event.description)}</p>
        </div>
      `;
    } else {
      mediaModalBody.innerHTML = `
        <div class="media-instagram-card">
          <div class="media-instagram-preview">
            <img src="${escapeHTML(event.coverImage)}" alt="${escapeHTML(event.title)}" class="media-instagram-thumb" />
          </div>
          <div class="media-info-block">
            <p class="media-meta-text">${[event.dateDisplay, event.location].filter(Boolean).map(escapeHTML).join(' &bull; ')}</p>
            <p class="media-desc-text">${escapeHTML(event.description)}</p>
          </div>
        </div>
      `;
    }
  }
}

function closeMediaModal() {
  if (!mediaModal) return;
  if (mediaModalBody) mediaModalBody.innerHTML = '';
  closeAccessibleModal(mediaModal);
}

async function initEventsPage() {
  try {
    const res = await getPageContent('events');
    const bySection = res.bySection || {};
    pastEventsData = (bySection.event_past || []).map(normalizeEvent);
    upcomingEventsData = (bySection.event_upcoming || []).map(normalizeEvent);
  } catch (err) {
    console.error('Error loading events from Turso:', err);
  }

  renderPastEvents(1);
  renderUpcomingEvents(1);

  document.addEventListener('click', (e) => {
    const btn = e.target.closest('.view-media-btn');
    if (btn) {
      const eventId = btn.dataset.eventId;
      const found = pastEventsData.find(ev => String(ev.id) === String(eventId));
      if (found) openMediaModal(found, btn);
    }
  });

  closeMediaModalBtn?.addEventListener('click', closeMediaModal);
  mediaModalCloseBtn?.addEventListener('click', closeMediaModal);
  mediaModal?.addEventListener('click', (e) => { if (e.target === mediaModal) closeMediaModal(); });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initEventsPage);
} else {
  initEventsPage();
}
