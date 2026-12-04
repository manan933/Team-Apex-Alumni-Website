/**
 * ==========================================================================
 * PAGE LOGIC: VIDEOS (videos.html)
 * Alumni Video Gallery — category filter, pagination, theater modal
 * ==========================================================================
 */

// TODO(shared): once Firestore is wired for the whole project, replace
// this static array with a Firestore query on the 'videos' collection.
// Do not change this yourself without checking with the project owner.

const videos = [
  {
    id: 'v-001',
    youtubeId: 'Ks-_Mh1QhMc',
    title: 'Words of Experience — Presence & Leadership',
    category: 'Interviews',
    imageOverride: 'videos images/interview 1.webp',
    description: 'Distinguished alumna Dr. Priya Mehta explores how confident executive presence and body language reshape career trajectories in today\'s hybrid work landscape.',
    addedAt: '2026-08-15'
  },
  {
    id: 'v-002',
    youtubeId: 'iG9CE55wbtY',
    title: 'Annual Celebration — The Creativity Forum',
    category: 'Events',
    imageOverride: 'videos images/event1.webp',
    description: 'A panel of GIET alumni leaders revisit landmark perspectives on transformative education and lifelong learning in the age of AI.',
    addedAt: '2026-07-22'
  },
  {
    id: 'v-003',
    youtubeId: 'aircAruvnKk',
    title: 'From GIET to Industry — Understanding Neural Networks',
    category: 'Interviews',
    imageOverride: 'videos images/interview 2.webp',
    description: 'GIET alumnus and AI researcher Rohan Verma breaks down foundational AI concepts for a broad alumni audience.',
    addedAt: '2026-06-30'
  },
  {
    id: 'v-004',
    youtubeId: '8jPQjjsBbIc',
    title: 'Avyakta — Distinguished Speaker Series',
    category: 'Events',
    imageOverride: 'videos images/event2.webp',
    description: 'A celebrated leadership communication masterclass hosted during GIET University\'s Distinguished Speakers Series.',
    addedAt: '2026-05-18'
  },
  {
    id: 'v-005',
    youtubeId: 'UF8uR6Z6KLc',
    title: 'Batch Reunion — Connecting the Dots',
    category: 'Reunions',
    imageOverride: 'videos images/reunioun1.webp',
    description: 'Highlights from an inspiring commencement reflection shared during GIET University\'s Alumni Reunion Weekend.',
    addedAt: '2026-04-10'
  },
  {
    id: 'v-006',
    youtubeId: 'vpW2sGlCtaE',
    title: 'GIET Reunita — Highlights of a Landmark Evening',
    category: 'Reunions',
    imageOverride: 'videos images/reunioun2.webp',
    description: 'Relive memorable moments from our annual alumni gala, including Outstanding Alumni Awards and cultural performances.',
    addedAt: '2026-03-05'
  },
  {
    id: 'v-007',
    youtubeId: 'ItJLjh2TT6A',
    title: 'A Day at GIET — Exploring New Innovation Labs',
    category: 'Campus Life',
    imageOverride: 'videos images/campus1.webp',
    description: 'Take a guided video tour of GIET University\'s Innovation Complex, collaborative maker studios, and scenic Gunupur campus.',
    addedAt: '2026-02-20'
  },
  {
    id: 'v-008',
    youtubeId: 'tX-XiPhS3Dg',
    title: 'Learnathon 4.0 — AI and ML Hackathon',
    category: 'Events',
    imageOverride: 'videos images/event3.webp',
    description: 'Learnathon 4.0 was an intensive four-day artificial intelligence and machine learning hackathon and technical workshop at GIET.',
    addedAt: '2026-01-14'
  },
  {
    id: 'v-009',
    youtubeId: 'GHpgeeI9b2A',
    title: 'Learnathon 5.0',
    category: 'Events',
    imageOverride: 'eventImages/LEARNATHON 5.0.webp',
    description: 'Highlights from GIET University\'s 5th annual Learnathon, showcasing student-built prototypes and alumni mentorship.',
    addedAt: '2026-09-28'
  }
];

