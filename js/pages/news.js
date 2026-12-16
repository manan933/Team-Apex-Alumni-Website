/**
 * ==========================================================================
 * GIET ALUMNI GAZETTE & NEWS LOGIC (ES Module — 100% Turso DB-Driven)
 * ==========================================================================
 */

import { getPageContent, createSubmission, submitPublicProject } from '../storage-service.js';
import { getCurrentUser, onAuthStateChange } from '../auth.js';
import {
  escapeHTML,
  safeImageURL,
  showToast,
  getFallbackAvatarDataURI,
  openAccessibleModal,
  closeAccessibleModal
} from '../nav.js';

let allStories = [];
let allArticles = [];
let communityStories = [];
let allReadableMap = new Map();
let activeCategory = 'all';
let searchTerm = '';
const STORIES_PER_PAGE = 4;
const ARTICLES_PER_PAGE = 2;
const COMMUNITY_PER_PAGE = 2;
let currentStoriesPage = 1;
let currentArticlesPage = 1;
let currentCommunityPage = 1;
let scrollObserver = null;

function readingTime(text = '') {
  const words = String(text).trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 220));
}

function scrollToId(id) {
  const el = document.getElementById(id);
  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function registerStoryMap(items = []) {
  items.forEach(item => {
    if (item?.id) allReadableMap.set(String(item.id), item);
  });
}

function findStoryById(id) {
  return allReadableMap.get(String(id)) || null;
}

function initScrollAnimations() {
  const targets = document.querySelectorAll(
    '.featured-main, .featured-small, .placement-spotlight-copy, .placement-highlight-card, ' +
    '.news-card, .trending-panel, .image-story-card, .spotlight-image, .spotlight-content, ' +
    '.gazette-cover'
  );

  if (!('IntersectionObserver' in window)) {
    targets.forEach(el => el.classList.add('revealed'));
    return;
  }

  if (!scrollObserver) {
    scrollObserver = new IntersectionObserver((entries, observer) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add('revealed');
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.06, rootMargin: '0px 0px -15px 0px' });
  }

  targets.forEach(el => {
    el.classList.add('js-scroll-reveal', 'scroll-reveal');
    const rect = el.getBoundingClientRect();
    if (rect.top < (window.innerHeight || 900) && rect.bottom > 0) {
      el.classList.add('revealed');
    } else {
      scrollObserver.observe(el);
    }
  });
}

/* =========================================================
   SECTION RENDERERS (FROM TURSO DB)
   ========================================================= */

function renderFeaturedStories(featured = []) {
  const container = document.getElementById('featured-layout');
  if (!container) return;

  const list = featured.length ? featured : allStories.slice(0, 3);
  if (!list.length) {
    container.innerHTML = '<div class="empty-state" style="grid-column:1/-1;"><p>No featured stories published yet.</p></div>';
    return;
  }

  const lead = list[0];
  const smalls = list.slice(1, 3);
  const leadImg = safeImageURL(lead.imageURL, 'images/news/education-excellence-award.webp');

  container.innerHTML = `
    <article class="featured-main story-jump" data-story-id="${escapeHTML(lead.id)}" tabindex="0" role="button">
      <div class="featured-image">
        <img src="${escapeHTML(leadImg)}" alt="${escapeHTML(lead.title)}" fetchpriority="high" decoding="async" />
        <div class="slide-overlay">
          <div class="slide-overlay-content">
            ${lead.badgeText || lead.category ? `<span class="featured-tag">${escapeHTML((lead.badgeText || lead.category).toUpperCase())}</span>` : ''}
            <h3>${escapeHTML(lead.title)}</h3>
            <p>${escapeHTML(lead.description || lead.excerpt || '')}</p>
            ${lead.organizerOrRole || lead.authorName ? `<div class="featured-byline"><span>${escapeHTML(lead.organizerOrRole || lead.authorName)}</span></div>` : ''}
            <strong>Read Full Story →</strong>
          </div>
        </div>
      </div>
    </article>
    <div class="featured-side">
      ${smalls.map(s => `
        <article class="featured-small story-jump" data-story-id="${escapeHTML(s.id)}" tabindex="0" role="button">
          <img src="${escapeHTML(safeImageURL(s.imageURL, 'images/news/smart-bin-hackathon.webp'))}" alt="${escapeHTML(s.title)}" decoding="async" />
          <div class="small-overlay">
            <div>
              ${s.category ? `<small>${escapeHTML(s.category.toUpperCase())}</small>` : ''}
              <h3>${escapeHTML(s.title)}</h3>
              <p class="small-excerpt">${escapeHTML(s.description || s.excerpt || '')}</p>
            </div>
          </div>
        </article>
      `).join('')}
    </div>
  `;

  container.querySelectorAll('.story-jump').forEach(card => {
    const activate = () => {
      const story = findStoryById(card.dataset.storyId);
      if (story) openReader(story, card);
    };
    card.addEventListener('click', activate);
    card.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); activate(); }
    });
  });
}

