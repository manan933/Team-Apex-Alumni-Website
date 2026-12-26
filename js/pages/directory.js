import { getAlumniPage } from '../storage-service.js';
import { EXTRA_FIELD_LABELS } from '../../lib/profile-fields.mjs';
import {
  escapeHTML,
  safeImageURL,
  safeExternalURL,
  getFallbackAvatarDataURI,
  formatRoleCompanyHtml,
  formatAcademicCredential,
  openAccessibleModal,
  closeAccessibleModal
} from '../nav.js';

let pageAlumni = [];
let totalMatched = 0;
let totalPagesGlobal = 1;
let totalNetworkAlumni = 0;
let facetsLoaded = false;
let activeRequestSeq = 0;
let activeAbortController = null;
let currentViewMode = 'grid';
let searchDebounceTimer = null;
let currentPage = 1;
const itemsPerPage = 12;
const FACET_CACHE_KEY = 'giet_dir_facets_v1';
const FACET_CACHE_TTL_MS = 3 * 60 * 1000;

let filterState = {
  search: '',
  batch: '',
  company: '',
  industry: '',
  degree: ''
};

document.addEventListener('DOMContentLoaded', async () => {
  try {
    checkURLParams();
    bindFilterEvents();
    bindViewModeSwitcher();
    bindPaginationEvents();
    initDetailModal();
    await applyFilters(false);
  } catch (err) {
    console.error('Error loading alumni directory:', err);
    const countSpan = document.getElementById('results-count');
    if (countSpan) countSpan.textContent = 'Failed to load alumni records.';
    const grid = document.getElementById('directory-grid');
    if (grid) {
      grid.innerHTML = `
        <div class="directory-empty-state">
          <h3 class="directory-empty-title">Unable to Load Alumni Records</h3>
          <p class="directory-empty-desc">We encountered an issue loading the directory. Please try again.</p>
          <button type="button" class="btn btn-outline btn-sm" id="retry-directory-btn">Retry Loading</button>
        </div>
      `;
      document.getElementById('retry-directory-btn')?.addEventListener('click', () => window.location.reload());
    }
  }
});

function loadCachedFacets() {
  try {
    const raw = sessionStorage.getItem(FACET_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.facets || Date.now() > Number(parsed.expiresAt || 0)) return null;
    return parsed.facets;
  } catch {
    return null;
  }
}

function saveCachedFacets(facets) {
  try {
    if (!facets) return;
    sessionStorage.setItem(FACET_CACHE_KEY, JSON.stringify({ facets, expiresAt: Date.now() + FACET_CACHE_TTL_MS }));
  } catch {}
}

function setDirectoryLoading(isLoading, message = 'Filtering alumni records...') {
  const mainEl = document.getElementById('directory-main');
  const banner = document.getElementById('directory-loading-banner');
  const textEl = document.getElementById('directory-loading-text');
  const countSpan = document.getElementById('results-count');

  if (mainEl) {
    mainEl.classList.toggle('is-loading', isLoading);
    mainEl.setAttribute('aria-busy', isLoading ? 'true' : 'false');
  }
  if (banner) {
    banner.hidden = !isLoading;
  }
  if (isLoading && textEl) {
    textEl.textContent = message;
  }
  if (isLoading && countSpan) {
    countSpan.textContent = message;
  }

  const grid = document.getElementById('directory-grid');
  if (isLoading && grid && !pageAlumni.length && currentViewMode === 'grid') {
    grid.innerHTML = Array.from({ length: 6 }, () => `
      <div class="alumni-skeleton-card" aria-hidden="true">
        <div class="alumni-skeleton-avatar"></div>
        <div class="alumni-skeleton-lines">
          <div class="alumni-skeleton-line short"></div>
          <div class="alumni-skeleton-line wide"></div>
          <div class="alumni-skeleton-line mid"></div>
        </div>
      </div>
    `).join('');
  }
}

function checkURLParams() {
  const urlParams = new URLSearchParams(window.location.search);
  const rawSearch = urlParams.get('search') || urlParams.get('q') || '';
  if (rawSearch.trim()) {
    filterState.search = rawSearch.trim();
    const searchInput = document.getElementById('search-name');
    if (searchInput) searchInput.value = rawSearch.trim();
    toggleClearSearchBtn(true);
  }
  ['company', 'industry', 'batch', 'degree'].forEach(key => {
    if (urlParams.has(key)) filterState[key] = urlParams.get(key) || '';
  });
}