// ─── State ────────────────────────────────────────────────────────────────────

let activeCategory = 'All';
let currentPage = 1;
const VIDEOS_PER_PAGE = 6;
let lastFocused = null;

// Build a lookup map for O(1) access by id
const videoMap = new Map(videos.map(v => [v.id, v]));

// ─── Boot ─────────────────────────────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', () => {
  buildPills();
  renderGrid();
  initModal();
  initScrollReveal();
});

// ─── Category Filter Pills ────────────────────────────────────────────────────

function buildPills() {
  const container = document.getElementById('video-category-pills');
  if (!container) return;

  const categories = ['All', ...new Set(videos.map(v => v.category))];

  container.innerHTML = categories.map(cat => `
    <button
      class="category-pill${cat === activeCategory ? ' active' : ''}"
      data-cat="${escapeAttr(cat)}"
      aria-pressed="${cat === activeCategory}"
      type="button"
    >${escapeHTML(cat)}</button>
  `).join('');

  container.addEventListener('click', e => {
    const pill = e.target.closest('.category-pill');
    if (!pill) return;

    const cat = pill.dataset.cat;

    if (cat === activeCategory) return;

    activeCategory = cat;
    currentPage = 1;

    container.querySelectorAll('.category-pill').forEach(p => {
      p.classList.remove('active');
      p.setAttribute('aria-pressed', 'false');
    });

    pill.classList.add('active');
    pill.setAttribute('aria-pressed', 'true');

    renderGrid();
  });
}