function renderPlacementSpotlightAndGrid(placements = []) {
  const countStat = document.getElementById('placement-count-stat');
  const tagsWrap = document.getElementById('recruiter-tags-list');
  const highlightCard = document.getElementById('placement-highlight-card');

  if (countStat) countStat.textContent = String(placements.length);

  if (tagsWrap) {
    const companies = [...new Set(placements.map(p => p.companyOrOrg).filter(Boolean))].slice(0, 6);
    tagsWrap.innerHTML = companies.map(c => `<span>${escapeHTML(c)}</span>`).join('');
  }

  const spotlight = placements.find(p => p.metadata?.spotlight) || placements[0];
  if (highlightCard) {
    if (!spotlight) {
      highlightCard.innerHTML = '<div style="padding: var(--space-8); text-align:center;">No highlighted placement record yet.</div>';
    } else {
      const fb = getFallbackAvatarDataURI(spotlight.title);
      const imgSrc = safeImageURL(spotlight.imageURL, fb);
      const pill = spotlight.metadata?.pill || spotlight.badgeText || spotlight.category;
      highlightCard.innerHTML = `
        <div class="placement-highlight-image">
          <img src="${escapeHTML(imgSrc)}" data-fallback="${escapeHTML(fb)}" alt="${escapeHTML(spotlight.title)}" loading="lazy" decoding="async" />
          ${pill ? `<div class="placement-package">${escapeHTML(pill)}</div>` : ''}
        </div>
        <div class="placement-highlight-content">
          <h3>${escapeHTML(spotlight.title)}</h3>
          ${spotlight.batchLabel ? `<p>Alumni Milestone · ${escapeHTML(spotlight.batchLabel)}</p>` : ''}
          ${spotlight.subtitle ? `<div class="role-designation">${escapeHTML(spotlight.subtitle)}</div>` : ''}
          ${spotlight.companyOrOrg ? `<strong>${escapeHTML(spotlight.companyOrOrg)}</strong>` : ''}
        </div>
      `;
    }
  }

  document.querySelectorAll('.placement-spotlight img[data-fallback]').forEach(img => {
    img.addEventListener('error', () => {
      const fb = img.getAttribute('data-fallback');
      if (fb && img.src !== fb) img.src = fb;
    }, { once: true });
  });
}

function renderStoryCardGrid(containerId, items = [], buttonLabel = 'Read Article →') {
  const container = document.getElementById(containerId);
  if (!container) return;

  if (!items.length) {
    container.innerHTML = '<div class="empty-state" style="grid-column:1/-1;"><p>No entries in this section yet.</p></div>';
    return;
  }

  container.innerHTML = items.map(item => {
    const imgSrc = safeImageURL(item.imageURL, 'images/news/giet-tejas-startup-odisha.webp');
    return `
      <article class="image-story-card" data-story-id="${escapeHTML(item.id)}" tabindex="0" role="button">
        <div class="image-story-image">
          <img src="${escapeHTML(imgSrc)}" alt="${escapeHTML(item.title)}" loading="lazy" decoding="async" />
        </div>
        <div class="image-story-content">
          ${item.badgeText || item.category ? `<small>${escapeHTML((item.badgeText || item.category).toUpperCase())}</small>` : ''}
          <h3>${escapeHTML(item.title)}</h3>
          <p>${escapeHTML(item.description || item.excerpt || '')}</p>
          <button type="button" class="story-action" data-story-id="${escapeHTML(item.id)}">${escapeHTML(buttonLabel)}</button>
        </div>
      </article>
    `;
  }).join('');

  container.querySelectorAll('.image-story-card').forEach(card => {
    const activate = () => {
      const story = findStoryById(card.dataset.storyId);
      if (story) openReader(story, card);
    };
    card.addEventListener('click', activate);
    card.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); activate(); }
    });
  });
}

