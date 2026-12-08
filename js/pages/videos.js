/**
 * ==========================================================================
 * PAGE LOGIC: VIDEOS (videos.html)
 * 100% DB-driven via /api/content?section=video
 * ==========================================================================
 */

import { getContentSection } from '../storage-service.js';
import {
  escapeHTML,
  safeImageURL,
  openAccessibleModal,
  closeAccessibleModal
} from '../nav.js';

let videos = [];
let videoMap = new Map();
let activeCategory = 'All';
let currentPage = 1;
const VIDEOS_PER_PAGE = 6;

function extractYouTubeId(input) {
  if (!input) return '';
  const str = String(input).trim();
  if (!/^https?:\/\//i.test(str)) return str;
  try {
    const url = new URL(str);
    if (url.hostname.includes('youtu.be')) return url.pathname.split('/').filter(Boolean)[0] || '';
    if (url.searchParams.get('v')) return url.searchParams.get('v');
    const match = url.pathname.match(/^\/(?:live|shorts|embed)\/([^/?#]+)/);
    return match ? match[1] : str;
  } catch {
    return str;
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  try {
    const raw = await getContentSection('video');
    videos = (raw || []).map(v => ({
      id: v.id,
      youtubeId: extractYouTubeId(v.embedId || v.mediaUrl || ''),
      title: v.title,
      category: v.category || 'Campus',
      imageOverride: v.imageURL || '',
      description: v.description || '',
      addedAt: v.dateLabel || v.createdAt || ''
    }));
    videoMap = new Map(videos.map(v => [String(v.id), v]));
  } catch (err) {
    console.error('Error loading videos from Turso:', err);
  }

  buildPills();
  renderGrid();
  initModal();
});

function buildPills() {
  const container = document.getElementById('video-category-pills');
  if (!container) return;

  const categories = ['All', ...new Set(videos.map(v => v.category).filter(Boolean))];
  container.innerHTML = categories.map(cat => `
    <button
      class="category-pill${cat === activeCategory ? ' active' : ''}"
      data-cat="${escapeHTML(cat)}"
      aria-pressed="${cat === activeCategory}"
      type="button"
    >${escapeHTML(cat)}</button>
  `).join('');

  container.addEventListener('click', e => {
    const pill = e.target.closest('.category-pill');
    if (!pill || pill.dataset.cat === activeCategory) return;
    activeCategory = pill.dataset.cat;
    currentPage = 1;
    container.querySelectorAll('.category-pill').forEach(p => {
      const active = p === pill;
      p.classList.toggle('active', active);
      p.setAttribute('aria-pressed', String(active));
    });
    renderGrid();
  });
}

function renderGrid() {
  const grid = document.getElementById('videos-grid');
  if (!grid) return;

  const list = activeCategory === 'All'
    ? videos
    : videos.filter(v => v.category === activeCategory);

  if (!list.length) {
    grid.innerHTML = `
      <div class="vg-empty-state" role="status">
        <div class="vg-empty-icon" aria-hidden="true">🎬</div>
        <h3 class="vg-empty-title">No Videos Found</h3>
        <p class="vg-empty-text">No recordings have been added in this category yet.</p>
      </div>
    `;
    renderPagination(0);
    return;
  }

  const totalPages = Math.ceil(list.length / VIDEOS_PER_PAGE) || 1;
  if (currentPage > totalPages) currentPage = totalPages;

  const startIndex = (currentPage - 1) * VIDEOS_PER_PAGE;
  const pageItems = list.slice(startIndex, startIndex + VIDEOS_PER_PAGE);

  grid.innerHTML = pageItems.map((v, idx) => buildCardHTML(v, idx)).join('');

  const fallbackSvg = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='640' height='360'%3E%3Crect width='640' height='360' fill='%230B192C'/%3E%3Ctext x='50%25' y='50%25' dominant-baseline='middle' text-anchor='middle' fill='%23D4AF37' font-size='48'%3E%E2%96%B6%3C/text%3E%3C/svg%3E";
  grid.querySelectorAll('.video-thumb-img').forEach(img => {
    img.addEventListener('error', () => {
      if (img.src !== fallbackSvg) img.src = fallbackSvg;
    }, { once: true });
  });

  renderPagination(totalPages);
  initScrollReveal();
}

function renderPagination(totalPages) {
  const pagination = document.getElementById('videos-pagination');
  if (!pagination) return;
  if (totalPages <= 1) {
    pagination.style.display = 'none';
    pagination.innerHTML = '';
    return;
  }
  pagination.style.display = 'flex';

  let html = `<button class="pagination-btn" type="button" data-page="${currentPage - 1}" ${currentPage === 1 ? 'disabled' : ''}>Previous</button>`;
  for (let page = 1; page <= totalPages; page++) {
    html += `<button class="pagination-btn${page === currentPage ? ' active' : ''}" type="button" data-page="${page}" aria-current="${page === currentPage ? 'page' : 'false'}">${page}</button>`;
  }
  html += `<button class="pagination-btn" type="button" data-page="${currentPage + 1}" ${currentPage === totalPages ? 'disabled' : ''}>Next</button>`;
  pagination.innerHTML = html;

  pagination.onclick = e => {
    const button = e.target.closest('.pagination-btn');
    if (!button || button.disabled) return;
    const page = Number(button.dataset.page);
    if (!page || page === currentPage) return;
    currentPage = page;
    renderGrid();
    const grid = document.getElementById('videos-grid');
    if (grid) window.scrollTo({ top: grid.getBoundingClientRect().top + window.scrollY - 120, behavior: 'smooth' });
  };
}

function formatDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
}

function buildCardHTML(v, idx = 0) {
  const thumbUrl = safeImageURL(
    v.imageOverride,
    v.youtubeId ? `https://img.youtube.com/vi/${encodeURIComponent(v.youtubeId)}/hqdefault.jpg` : 'videos images/campus1.webp'
  );
  const dateLabel = formatDate(v.addedAt);
  const isAboveFold = idx < 3;

  return `
    <article class="video-card${isAboveFold ? '' : ' reveal'}" data-vid-id="${escapeHTML(v.id)}" tabindex="0" role="button" aria-label="Play video: ${escapeHTML(v.title)}">
      <div class="video-thumb-wrap">
        <img src="${escapeHTML(thumbUrl)}" alt="Thumbnail for ${escapeHTML(v.title)}" class="video-thumb-img" loading="${isAboveFold ? 'eager' : 'lazy'}" ${idx === 0 ? 'fetchpriority="high"' : ''} decoding="async" />
        <div class="video-play-btn" aria-hidden="true">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="5 3 19 12 5 21 5 3"/></svg>
        </div>
        <div class="video-hover-overlay" aria-hidden="true">
          <span class="vho-cat">${escapeHTML(v.category)}</span>
          <p class="vho-title">${escapeHTML(v.title)}</p>
        </div>
      </div>
      <div class="video-card-body">
        <span class="video-card-cat">${escapeHTML(v.category)}</span>
        <h3 class="video-card-title">${escapeHTML(v.title)}</h3>
        ${v.description ? `<p class="video-card-desc">${escapeHTML(v.description)}</p>` : ''}
        ${dateLabel ? `<time class="video-card-date">${escapeHTML(dateLabel)}</time>` : ''}
      </div>
    </article>
  `;
}

function initModal() {
  const modal = document.getElementById('theater-modal');
  const closeBtn = document.getElementById('close-theater-modal');
  const grid = document.getElementById('videos-grid');
  if (!modal) return;

  const activate = e => {
    const card = e.target.closest('.video-card');
    if (!card) return;
    const vid = videoMap.get(String(card.dataset.vidId));
    if (!vid) return;
    const iframe = document.getElementById('theater-iframe');
    const titleEl = document.getElementById('theater-video-title');
    const descEl = document.getElementById('theater-video-desc');
    const catEl = document.getElementById('theater-video-cat');

    if (iframe) {
      iframe.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(vid.youtubeId)}?autoplay=1&rel=0&modestbranding=1`;
    }
    if (titleEl) titleEl.textContent = vid.title;
    if (descEl) descEl.textContent = vid.description;
    if (catEl) catEl.textContent = vid.category;
    openAccessibleModal(modal, closeBtn, card);
  };

  grid?.addEventListener('click', activate);
  grid?.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      activate(e);
    }
  });

  const closeModal = () => {
    const iframe = document.getElementById('theater-iframe');
    if (iframe) iframe.src = '';
    closeAccessibleModal(modal);
  };

  closeBtn?.addEventListener('click', closeModal);
  modal.addEventListener('click', e => { if (e.target === modal) closeModal(); });
}

function initScrollReveal() {
  const els = document.querySelectorAll('.reveal');
  if (!els.length) return;
  els.forEach(el => el.classList.add('is-visible'));
}