function populateFilterDropdowns(facets = {}) {
  if (facetsLoaded) return;
  facetsLoaded = true;

  const batches = facets.batches || [];
  const companies = facets.companies || [];
  const industries = facets.industries || [];
  const degrees = facets.degrees || [];

  const populate = (id, items, labelFn, selectedVal) => {
    const sel = document.getElementById(id);
    if (!sel) return;
    while (sel.options.length > 1) sel.remove(1);

    const list = [...items];
    if (selectedVal && !list.map(String).includes(String(selectedVal))) {
      list.unshift(selectedVal);
    }

    list.forEach(val => {
      const opt = document.createElement('option');
      opt.value = String(val);
      opt.textContent = labelFn ? labelFn(val) : String(val);
      sel.appendChild(opt);
    });
    if (selectedVal) sel.value = selectedVal;
  };

  populate('filter-batch', batches, b => `Class of ${b}`, filterState.batch);
  populate('filter-company', companies, null, filterState.company);
  populate('filter-industry', industries, null, filterState.industry);
  populate('filter-degree', degrees, null, filterState.degree);
}

function bindFilterEvents() {
  const searchInput = document.getElementById('search-name');
  const clearSearchBtn = document.getElementById('clear-search-btn');

  searchInput?.addEventListener('input', (e) => {
    const val = e.target.value.trim();
    toggleClearSearchBtn(Boolean(val));
    clearTimeout(searchDebounceTimer);
    searchDebounceTimer = setTimeout(() => {
      filterState.search = val.toLowerCase();
      currentPage = 1;
      applyFilters();
    }, 220);
  });

  clearSearchBtn?.addEventListener('click', () => {
    if (searchInput) {
      searchInput.value = '';
      searchInput.focus();
    }
    filterState.search = '';
    toggleClearSearchBtn(false);
    currentPage = 1;
    applyFilters();
  });

  [
    { id: 'filter-batch', key: 'batch' },
    { id: 'filter-company', key: 'company' },
    { id: 'filter-industry', key: 'industry' },
    { id: 'filter-degree', key: 'degree' }
  ].forEach(({ id, key }) => {
    document.getElementById(id)?.addEventListener('change', (e) => {
      filterState[key] = e.target.value;
      currentPage = 1;
      applyFilters();
    });
  });

  document.getElementById('clear-filters-btn')?.addEventListener('click', resetAllFilters);

  const mobileFiltersBtn = document.getElementById('mobile-filters-toggle-btn');
  const filterGroup = document.getElementById('sidebar-filter-group');
  if (mobileFiltersBtn && filterGroup) {
    mobileFiltersBtn.addEventListener('click', () => {
      const nextOpen = !filterGroup.classList.contains('is-open');
      filterGroup.classList.toggle('is-open', nextOpen);
      mobileFiltersBtn.setAttribute('aria-expanded', String(nextOpen));
    });
  }
}

function toggleClearSearchBtn(visible) {
  const btn = document.getElementById('clear-search-btn');
  if (btn) btn.style.display = visible ? 'flex' : 'none';
}