function renderNewsSpotlight(spotlights = []) {
  const sec = document.getElementById('alumni-spotlight');
  if (!sec) return;
  const item = spotlights[0];
  if (!item) {
    sec.style.display = 'none';
    return;
  }
  sec.style.display = '';
  const metrics = Array.isArray(item.metadata?.metrics) ? item.metadata.metrics : [];
  const imgSrc = safeImageURL(item.imageURL, 'images/news/shakti-prasad-pattnaik-amazon.webp');

  sec.innerHTML = `
    <div class="spotlight-image">
      <img src="${escapeHTML(imgSrc)}" alt="${escapeHTML(item.title)}" loading="lazy" />
    </div>
    <div class="spotlight-content">
      <h2>${escapeHTML(item.title)}</h2>
      ${item.subtitle ? `<h3>${escapeHTML(item.subtitle)}</h3>` : ''}
      ${item.badgeText ? `<p class="spotlight-role">${escapeHTML(item.badgeText)}</p>` : ''}
      ${item.description ? `<blockquote>&ldquo;${escapeHTML(item.description)}&rdquo;</blockquote>` : ''}
      ${metrics.length ? `
        <div class="spotlight-achievements">
          ${metrics.map(m => `<div><strong>${escapeHTML(m.strong)}</strong><span>${escapeHTML(m.span)}</span></div>`).join('')}
        </div>` : ''}
      <button type="button" class="spotlight-button" data-story-id="${escapeHTML(item.id)}">Read Story →</button>
    </div>
  `;

  sec.querySelector('.spotlight-button')?.addEventListener('click', e => {
    const story = findStoryById(item.id);
    if (story) openReader(story, e.currentTarget);
  });
}

function renderPaginatedCardGrid({
  gridId,
  paginationId,
  items = [],
  currentPage = 1,
  perPage = 3,
  buttonLabel = 'Read Article →',
  emptyText = 'No entries in this section yet.',
  unitLabel = 'items',
  onPageChange
}) {
  const grid = document.getElementById(gridId);
  const paginationNav = document.getElementById(paginationId);
  if (!grid) return;

  if (!items.length) {
    grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1;"><p>${escapeHTML(emptyText)}</p></div>`;
    if (paginationNav) { paginationNav.innerHTML = ''; paginationNav.style.display = 'none'; }
    return;
  }

  const totalPages = Math.max(1, Math.ceil(items.length / perPage));
  const safePage = Math.max(1, Math.min(totalPages, currentPage));
  const start = (safePage - 1) * perPage;
  const pageItems = items.slice(start, start + perPage);

  renderStoryCardGrid(gridId, pageItems, buttonLabel);

  if (!paginationNav) return;
  if (totalPages <= 1) {
    paginationNav.innerHTML = '';
    paginationNav.style.display = 'none';
    return;
  }

  paginationNav.style.display = 'flex';
  let html = `<button type="button" class="pagination-btn pagination-prev" ${safePage === 1 ? 'disabled' : ''} data-page="${safePage - 1}">← Prev</button>`;
  for (let i = 1; i <= totalPages; i++) {
    html += `<button type="button" class="pagination-btn pagination-num ${i === safePage ? 'active' : ''}" data-page="${i}" aria-current="${i === safePage ? 'page' : 'false'}">${i}</button>`;
  }
  html += `<button type="button" class="pagination-btn pagination-next" ${safePage === totalPages ? 'disabled' : ''} data-page="${safePage + 1}">Next →</button>`;
  html += `<span class="pagination-info">Page ${safePage} of ${totalPages} (${items.length} ${escapeHTML(unitLabel)})</span>`;
  paginationNav.innerHTML = html;

  paginationNav.onclick = (e) => {
    const btn = e.target instanceof Element ? e.target.closest('.pagination-btn') : null;
    if (!btn || btn.disabled) return;
    const next = parseInt(btn.dataset.page, 10);
    if (!Number.isNaN(next) && next >= 1 && next <= totalPages && next !== safePage && onPageChange) {
      onPageChange(next);
    }
  };
}