// ─── Video Grid Renderer ──────────────────────────────────────────────────────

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
        <h3 class="vg-empty-title">No Videos in This Category</h3>
        <p class="vg-empty-text">
          There are no recordings in the
          <strong>${escapeHTML(activeCategory)}</strong>
          category yet. Check back soon or browse another category above.
        </p>
      </div>
    `;

    renderPagination(0);
    return;
  }

  const totalPages = Math.ceil(list.length / VIDEOS_PER_PAGE);

  if (currentPage > totalPages) {
    currentPage = totalPages;
  }

  const startIndex = (currentPage - 1) * VIDEOS_PER_PAGE;

  const pageItems = list.slice(
    startIndex,
    startIndex + VIDEOS_PER_PAGE
  );

  grid.innerHTML = pageItems
    .map((v, idx) => buildCardHTML(v, idx))
    .join('');

  const fallbackSvg = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='640' height='360'%3E%3Crect width='640' height='360' fill='%230B192C'/%3E%3Ctext x='50%25' y='50%25' dominant-baseline='middle' text-anchor='middle' fill='%23D4AF37' font-size='48'%3E%E2%96%B6%3C/text%3E%3C/svg%3E";
  grid.querySelectorAll('.video-thumb-img').forEach(img => {
    img.addEventListener('error', () => {
      if (img.src !== fallbackSvg) img.src = fallbackSvg;
    }, { once: true });
  });

  renderPagination(totalPages);
  initScrollReveal();
}

// ─── Pagination ──────────────────────────────────────────────────────────────

function renderPagination(totalPages) {
  const pagination = document.getElementById('videos-pagination');

  if (!pagination) return;

  if (totalPages <= 1) {
    pagination.style.display = 'none';
    pagination.innerHTML = '';
    return;
  }
  pagination.style.display = 'flex';

  let html = '';

  // Previous button
  html += `
    <button
      class="pagination-btn"
      type="button"
      data-page="${currentPage - 1}"
      aria-label="Go to previous page"
      ${currentPage === 1 ? 'disabled' : ''}
    >
      Previous
    </button>
  `;

  // Page number buttons
  for (let page = 1; page <= totalPages; page++) {
    html += `
      <button
        class="pagination-btn${page === currentPage ? ' active' : ''}"
        type="button"
        data-page="${page}"
        aria-label="Go to page ${page}"
        aria-current="${page === currentPage ? 'page' : 'false'}"
      >
        ${page}
      </button>
    `;
  }

  // Next button
  html += `
    <button
      class="pagination-btn"
      type="button"
      data-page="${currentPage + 1}"
      aria-label="Go to next page"
      ${currentPage === totalPages ? 'disabled' : ''}
    >
      Next
    </button>
  `;

  pagination.innerHTML = html;

  pagination.onclick = e => {
    const button = e.target.closest('.pagination-btn');

    if (!button || button.disabled) return;

    const page = Number(button.dataset.page);

    if (!page || page === currentPage) return;

    currentPage = page;

    renderGrid();

    scrollToVideoGrid();
  };
}

function scrollToVideoGrid() {
  const grid = document.getElementById('videos-grid');

  if (!grid) return;

  const top = grid.getBoundingClientRect().top + window.scrollY - 120;

  window.scrollTo({
    top,
    behavior: 'smooth'
  });
}

// ─── Video Card ───────────────────────────────────────────────────────────────

function buildCardHTML(v, idx = 0) {
  const thumbUrl = v.imageOverride ||
    `https://img.youtube.com/vi/${encodeURIComponent(v.youtubeId)}/hqdefault.jpg`;

  const dateLabel = formatDate(v.addedAt);
  const isAboveFold = idx < 3;

  return `
    <article
      class="video-card${isAboveFold ? '' : ' reveal'}"
      data-vid-id="${escapeAttr(v.id)}"
      tabindex="0"
      role="button"
      aria-label="Play video: ${escapeAttr(v.title)}"
    >
      <div class="video-thumb-wrap">
        <img
          src="${escapeAttr(thumbUrl)}"
          alt="Thumbnail for ${escapeAttr(v.title)}"
          class="video-thumb-img"
          loading="${isAboveFold ? 'eager' : 'lazy'}"
          ${idx === 0 ? 'fetchpriority="high"' : ''}
          decoding="async"
        />

        <div class="video-play-btn" aria-hidden="true">
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="currentColor"
            aria-hidden="true"
          >
            <polygon points="5 3 19 12 5 21 5 3"/>
          </svg>
        </div>

        <div class="video-hover-overlay" aria-hidden="true">
          <span class="vho-cat">${escapeHTML(v.category)}</span>
          <p class="vho-title">${escapeHTML(v.title)}</p>
        </div>
      </div>

      <div class="video-card-body">
        <span class="video-card-cat">${escapeHTML(v.category)}</span>

        <h3 class="video-card-title">
          ${escapeHTML(v.title)}
        </h3>

        <p class="video-card-desc">
          ${escapeHTML(v.description)}
        </p>

        <time
          class="video-card-date"
          datetime="${escapeAttr(v.addedAt)}"
        >
          ${escapeHTML(dateLabel)}
        </time>
      </div>
    </article>
  `;
}

// ─── Theater Modal ────────────────────────────────────────────────────────────

function initModal() {
  const modal = document.getElementById('theater-modal');
  const closeBtn = document.getElementById('close-theater-modal');
  const grid = document.getElementById('videos-grid');

  if (!modal) return;

  // Click on video card
  grid?.addEventListener('click', handleCardActivate);

  // Keyboard on video card
  grid?.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      handleCardActivate(e);
    }
  });

  // Close button
  closeBtn?.addEventListener('click', closeModal);

  // Backdrop click closes
  modal.addEventListener('click', e => {
    if (e.target === modal) {
      closeModal();
    }
  });

  // Escape closes
  document.addEventListener('keydown', e => {
    if (
      e.key === 'Escape' &&
      modal.classList.contains('open')
    ) {
      closeModal();
    }
  });

  // Trap focus strictly within modal
  modal.addEventListener('keydown', handleFocusTrap);
}

function handleCardActivate(e) {
  const card = e.target.closest('.video-card');

  if (!card) return;

  const vid = videoMap.get(card.dataset.vidId);

  if (vid) {
    openModal(vid, card);
  }
}