function resetAllFilters() {
  const searchInput = document.getElementById('search-name');
  if (searchInput) searchInput.value = '';
  toggleClearSearchBtn(false);
  ['filter-batch', 'filter-company', 'filter-industry', 'filter-degree'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  filterState = { search: '', batch: '', company: '', industry: '', degree: '' };
  currentPage = 1;
  applyFilters();
}

function bindViewModeSwitcher() {
  const gridBtn = document.getElementById('view-mode-grid');
  const tableBtn = document.getElementById('view-mode-table');
  const gridContainer = document.getElementById('directory-grid');
  const tableContainer = document.getElementById('directory-table-container');

  if (!gridBtn || !tableBtn) return;

  gridBtn.addEventListener('click', () => {
    currentViewMode = 'grid';
    gridBtn.classList.add('active');
    tableBtn.classList.remove('active');
    gridBtn.setAttribute('aria-pressed', 'true');
    tableBtn.setAttribute('aria-pressed', 'false');
    if (gridContainer) gridContainer.style.display = 'grid';
    if (tableContainer) tableContainer.style.display = 'none';
    renderCurrentView();
  });

  tableBtn.addEventListener('click', () => {
    currentViewMode = 'table';
    tableBtn.classList.add('active');
    gridBtn.classList.remove('active');
    tableBtn.setAttribute('aria-pressed', 'true');
    gridBtn.setAttribute('aria-pressed', 'false');
    if (gridContainer) gridContainer.style.display = 'none';
    if (tableContainer) tableContainer.style.display = 'block';
    renderCurrentView();
  });
}

function renderCurrentView() {

  if (currentViewMode === 'grid') {
    renderAlumniGrid(pageAlumni);
  } else {
    renderAlumniTable(pageAlumni);
  }

  const hasFilters = Object.values(filterState).some(val => val !== '');
  if (!hasFilters) totalNetworkAlumni = totalMatched;

  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + pageAlumni.length;
  renderResultsCounter(startIndex, endIndex);
  renderActiveFilterTags();
  renderPagination(totalPagesGlobal);
}

async function applyFilters(forceFacets = false) {
  const reqSeq = ++activeRequestSeq;
  if (activeAbortController) {
    try { activeAbortController.abort(); } catch {}
  }
  activeAbortController = new AbortController();

  if (!facetsLoaded) {
    const cachedFacets = loadCachedFacets();
    if (cachedFacets) {
      populateFilterDropdowns(cachedFacets);
    }
  }

  const hasFilters = Object.values(filterState).some(v => v !== '');
  setDirectoryLoading(true, hasFilters ? 'Filtering alumni records...' : 'Loading alumni directory...');

  try {
    const res = await getAlumniPage({
      q: filterState.search,
      batch: filterState.batch,
      company: filterState.company,
      industry: filterState.industry,
      degree: filterState.degree,
      page: currentPage,
      limit: itemsPerPage,
      includeFacets: (!facetsLoaded || forceFacets) ? '1' : ''
    }, { signal: activeAbortController.signal });

    if (reqSeq !== activeRequestSeq) return;

    pageAlumni = res.alumni || [];
    totalMatched = Number(res.total || 0);
    totalPagesGlobal = Number(res.totalPages || 1);
    if (currentPage > totalPagesGlobal) {
      currentPage = totalPagesGlobal;
    }

    if (res.facets) {
      saveCachedFacets(res.facets);
      populateFilterDropdowns(res.facets);
      if (!totalNetworkAlumni && !hasFilters) {
        totalNetworkAlumni = totalMatched;
      }
    }

    setDirectoryLoading(false);
    renderCurrentView();
  } catch (err) {
    if (err?.name === 'AbortError') return;
    if (reqSeq !== activeRequestSeq) return;
    setDirectoryLoading(false);
    const countSpan = document.getElementById('results-count');
    if (countSpan) countSpan.textContent = 'Could not filter records right now.';
    throw err;
  }
}

function renderResultsCounter(startIndex = 0, endIndex = 0) {
  const countSpan = document.getElementById('results-count');
  if (countSpan) {
    if (totalMatched === 0) {
      countSpan.textContent = totalNetworkAlumni === 0 && !Object.values(filterState).some(v => v !== '')
        ? 'No verified alumni imported yet'
        : 'No alumni match your criteria';
    } else {
      const from = startIndex + 1;
      const to = Math.min(endIndex, totalMatched);
      countSpan.textContent = `Showing ${from.toLocaleString()}–${to.toLocaleString()} of ${totalMatched.toLocaleString()} alumni`;
    }
  }

  const activeDropdownCount = ['batch', 'company', 'industry', 'degree'].filter(k => Boolean(filterState[k])).length;
  const mobileCountEl = document.getElementById('mobile-filters-count');
  if (mobileCountEl) {
    mobileCountEl.textContent = String(activeDropdownCount);
    mobileCountEl.hidden = activeDropdownCount === 0;
  }

  const hasActiveFilters = Object.values(filterState).some(val => val !== '');
  const clearBtn = document.getElementById('clear-filters-btn');
  if (clearBtn) clearBtn.style.display = hasActiveFilters ? 'inline-flex' : 'none';
}

function renderActiveFilterTags() {
  const container = document.getElementById('active-filter-tags');
  if (!container) return;
  container.innerHTML = '';

  const tags = [];
  if (filterState.search) tags.push({ key: 'search', label: 'Query', value: `"${filterState.search}"` });
  if (filterState.batch) tags.push({ key: 'batch', label: 'Batch', value: `Class of '${String(filterState.batch).slice(-2)}` });
  if (filterState.company) tags.push({ key: 'company', label: 'Company', value: filterState.company });
  if (filterState.industry) tags.push({ key: 'industry', label: 'Domain', value: filterState.industry.split('&')[0].trim() });
  if (filterState.degree) tags.push({ key: 'degree', label: 'Programme', value: filterState.degree });

  tags.forEach(tag => {
    const chip = document.createElement('span');
    chip.className = 'active-filter-tag';
    chip.innerHTML = `
      <span class="tag-label">${escapeHTML(tag.label)}:</span>
      <span>${escapeHTML(tag.value)}</span>
      <button type="button" class="tag-remove-btn" aria-label="Remove filter ${escapeHTML(tag.label)}">&times;</button>
    `;
    chip.querySelector('.tag-remove-btn').addEventListener('click', () => {
      if (tag.key === 'search') {
        filterState.search = '';
        const searchInput = document.getElementById('search-name');
        if (searchInput) searchInput.value = '';
        toggleClearSearchBtn(false);
      } else {
        filterState[tag.key] = '';
        const sel = document.getElementById(`filter-${tag.key}`);
        if (sel) sel.value = '';
      }
      currentPage = 1;
      applyFilters();
    });
    container.appendChild(chip);
  });
}

function renderAlumniGrid(alumniList = null) {
  const grid = document.getElementById('directory-grid');
  if (!grid) return;
  grid.innerHTML = '';

  const listToRender = alumniList !== null ? alumniList : pageAlumni;

  if (!listToRender.length) {
    grid.innerHTML = (totalNetworkAlumni === 0 && !Object.values(filterState).some(v => v !== ''))
      ? `
        <div class="directory-empty-state">
          <h3 class="directory-empty-title">Alumni Directory Ready for Real Data</h3>
          <p class="directory-empty-desc">
            Import your college spreadsheet via the Admin Studio (Bulk Import) or the CLI importer script to populate verified GIET University graduates here.
          </p>
          <a href="admin.html" class="btn btn-primary btn-sm">Open Admin Studio &rarr;</a>
        </div>
      `
      : `
        <div class="directory-empty-state">
          <div class="empty-state-crest">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="11" cy="11" r="8"></circle>
              <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
            </svg>
          </div>
          <h3 class="directory-empty-title">No Alumni Records Match Your Criteria</h3>
          <p class="directory-empty-desc">Try clearing a filter or searching another name, branch, or batch.</p>
          <button type="button" class="btn btn-outline btn-sm" id="empty-reset-btn">Reset All Filters &rarr;</button>
        </div>
      `;
    document.getElementById('empty-reset-btn')?.addEventListener('click', resetAllFilters);
    return;
  }

  listToRender.forEach(alumnus => {
    const card = document.createElement('article');
    card.className = 'alumni-card id-badge-card';
    card.setAttribute('data-uid', alumnus.uid || '');

    const extra = (alumnus.extra && typeof alumnus.extra === 'object') ? alumnus.extra : {};
    const roleText = (alumnus.jobTitle && alumnus.company)
      ? `${alumnus.jobTitle} \u00B7 ${alumnus.company}`
      : (alumnus.jobTitle || alumnus.company || alumnus.headline || extra.careerStatus || '');

    const acad = formatAcademicCredential(alumnus);
    const degreeCompact = acad.badge || alumnus.industry || 'GIET ALUMNI';
    const shortYear = alumnus.gradYear
      ? `'${String(alumnus.gradYear).slice(-2)}`
      : (alumnus.batchLabel ? alumnus.batchLabel : '');

    const locationText = [alumnus.city, alumnus.country].filter(Boolean)[0] || '';
    const fallbackSrc = getFallbackAvatarDataURI(alumnus.name || 'GIET');
    const photoSrc = safeImageURL(alumnus.photoURL, fallbackSrc);
    const linkedinUrl = safeExternalURL(alumnus.linkedin, '');
    const topSkills = Array.isArray(alumnus.skills) ? alumnus.skills.slice(0, 2) : [];

    card.innerHTML = `
      <div class="id-lanyard-clip" aria-hidden="true">
        <div class="id-lanyard-strap"></div>
        <div class="id-lanyard-ring"></div>
      </div>

      <div class="id-badge-inner">
        <div class="id-badge-main" tabindex="0" role="button" aria-label="Open dossier for ${escapeHTML(alumnus.name || 'Alumni Member')}">
          <div class="alumni-card-photo-wrapper">
            <img src="${escapeHTML(photoSrc)}" alt="${escapeHTML(alumnus.name || 'Alumnus')}" class="alumni-card-photo" loading="lazy" decoding="async" />
          </div>
          <div class="alumni-card-body">
            <div class="id-badge-credential">
              <span class="id-badge-degree">${escapeHTML(degreeCompact)}</span>
              ${shortYear ? `<span class="id-badge-year">&middot; ${escapeHTML(shortYear)}</span>` : ''}
            </div>
            <h3 class="alumni-name">${escapeHTML(alumnus.name)}</h3>
            ${roleText ? `<div class="alumni-role">${escapeHTML(roleText)}</div>` : ''}
            ${topSkills.length ? `
              <div class="id-badge-skills">
                ${topSkills.map(s => `<span class="id-skill-tag">${escapeHTML(s)}</span>`).join('')}
              </div>
            ` : ''}
          </div>
        </div>

        <div class="id-badge-footer">
          ${linkedinUrl
            ? `<a href="${escapeHTML(linkedinUrl)}" target="_blank" rel="noopener noreferrer" class="id-linkedin-link">LinkedIn</a>`
            : (locationText
              ? `<span class="id-location-fallback">${escapeHTML(locationText)}</span>`
              : '<span></span>')}
          <a href="profile.html?id=${encodeURIComponent(alumnus.uid || '')}" class="id-view-profile-btn">View Profile</a>
        </div>
      </div>
    `;

    const img = card.querySelector('.alumni-card-photo');
    if (img) {
      img.addEventListener('error', () => {
        if (img.src !== fallbackSrc) img.src = fallbackSrc;
      }, { once: true });
    }

    card.querySelectorAll('a').forEach(anchor => {
      anchor.addEventListener('click', (e) => e.stopPropagation());
    });

    const triggerEl = card.querySelector('.id-badge-main');
    card.addEventListener('click', () => openAlumniModal(alumnus.uid, triggerEl || card));
    triggerEl?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openAlumniModal(alumnus.uid, triggerEl);
      }
    });
    grid.appendChild(card);
  });
}