function renderArticlesSection() {
  renderPaginatedCardGrid({
    gridId: 'articles-grid',
    paginationId: 'articles-pagination',
    items: allArticles,
    currentPage: currentArticlesPage,
    perPage: ARTICLES_PER_PAGE,
    buttonLabel: 'Read Article →',
    emptyText: 'No articles published yet.',
    unitLabel: 'articles',
    onPageChange: (next) => {
      currentArticlesPage = next;
      renderArticlesSection();
      scrollToId('articles');
    }
  });
  initScrollAnimations();
}

function renderCommunityStoriesSection() {
  renderPaginatedCardGrid({
    gridId: 'community-stories-grid',
    paginationId: 'community-stories-pagination',
    items: communityStories,
    currentPage: currentCommunityPage,
    perPage: COMMUNITY_PER_PAGE,
    buttonLabel: 'Read Story →',
    emptyText: 'No alumni stories shared in Student Diaries yet. Sign in with your Alumni ID to share yours!',
    unitLabel: 'stories',
    onPageChange: (next) => {
      currentCommunityPage = next;
      renderCommunityStoriesSection();
      scrollToId('student-diaries');
    }
  });
  initScrollAnimations();
}

function hydrateYearbookCta(yearbookItems = []) {
  const btn = document.getElementById('read-yearbook-btn');
  if (!btn) return;
  const customUrl = String(yearbookItems?.[0]?.externalUrl || yearbookItems?.[0]?.mediaUrl || '').trim();
  if (/^(https?:\/\/|\/|assets\/)/i.test(customUrl)) {
    btn.href = customUrl;
  } else {
    btn.href = 'assets/docs/giet-annual-yearbook.pdf';
  }
}

/* =========================================================
   LATEST STORIES FEED + SEARCH + FILTER + PAGINATION
   ========================================================= */

function normalizeCategory(category) {
  const value = String(category || '').toLowerCase();
  if (value.includes('achievement')) return 'Achievement';
  if (value.includes('career')) return 'Career';
  if (value.includes('campus')) return 'Campus';
  if (value.includes('startup')) return 'Startups';
  if (value.includes('award')) return 'Awards';
  if (value.includes('research')) return 'Research';
  if (value.includes('event')) return 'Events';
  if (value.includes('story') || value.includes('essay')) return 'Story';
  return category || 'News';
}

function categoryMatches(story, category) {
  if (category === 'all') return true;
  const normalized = normalizeCategory(story.category);
  const categoryMap = {
    Achievement: ['Achievement', 'Awards', 'Startups', 'Research'],
    Career: ['Career', 'Achievement'],
    Campus: ['Campus', 'Announcements', 'Events'],
    Events: ['Events', 'Campus'],
    Startups: ['Startups', 'Achievement'],
    Awards: ['Awards', 'Achievement'],
    Research: ['Research', 'Achievement'],
    Announcements: ['Announcements', 'Campus'],
    Story: ['Story', 'Achievement', 'Career']
  };
  return categoryMap[category] ? categoryMap[category].includes(normalized) : normalized === category;
}

function matchesSearch(story) {
  if (!searchTerm) return true;
  return [story.title, story.excerpt, story.description, story.body, story.category, story.authorName]
    .filter(Boolean).join(' ').toLowerCase().includes(searchTerm.toLowerCase());
}