function openModal(vid, triggerEl) {
  const modal = document.getElementById('theater-modal');
  const iframe = document.getElementById('theater-iframe');
  const titleEl = document.getElementById('theater-video-title');
  const descEl = document.getElementById('theater-video-desc');
  const catEl = document.getElementById('theater-video-cat');

  if (!modal || !iframe) return;

  // Remember who triggered this for return-focus
  lastFocused = triggerEl || document.activeElement;

  // Set iframe src
  iframe.src =
    `https://www.youtube-nocookie.com/embed/${encodeURIComponent(vid.youtubeId)}?autoplay=1&rel=0&modestbranding=1`;

  // Update metadata
  if (titleEl) {
    titleEl.textContent = vid.title;
  }

  if (descEl) {
    descEl.textContent = vid.description;
  }

  if (catEl) {
    catEl.textContent = vid.category;
  }

  // Open
  modal.classList.add('open');
  modal.setAttribute('aria-hidden', 'false');
  document.body.style.overflow = 'hidden';

  // Move focus into modal close button
  requestAnimationFrame(() => {
    const closeBtn = document.getElementById('close-theater-modal');
    if (closeBtn) closeBtn.focus();
    else modal.focus();
  });
}

function closeModal() {
  const modal = document.getElementById('theater-modal');
  const iframe = document.getElementById('theater-iframe');

  if (!modal) return;

  // Stop playback immediately
  if (iframe) {
    iframe.src = '';
  }

  modal.classList.remove('open');
  modal.setAttribute('aria-hidden', 'true');
  document.body.style.overflow = '';

  // Return focus to triggering element
  const prevFocused = lastFocused;
  lastFocused = null;
  if (
    prevFocused &&
    typeof prevFocused.focus === 'function'
  ) {
    requestAnimationFrame(() => {
      if (document.contains(prevFocused)) {
        prevFocused.focus();
      }
    });
  }
}

// ─── Focus Trap ───────────────────────────────────────────────────────────────

function handleFocusTrap(e) {
  if (e.key !== 'Tab') return;

  const modal = e.currentTarget;

  const focusable = [
    ...modal.querySelectorAll(
      'a[href], button:not([disabled]), iframe, [tabindex]:not([tabindex="-1"])'
    )
  ].filter(
    el => !el.closest('[aria-hidden="true"]')
  );

  if (!focusable.length) {
    e.preventDefault();
    return;
  }

  const first = focusable[0];
  const last = focusable[focusable.length - 1];

  if (e.shiftKey) {
    if (
      document.activeElement === first ||
      document.activeElement === modal
    ) {
      e.preventDefault();
      last.focus();
    }
  } else {
    if (document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }
}

// ─── Scroll Reveal ────────────────────────────────────────────────────────────

function initScrollReveal() {
  const els = document.querySelectorAll('.reveal');

  if (!els.length) return;

  const thresholdY = (window.innerHeight || 900) * 1.15;
  const deferred = [];

  els.forEach(el => {
    if (el.getBoundingClientRect().top <= thresholdY) {
      el.classList.add('is-visible');
    } else {
      deferred.push(el);
    }
  });

  if (!deferred.length) return;

  const io = new IntersectionObserver(
    entries => {
      entries.forEach(en => {
        if (en.isIntersecting) {
          en.target.classList.add('is-visible');
          io.unobserve(en.target);
        }
      });
    },
    {
      threshold: 0.05,
      rootMargin: '40px 0px -10px 0px'
    }
  );

  deferred.forEach(el => io.observe(el));
}

// ─── Utilities ────────────────────────────────────────────────────────────────

function escapeHTML(str) {
  if (!str) return '';

  const d = document.createElement('div');
  d.textContent = str;

  return d.innerHTML;
}

function escapeAttr(str) {
  if (!str) return '';

  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function formatDate(iso) {
  if (!iso) return '';

  try {
    return new Date(iso).toLocaleDateString(
      'en-US',
      {
        year: 'numeric',
        month: 'long',
        day: 'numeric'
      }
    );
  } catch {
    return iso;
  }
}