function renderAlumniTable(alumniList = null) {
  const tbody = document.getElementById('directory-table-body');
  if (!tbody) return;
  tbody.innerHTML = '';

  const listToRender = alumniList !== null ? alumniList : pageAlumni;

  if (!listToRender.length) {
    tbody.innerHTML = `
      <tr>
        <td colspan="7" style="text-align: center; padding: var(--space-12) var(--space-4);">
          <div style="font-weight: var(--font-bold); color: var(--color-primary); margin-bottom: var(--space-2);">No alumni records found</div>
          ${Object.values(filterState).some(v => v !== '') ? '<button type="button" class="btn btn-outline btn-sm" id="table-empty-reset-btn">Reset Filters</button>' : ''}
        </td>
      </tr>
    `;
    tbody.querySelector('#table-empty-reset-btn')?.addEventListener('click', resetAllFilters);
    return;
  }

  listToRender.forEach(a => {
    const tr = document.createElement('tr');
    tr.style.cursor = 'pointer';
    tr.setAttribute('tabindex', '0');
    tr.setAttribute('role', 'button');
    tr.setAttribute('aria-label', `Preview dossier for ${a.name || 'Alumni Member'}`);

    const fallbackSrc = getFallbackAvatarDataURI(a.name || 'GIET');
    const photoSrc = safeImageURL(a.photoURL, fallbackSrc);
    const degreeLabel = formatAcademicCredential(a).badge || '—';
    const locLabel = [a.city, a.country].filter(Boolean).join(', ') || '—';

    tr.innerHTML = `
      <td>
        <div class="dense-graduate-cell">
          <div class="dense-avatar-wrap">
            <img src="${escapeHTML(photoSrc)}" alt="${escapeHTML(a.name || 'Alumnus')}" class="dense-avatar" loading="lazy" />
          </div>
          <div>
            <div class="dense-name">${escapeHTML(a.name)}</div>
          </div>
        </div>
      </td>
      <td data-label="Role & Org">
        <div>
          <div style="font-weight: 600; color: var(--color-primary);">${escapeHTML(a.jobTitle || a.extra?.careerStatus || '—')}</div>
          ${(a.company || a.extra?.workMode) ? `<div style="font-size: var(--text-xs); color: var(--color-text-secondary);">${escapeHTML([a.company, a.extra?.workMode].filter(Boolean).join(' · '))}</div>` : ''}
        </div>
      </td>
      <td data-label="Programme & Course">${escapeHTML(degreeLabel)}</td>
      <td data-label="Batch">${a.gradYear ? `Class of '${escapeHTML(String(a.gradYear).slice(-2))}` : (a.batchLabel || '—')}</td>
      <td data-label="Location">${escapeHTML(locLabel)}</td>
      <td data-label="Domain">${escapeHTML(a.industry ? a.industry.split('&')[0].trim() : '—')}</td>
      <td data-label="Action">
        <a href="profile.html?id=${encodeURIComponent(a.uid || '')}" class="btn btn-outline btn-sm dossier-row-link">
          Dossier &rarr;
        </a>
      </td>
    `;

    const img = tr.querySelector('.dense-avatar');
    img?.addEventListener('error', () => { if (img.src !== fallbackSrc) img.src = fallbackSrc; }, { once: true });

    const rowLink = tr.querySelector('.dossier-row-link');
    rowLink?.addEventListener('click', (e) => e.stopPropagation());

    tr.addEventListener('click', () => openAlumniModal(a.uid, tr));
    tr.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        if (document.activeElement === rowLink) return;
        e.preventDefault();
        openAlumniModal(a.uid, tr);
      }
    });
    tbody.appendChild(tr);
  });
}

function renderPagination(totalPages) {
  const paginationNav = document.getElementById('directory-pagination');
  const numbersContainer = document.getElementById('pagination-numbers');
  const prevBtn = document.getElementById('pagination-prev');
  const nextBtn = document.getElementById('pagination-next');

  if (!paginationNav || !numbersContainer || !prevBtn || !nextBtn) return;

  if (totalPages <= 1) {
    paginationNav.style.display = 'none';
    return;
  }

  paginationNav.style.display = 'flex';
  numbersContainer.innerHTML = '';
  prevBtn.disabled = (currentPage === 1);
  nextBtn.disabled = (currentPage === totalPages);

  for (let i = 1; i <= totalPages; i++) {
    if (totalPages > 7 && i !== 1 && i !== totalPages && Math.abs(i - currentPage) > 1) {
      if ((i === 2 && currentPage > 3) || (i === totalPages - 1 && currentPage < totalPages - 2)) {
        const dots = document.createElement('span');
        dots.className = 'pagination-ellipsis';
        dots.textContent = '…';
        numbersContainer.appendChild(dots);
      }
      continue;
    }

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `pagination-number-btn ${i === currentPage ? 'active' : ''}`;
    btn.textContent = String(i);
    btn.setAttribute('aria-label', `Page ${i}`);
    if (i === currentPage) btn.setAttribute('aria-current', 'page');
    btn.addEventListener('click', () => goToPage(i));
    numbersContainer.appendChild(btn);
  }
}

function goToPage(page) {
  currentPage = page;
  applyFilters();
  const mainEl = document.getElementById('directory-main');
  if (mainEl) {
    const headerOffset = (document.querySelector('.site-header')?.offsetHeight || 72) + 16;
    const topPos = mainEl.getBoundingClientRect().top + window.pageYOffset - headerOffset;
    window.scrollTo({ top: Math.max(0, topPos), behavior: 'smooth' });
  }
}

function bindPaginationEvents() {
  document.getElementById('pagination-prev')?.addEventListener('click', () => {
    if (currentPage > 1) goToPage(currentPage - 1);
  });
  document.getElementById('pagination-next')?.addEventListener('click', () => {
    if (currentPage < totalPagesGlobal) goToPage(currentPage + 1);
  });
}

window.openAlumniModal = function(uid, triggerEl = null) {
  const a = pageAlumni.find(item => item.uid === uid);
  if (!a) return;

  const body = document.getElementById('alumni-modal-content-body');
  if (!body) return;

  const fallbackSrc = getFallbackAvatarDataURI(a.name || 'GIET');
  const photoSrc = safeImageURL(a.photoURL, fallbackSrc);

  const roleText = formatRoleCompanyHtml(a.jobTitle, a.company, true);

  const availBadges = [];
  if (a.openToMentor) availBadges.push('<span class="dossier-avail-badge">Open to Mentor</span>');
  if (a.openToHire) availBadges.push('<span class="dossier-avail-badge">Hiring / Referrals</span>');
  if (a.openToSpeak) availBadges.push('<span class="dossier-avail-badge">Guest Speaker</span>');

  const extra = (a.extra && typeof a.extra === 'object') ? a.extra : {};
  const credCells = [];
  const acad = formatAcademicCredential(a);
  if (extra.careerStatus) credCells.push(['Current Status', extra.careerStatus]);
  if (acad.programme) credCells.push(['Programme', acad.programme]);
  if (acad.course) credCells.push(['Course / Branch', acad.course]);
  if (a.gradYear || a.batchLabel) credCells.push(['Academic Batch', a.gradYear ? `Class of ${a.gradYear}` : a.batchLabel]);
  if (extra.admissionYear) credCells.push(['Admission Year', extra.admissionYear]);
  if (extra.campusSchool) credCells.push(['School / Institute', extra.campusSchool]);
  if (extra.sectionGroup) credCells.push(['Section / Group', extra.sectionGroup]);
  if (extra.hostel) credCells.push(['Hostel / Residence', extra.hostel]);
  if (a.campusClubs) credCells.push(['Campus Clubs & Societies', a.campusClubs]);
  if (extra.finalYearProject) credCells.push(['Final Year Project / Thesis', extra.finalYearProject]);
  const loc = [a.city, a.country].filter(Boolean).join(', ');
  if (loc) credCells.push(['Location', loc]);
  if (extra.hometown) credCells.push(['Hometown', extra.hometown]);
  if (a.industry) credCells.push(['Industry Domain', a.industry]);
  if (a.experienceYears) credCells.push(['Experience', a.experienceYears]);
  if (extra.workMode) credCells.push(['Work Arrangement', extra.workMode]);
  if (extra.languages) credCells.push(['Languages Known', extra.languages]);
  if (a.showPhone && a.phone) credCells.push(['Phone / WhatsApp', a.phone]);
  const optEmail = a.personalEmail || a.email;
  if (a.showEmail && optEmail) credCells.push(['Contact Email', optEmail]);

  const handledExtraKeys = new Set([
    'careerStatus', 'admissionYear', 'campusSchool', 'sectionGroup', 'hostel',
    'finalYearProject', 'campusMemory', 'hometown', 'workMode', 'languages', 'mentorshipTopics'
  ]);
  Object.entries(extra).forEach(([k, v]) => {
    if (!handledExtraKeys.has(k) && v && !/password|hash|secret/i.test(k)) {
      credCells.push([EXTRA_FIELD_LABELS[k] || k, String(v)]);
    }
  });

  const safeLinkedIn = safeExternalURL(a.linkedin, '');
  const safeGithub = safeExternalURL(a.github, '');
  const safeWebsite = safeExternalURL(a.website, '');
  const safeTwitter = safeExternalURL(a.twitter, '');
  const safeInstagram = safeExternalURL(a.instagram, '');

  body.innerHTML = `
    <div class="dossier-hero-banner">
      <div class="dossier-hero-pattern" aria-hidden="true"></div>
      <div class="dossier-hero-portrait-frame">
        <img src="${escapeHTML(photoSrc)}" alt="${escapeHTML(a.name || 'Alumnus')}" class="dossier-hero-photo" />
      </div>
    </div>

    <div class="dossier-body dossier-body-with-avatar">
      ${availBadges.length ? `<div class="dossier-availability-row">${availBadges.join('')}</div>` : ''}
      <h2 id="dossier-modal-title" class="dossier-name">${escapeHTML(a.name)}</h2>
      ${a.headline ? `<div class="dossier-role-title" style="color:var(--color-primary);font-weight:600;margin-bottom:4px;">${escapeHTML(a.headline)}</div>` : ''}
      ${roleText ? `<div class="dossier-role-title">${roleText}</div>` : ''}

      ${a.bio ? `<div class="dossier-bio-quote">&ldquo;${escapeHTML(a.bio)}&rdquo;</div>` : ''}

      ${credCells.length ? `
        <div class="dossier-credentials-grid">
          ${credCells.map(([label, val]) => `
            <div class="dossier-cred-cell">
              <span class="dossier-cred-label">${escapeHTML(label)}</span>
              <span class="dossier-cred-val">${escapeHTML(val)}</span>
            </div>
          `).join('')}
        </div>
      ` : ''}

      ${extra.campusMemory ? `
        <div class="dossier-section-block">
          <div class="dossier-section-title">Favorite Campus Memory</div>
          <div class="dossier-history-list">
            <div class="dossier-history-row">${escapeHTML(extra.campusMemory)}</div>
          </div>
        </div>
      ` : ''}

      ${extra.mentorshipTopics ? `
        <div class="dossier-section-block">
          <div class="dossier-section-title">How I Can Help Students</div>
          <div class="dossier-history-list">
            <div class="dossier-history-row">${escapeHTML(extra.mentorshipTopics)}</div>
          </div>
        </div>
      ` : ''}

      ${Array.isArray(a.skills) && a.skills.length ? `
        <div class="dossier-section-block">
          <div class="dossier-section-title">Skills &amp; Expertise</div>
          <div class="dossier-chips">
            ${a.skills.map(s => `<span class="dossier-chip">${escapeHTML(s)}</span>`).join('')}
          </div>
        </div>
      ` : ''}

      ${Array.isArray(a.achievements) && a.achievements.length ? `
        <div class="dossier-section-block">
          <div class="dossier-section-title">Achievements &amp; Highlights</div>
          <div class="dossier-history-list">
            ${a.achievements.map(item => `<div class="dossier-history-row">${escapeHTML(item)}</div>`).join('')}
          </div>
        </div>
      ` : ''}

      ${(Array.isArray(a.careerHistory) && a.careerHistory.length) || (Array.isArray(a.higherStudies) && a.higherStudies.length) ? `
        <div class="dossier-section-block">
          <div class="dossier-section-title">Career &amp; Education Journey</div>
          <div class="dossier-history-list">
            ${(a.careerHistory || []).map(c => `
              <div class="dossier-history-row">
                <strong>${escapeHTML([c.role, c.company].filter(Boolean).join(' — '))}</strong>
                ${c.period ? ` <span>(${escapeHTML(c.period)})</span>` : ''}
              </div>
            `).join('')}
            ${(a.higherStudies || []).map(s => `
              <div class="dossier-history-row">
                <strong>${escapeHTML([s.degree, s.institution].filter(Boolean).join(', '))}</strong>
                ${s.year ? ` <span>(${escapeHTML(s.year)})</span>` : ''}
              </div>
            `).join('')}
          </div>
        </div>
      ` : ''}

      <div class="dossier-actions-strip">
        <a href="profile.html?id=${encodeURIComponent(a.uid || '')}" class="btn btn-primary btn-sm">
          Open Full Profile &rarr;
        </a>
        ${safeLinkedIn ? `<a href="${escapeHTML(safeLinkedIn)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-sm dossier-linkedin-btn">LinkedIn</a>` : ''}
        ${safeGithub ? `<a href="${escapeHTML(safeGithub)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-sm">GitHub</a>` : ''}
        ${safeWebsite ? `<a href="${escapeHTML(safeWebsite)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-sm">Website</a>` : ''}
        ${safeTwitter ? `<a href="${escapeHTML(safeTwitter)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-sm">X</a>` : ''}
        ${safeInstagram ? `<a href="${escapeHTML(safeInstagram)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-sm">Instagram</a>` : ''}
      </div>
    </div>
  `;

  const heroImg = body.querySelector('.dossier-hero-photo');
  heroImg?.addEventListener('error', () => {
    if (heroImg.src !== fallbackSrc) heroImg.src = fallbackSrc;
  }, { once: true });

  const modal = document.getElementById('alumni-detail-modal');
  const closeBtn = document.getElementById('modal-close-top-btn');
  if (modal) openAccessibleModal(modal, closeBtn, triggerEl);
};

function initDetailModal() {
  const modal = document.getElementById('alumni-detail-modal');
  const closeBtn = document.getElementById('close-alumni-modal');
  const topCloseBtn = document.getElementById('modal-close-top-btn');
  const closeModal = () => { if (modal) closeAccessibleModal(modal); };

  closeBtn?.addEventListener('click', closeModal);
  topCloseBtn?.addEventListener('click', closeModal);
  modal?.addEventListener('click', (e) => {
    if (e.target === modal) closeModal();
  });
}