function renderStories() {
  const grid = document.getElementById('news-grid');
  const paginationNav = document.getElementById('news-pagination');
  if (!grid) return;

  const filtered = allStories.filter(s => categoryMatches(s, activeCategory) && matchesSearch(s));

  if (!filtered.length) {
    grid.innerHTML = `
      <div class="news-empty">
        <h3>No Stories Found</h3>
        <p>No dispatches match "${escapeHTML(searchTerm || activeCategory)}". Try another topic or clear search.</p>
      </div>
    `;
    if (paginationNav) { paginationNav.innerHTML = ''; paginationNav.style.display = 'none'; }
    return;
  }

  const totalPages = Math.ceil(filtered.length / STORIES_PER_PAGE) || 1;
  if (currentStoriesPage > totalPages) currentStoriesPage = totalPages;
  if (currentStoriesPage < 1) currentStoriesPage = 1;

  const startIndex = (currentStoriesPage - 1) * STORIES_PER_PAGE;
  const paginatedStories = filtered.slice(startIndex, startIndex + STORIES_PER_PAGE);

  grid.innerHTML = paginatedStories.map(story => {
    const imgSrc = safeImageURL(story.imageURL, 'images/news/giet-tejas-startup-odisha.webp');
    return `
      <article class="news-card" data-story-id="${escapeHTML(story.id)}" tabindex="0" role="button">
        <div class="news-card-image">
          <img src="${escapeHTML(imgSrc)}" alt="${escapeHTML(story.title)}" loading="lazy" />
        </div>
        <div class="news-card-content">
          <small>${escapeHTML((story.category || 'NEWS').toUpperCase())} · ${readingTime(story.body || story.excerpt || '')} MIN READ</small>
          <h3>${escapeHTML(story.title)}</h3>
          <p>${escapeHTML(story.excerpt || story.body || '')}</p>
        </div>
      </article>
    `;
  }).join('');

  renderNewsPagination(filtered.length, totalPages);

  grid.querySelectorAll('.news-card-image img').forEach(img => {
    img.addEventListener('error', () => {
      const fb = 'images/news/giet-tejas-startup-odisha.webp';
      if (!img.src.endsWith(fb)) img.src = fb;
    }, { once: true });
  });

  grid.querySelectorAll('.news-card').forEach(card => {
    const activate = () => {
      const story = findStoryById(card.dataset.storyId);
      if (story) openReader(story, card);
    };
    card.addEventListener('click', activate);
    card.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); activate(); }
    });
  });

  initScrollAnimations();
}

function renderNewsPagination(totalCount, totalPages) {
  const paginationNav = document.getElementById('news-pagination');
  if (!paginationNav) return;
  if (totalPages <= 1) { paginationNav.innerHTML = ''; paginationNav.style.display = 'none'; return; }

  paginationNav.style.display = 'flex';
  let html = `<button class="pagination-btn pagination-prev" ${currentStoriesPage === 1 ? 'disabled' : ''} data-page="${currentStoriesPage - 1}">← Prev</button>`;
  for (let i = 1; i <= totalPages; i++) {
    html += `<button class="pagination-btn pagination-num ${i === currentStoriesPage ? 'active' : ''}" data-page="${i}">${i}</button>`;
  }
  html += `<button class="pagination-btn pagination-next" ${currentStoriesPage === totalPages ? 'disabled' : ''} data-page="${currentStoriesPage + 1}">Next →</button>`;
  html += `<span class="pagination-info">Page ${currentStoriesPage} of ${totalPages} (${totalCount} stories)</span>`;
  paginationNav.innerHTML = html;

  paginationNav.querySelectorAll('.pagination-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const page = parseInt(btn.dataset.page, 10);
      if (!isNaN(page) && page >= 1 && page <= totalPages && page !== currentStoriesPage) {
        currentStoriesPage = page;
        renderStories();
        scrollToId('latest-giet');
      }
    });
  });
}

/* =========================================================
   READER, VIDEO, GAZETTE & SUBMISSION MODALS
   ========================================================= */

function openReader(story, triggerEl = null) {
  const modal = document.getElementById('reader-modal');
  const body = document.getElementById('reader-modal-body');
  if (!modal || !body) return;

  const image = safeImageURL(story.imageURL, 'images/news/giet-tejas-startup-odisha.webp');
  const authorName = story.authorName || story.organizerOrRole || 'GIET Alumni Editorial';
  const authorRole = story.authorRole || story.subtitle || 'GIET University Campus Dispatch';
  const authorUid = story.authorUid || '';
  const category = story.category || 'ALUMNI DISPATCH';
  const excerpt = story.excerpt || story.description || '';
  const fullBody = story.body || excerpt;
  const minutes = readingTime(fullBody);
  const dateLabel = story.createdAt && !Number.isNaN(new Date(story.createdAt).getTime())
    ? new Date(story.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
    : 'GIET GAZETTE';

  const profileLink = authorUid && !String(authorUid).startsWith('staff')
    ? `<a href="profile.html?id=${encodeURIComponent(authorUid)}">View Author Profile →</a>`
    : '<a href="directory.html">Browse Alumni →</a>';

  body.innerHTML = `
    <article class="reader-content">
      <div class="reader-meta">
        ${escapeHTML(dateLabel.toUpperCase())} · ${escapeHTML(category.toUpperCase())} · ${minutes} MIN READ
      </div>
      <h1>${escapeHTML(story.title || 'Alumni Feature')}</h1>
      <div class="reader-actions">
        <button class="reader-share-btn" id="reader-copy-link-btn" type="button">🔗 Copy Article Link</button>
      </div>
      ${image ? `<img class="reader-image" src="${escapeHTML(image)}" alt="${escapeHTML(story.title || '')}">` : ''}
      <div class="reader-body">
        ${excerpt && excerpt !== fullBody ? `<p><strong>${escapeHTML(excerpt)}</strong></p>` : ''}
        <p>${escapeHTML(fullBody)}</p>
      </div>
      <div class="reader-author">
        <div class="reader-author-header">
          <img class="reader-author-avatar" src="giet-logo.webp" alt="${escapeHTML(authorName)}">
          <div>
            <strong>${escapeHTML(authorName)}</strong>
            <p>${escapeHTML(authorRole)}</p>
          </div>
        </div>
        ${profileLink}
      </div>
    </article>
  `;

  document.getElementById('reader-copy-link-btn')?.addEventListener('click', async () => {
    const url = `${window.location.origin}${window.location.pathname}#${encodeURIComponent(story.id || '')}`;
    try {
      await navigator.clipboard?.writeText(url);
      showToast('Article link copied to clipboard!', 'success');
    } catch {
      showToast('Copy URL from your address bar.', 'info');
    }
  });

  openAccessibleModal(modal, document.getElementById('close-reader-modal'), triggerEl);
}

function initStaticBindings() {
  document.getElementById('hero-explore-btn')?.addEventListener('click', () => scrollToId('featured-stories'));

  document.querySelectorAll('.filter-btn').forEach(button => {
    button.addEventListener('click', () => {
      document.querySelectorAll('.filter-btn').forEach(item => item.classList.remove('active'));
      button.classList.add('active');
      activeCategory = button.dataset.category || 'all';
      currentStoriesPage = 1;
      renderStories();
      scrollToId('latest-giet');
    });
  });

  const searchInput = document.getElementById('news-search-input');
  let debounce;
  searchInput?.addEventListener('input', e => {
    clearTimeout(debounce);
    debounce = setTimeout(() => {
      searchTerm = e.target.value.trim();
      currentStoriesPage = 1;
      renderStories();
    }, 180);
  });

  document.querySelectorAll('.trending-list li').forEach(item => {
    item.addEventListener('click', () => {
      const topic = item.dataset.searchTopic || item.querySelector('p')?.textContent?.slice(0, 20);
      if (searchInput && topic) {
        searchInput.value = topic;
        searchTerm = topic;
        currentStoriesPage = 1;
        renderStories();
        scrollToId('latest-giet');
        showToast(`Filtered stories matching "${topic}"`, 'info');
      }
    });
  });

  // Modals close bindings
  const readerModal = document.getElementById('reader-modal');
  const submitModal = document.getElementById('submit-story-modal');
  const projectModal = document.getElementById('submit-project-modal');

  document.getElementById('close-reader-modal')?.addEventListener('click', () => closeAccessibleModal(readerModal));
  const shareBtn = document.getElementById('share-story-btn');
  const shareDiaryBtn = document.getElementById('share-diary-btn');
  const syncShareRole = (user) => {
    const hide = Boolean(user?.isAdmin || user?.isSystemAccount);
    [shareBtn, shareDiaryBtn].forEach(btn => {
      if (btn) btn.style.display = hide ? 'none' : '';
    });
  };
  syncShareRole(getCurrentUser());
  onAuthStateChange(syncShareRole);

  const openAlumniStoryModal = (e) => {
    const user = getCurrentUser();
    if (!user?.uid) {
      showToast('Please sign in with your Alumni ID to share a story in Student Diaries.', 'info');
      window.location.href = 'login.html?next=' + encodeURIComponent('news.html#submit');
      return;
    }
    if (user.isAdmin || user.isSystemAccount) {
      showToast('Only alumni accounts can add stories to Student Diaries.', 'warning');
      return;
    }
    openAccessibleModal(submitModal, document.getElementById('story-title'), e.currentTarget);
  };
  shareBtn?.addEventListener('click', openAlumniStoryModal);
  shareDiaryBtn?.addEventListener('click', openAlumniStoryModal);
  document.getElementById('close-submit-modal')?.addEventListener('click', () => closeAccessibleModal(submitModal));

  // Public Student Projects modal (open to ANY visitor, moderated by Admin/Super Admin)
  document.getElementById('submit-project-open-btn')?.addEventListener('click', e => {
    openAccessibleModal(projectModal, document.getElementById('project-title'), e.currentTarget);
  });
  document.getElementById('close-project-modal')?.addEventListener('click', () => closeAccessibleModal(projectModal));

  [readerModal, submitModal, projectModal].forEach(m => {
    m?.addEventListener('click', e => {
      if (e.target === m) closeAccessibleModal(m);
    });
  });

  // Live image preview + submit handler for public student projects
  const projImgInput = document.getElementById('project-image');
  const projImgPreview = document.getElementById('project-image-preview');
  projImgInput?.addEventListener('input', () => {
    const safeUrl = safeImageURL(projImgInput.value.trim(), '');
    if (!safeUrl || !projImgPreview) {
      if (projImgPreview) projImgPreview.innerHTML = '';
      return;
    }
    projImgPreview.innerHTML = `<img src="${escapeHTML(safeUrl)}" alt="Project preview" />`;
  });

  const projectForm = document.getElementById('project-submission-form');
  projectForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const title = document.getElementById('project-title')?.value.trim();
    const category = document.getElementById('project-category')?.value || 'Innovation';
    const department = document.getElementById('project-department')?.value || 'general';
    const authorName = document.getElementById('project-author-name')?.value.trim();
    const authorAffiliation = document.getElementById('project-author-affiliation')?.value.trim();
    const imageURL = document.getElementById('project-image')?.value.trim();
      const summary = document.getElementById('project-summary')?.value.trim();
      const submitBtn = document.getElementById('submit-project-btn');

      if (!title || !authorName || !summary) {
        showToast('Please enter the project title, your name, and summary.', 'warning');
        return;
      }

      try {
        if (submitBtn) submitBtn.disabled = true;
        await submitPublicProject({
          title,
          category,
          badgeText: category,
          department,
          organizerOrRole: [authorName, authorAffiliation].filter(Boolean).join(' • '),
          description: summary.slice(0, 500),
          body: summary,
          imageURL: imageURL || 'images/news/smart-bin-hackathon.webp'
        });
      projectForm.reset();
      if (projImgPreview) projImgPreview.innerHTML = '';
      closeAccessibleModal(projectModal);
      showToast('Submitted! An Admin will review your project before it appears on the page.', 'success');
    } catch (err) {
      showToast(err.message || 'Unable to submit project right now.', 'danger');
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });

  // Word counter + Image preview + Submission form
  const storyBody = document.getElementById('story-body');
  const wc = document.getElementById('story-word-count');
  const rt = document.getElementById('story-reading-time');
  storyBody?.addEventListener('input', () => {
    const words = storyBody.value.trim().split(/\s+/).filter(Boolean).length;
    if (wc) wc.textContent = `${words} words`;
    if (rt) rt.textContent = `${Math.max(1, Math.ceil(words / 220))} min read`;
  });

  const imgInput = document.getElementById('story-image');
  const imgPreview = document.getElementById('story-image-preview');
  imgInput?.addEventListener('input', () => {
    const safeUrl = safeImageURL(imgInput.value.trim(), '');
    if (!safeUrl || !imgPreview) {
      if (imgPreview) imgPreview.innerHTML = '';
      return;
    }
    imgPreview.innerHTML = `<img src="${escapeHTML(safeUrl)}" alt="Story preview" />`;
  });

  const subForm = document.getElementById('story-submission-form');
  subForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const user = getCurrentUser();
    const title = document.getElementById('story-title')?.value.trim();
    const category = document.getElementById('story-category')?.value;
    const excerpt = document.getElementById('story-excerpt')?.value.trim();
    const image = document.getElementById('story-image')?.value.trim();
    const body = document.getElementById('story-body')?.value.trim();
    const btn = document.getElementById('submit-story-btn');

    if (!title || !category || !body) {
      showToast('Please enter title, category, and story text.', 'warning');
      return;
    }

    try {
      if (btn) btn.disabled = true;
      const saved = await createSubmission({
        title,
        category,
        excerpt: excerpt || title,
        imageURL: image || 'images/news/giet-tejas-startup-odisha.webp',
        body
      });
      if (saved) {
        communityStories.unshift(saved);
        registerStoryMap([saved]);
        currentCommunityPage = 1;
        renderCommunityStoriesSection();
      }
      subForm.reset();
      if (imgPreview) imgPreview.innerHTML = '';
      closeAccessibleModal(submitModal);
      showToast('Story published to Student Diaries!', 'success');
    } catch (err) {
      showToast(err.message || 'Unable to submit story.', 'danger');
    } finally {
      if (btn) btn.disabled = false;
    }
  });
}

document.addEventListener('DOMContentLoaded', async () => {
  initStaticBindings();

  try {
    const res = await getPageContent('news');
    const bySection = res.bySection || {};
    const featured = bySection.news_featured || [];
    const latestNews = bySection.news_latest || [];
    allStories = latestNews;
    allArticles = bySection.news_essay || [];
    communityStories = (res.submissions || []).filter(s => s && s.status === 'approved');
    const approvedProjects = (res.projectSubmissions || [])
      .filter(p => p && p.status === 'approved')
      .map(p => ({
        id: p.id,
        title: p.title,
        category: p.category || 'Innovation',
        badgeText: p.badgeText || p.category || 'Student Project',
        description: p.description || p.body || '',
        excerpt: p.description || p.body || '',
        body: p.body || p.description || '',
        imageURL: p.imageURL || 'images/news/smart-bin-hackathon.webp',
        authorName: p.organizerOrRole || 'GIET Campus Innovator',
        authorRole: p.department ? `${p.department} Department` : 'Student Projects & Highlights',
        createdAt: p.createdAt
      }));
    const projects = [...approvedProjects, ...(bySection.news_project || [])];
    const spotlights = bySection.news_spotlight || [];
    const placements = bySection.placement || [];
    const yearbooks = bySection.news_yearbook || [];

    allReadableMap.clear();
    registerStoryMap([...allStories, ...allArticles, ...communityStories, ...featured, ...projects, ...spotlights]);

    renderFeaturedStories(featured);
    renderPlacementSpotlightAndGrid(placements);
    renderStories();
    renderArticlesSection();
    renderCommunityStoriesSection();
    renderNewsSpotlight(spotlights);
    renderStoryCardGrid('breakthroughs-grid', projects, 'Read Summary →');
    hydrateYearbookCta(yearbooks);
  } catch (err) {
    console.error('Error hydrating news page from Turso:', err);
  }

  initScrollAnimations();

  if (window.location.hash === '#submit') {
    setTimeout(() => {
      const user = getCurrentUser();
      if (user?.uid && !user.isAdmin && !user.isSystemAccount) {
        document.getElementById('share-story-btn')?.click();
      }
    }, 300);
  }
});
