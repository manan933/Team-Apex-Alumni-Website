/**
 * ==========================================================================
 * NAVIGATION, ACCESSIBLE MODAL, SECURITY & GLOBAL UI UTILITIES
 * Single source of truth for sticky nav, mobile drawer, auth UI, toasts,
 * accessible dialogs, HTML escaping, and offline image fallbacks.
 * ==========================================================================
 */

import { onAuthStateChange, logout } from './auth.js';
import { subscribeNewsletter } from './storage-service.js';
import { normalizeAcademicProgram } from '../lib/academic.mjs';
import { getDepartmentInfo } from '../lib/departments.mjs';

let globalNavBooted = false;
let authObserverRegistered = false;
let documentDropdownBound = false;
let lastFocusedBeforeModal = new WeakMap();
let modalTrapHandlers = new WeakMap();

/**
 * HTML sanitizer helper
 */
export function escapeHTML(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/**
 * Generates a clean neutral portrait silhouette SVG data URI for alumni without photos
 */
export function getFallbackAvatarDataURI(_name = '') {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160" width="160" height="160" role="img" aria-label="Portrait placeholder"><defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#F1F5F9"/><stop offset="100%" stop-color="#E2E8F0"/></linearGradient></defs><rect width="160" height="160" fill="url(#bg)"/><circle cx="80" cy="60" r="27" fill="#94A3B8"/><path d="M32 146c0-26.5 21.5-44 48-44s48 17.5 48 44" fill="#94A3B8"/></svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

/**
 * Formats Job Title + Company cleanly without duplicating prepositions like "at ... at ..."
 */
export function formatRoleCompanyHtml(jobTitle = '', company = '', strongCompany = false) {
  const role = escapeHTML(String(jobTitle || '').trim());
  const comp = String(company || '').trim();
  if (role && comp) {
    const compHtml = strongCompany ? `<strong>${escapeHTML(comp)}</strong>` : escapeHTML(comp);
    if (/\bat\b/i.test(comp) || String(jobTitle || '').trim().toLowerCase() === comp.toLowerCase()) {
      return `${role} &middot; ${compHtml}`;
    }
    return `${role} at ${compHtml}`;
  }
  if (role) return role;
  return comp ? (strongCompany ? `<strong>${escapeHTML(comp)}</strong>` : escapeHTML(comp)) : '';
}

/**
 * Formats an alumnus's Programme and Course uniformly (e.g. "BTECH CSE", "BTECH EE", "MTECH SE").
 */
export function formatAcademicCredential(alumnus = {}) {
  if (!alumnus || typeof alumnus !== 'object') {
    return { programme: '', course: '', badge: '' };
  }
  const normalized = normalizeAcademicProgram(
    alumnus.degree || '',
    alumnus.branch || '',
    alumnus.rollNo || alumnus.roll_no || ''
  );
  if (normalized.badge) return normalized;
  const fallback = String(alumnus.academicBadge || '').trim().toUpperCase();
  return {
    programme: normalized.programme || '',
    course: normalized.course || '',
    badge: fallback
  };
}

/**
 * Validates image URLs safely (blocks javascript:/vbscript: schemes and empty strings)
 */
export function safeImageURL(url, fallback = '') {
  const raw = typeof url === 'string' ? url.trim() : '';
  if (!raw || raw === 'undefined' || raw === 'null') {
    return fallback;
  }
  const lower = raw.toLowerCase();
  if (lower.startsWith('javascript:') || lower.startsWith('vbscript:') || lower.startsWith('data:text/html')) {
    return fallback;
  }
  return raw;
}

const INVALID_EXTERNAL_TOKENS = /^(n\/?a|na|none|nil|null|undefined|not available|not applicable|-+|_+|\.+)$/i;

/**
 * Validates and normalizes external anchor URLs safely
 */
export function safeExternalURL(url, fallback = '#') {
  const raw = typeof url === 'string' ? url.trim() : '';
  if (!raw || INVALID_EXTERNAL_TOKENS.test(raw) || /\s/.test(raw)) return fallback;
  const lower = raw.toLowerCase();
  if (lower.startsWith('javascript:') || lower.startsWith('vbscript:') || lower.startsWith('data:')) {
    return fallback;
  }
  if (lower.startsWith('https://') || lower.startsWith('http://') || lower.startsWith('mailto:') || raw.startsWith('/')) {
    return raw;
  }
  if (/^[a-z0-9.-]+\.[a-z]{2,}(?:\/[^\s]*)?$/i.test(raw)) {
    return `https://${raw}`;
  }
  return fallback;
}

/**
 * Validates internal relative links (.html, #hash, /) and external URLs safely
 */
export function safeLinkURL(url, fallback = '#') {
  const raw = typeof url === 'string' ? url.trim() : '';
  if (!raw || INVALID_EXTERNAL_TOKENS.test(raw)) return fallback;
  const lower = raw.toLowerCase();
  if (lower.startsWith('javascript:') || lower.startsWith('vbscript:') || lower.startsWith('data:')) {
    return fallback;
  }
  if (/^#[\w-]+$/.test(raw)) return raw;
  if (/^[a-zA-Z0-9_-]+\.html(?:[?#][^\s]*)?$/i.test(raw) && !raw.includes('..')) {
    return raw;
  }
  return safeExternalURL(raw, fallback);
}

/**
 * Extracts a validated 6+ character YouTube video ID from a URL or ID string
 */
export function extractYouTubeId(input) {
  if (!input) return '';
  const trimmed = String(input).trim();
  if (!/^https?:\/\//i.test(trimmed)) {
    return /^[a-zA-Z0-9_-]{6,}$/.test(trimmed) ? trimmed : '';
  }
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.replace(/^www\.|^m\./gi, '');
    if (host === 'youtu.be') {
      const id = parsed.pathname.split('/').filter(Boolean)[0] || '';
      return /^[a-zA-Z0-9_-]{6,}$/.test(id) ? id : '';
    }
    if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      if (parsed.pathname === '/watch') {
        const id = parsed.searchParams.get('v') || '';
        return /^[a-zA-Z0-9_-]{6,}$/.test(id) ? id : '';
      }
      const match = parsed.pathname.match(/^\/(?:live|shorts|embed)\/([^/?#]+)/);
      if (match && /^[a-zA-Z0-9_-]{6,}$/.test(match[1])) return match[1];
    }
  } catch {}
  return '';
}

/**
 * Accessible Modal Helpers (focus trap, Escape, focus return, aria-hidden)
 */
function getFocusableElements(container) {
  if (!container) return [];
  return Array.from(
    container.querySelectorAll(
      'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    )
  ).filter(el => el.offsetParent !== null || el === document.activeElement);
}

export function openAccessibleModal(modal, focusOrOpts = {}, triggerArg = null) {
  if (!modal) return;
  const isOptionsObj =
    focusOrOpts !== null &&
    typeof focusOrOpts === 'object' &&
    !('nodeType' in focusOrOpts);
  const initialFocusEl = isOptionsObj
    ? (focusOrOpts.initialFocusEl || null)
    : (focusOrOpts || null);
  const onClose = isOptionsObj ? (focusOrOpts.onClose || null) : null;
  const explicitTrigger = isOptionsObj ? (focusOrOpts.triggerEl || null) : triggerArg;

  lastFocusedBeforeModal.set(modal, explicitTrigger || document.activeElement);

  if (!modal.hasAttribute('tabindex')) {
    modal.setAttribute('tabindex', '-1');
  }
  modal.removeAttribute('hidden');
  modal.classList.add('open');
  modal.setAttribute('aria-hidden', 'false');
  document.body.style.overflow = 'hidden';

  if (modalTrapHandlers.has(modal)) {
    const prev = modalTrapHandlers.get(modal);
    document.removeEventListener('keydown', prev.onKeydown);
    modal.removeEventListener('click', prev.onBackdrop);
  }

  const closeHandler = () => {
    closeAccessibleModal(modal);
    if (typeof onClose === 'function') onClose();
  };

  const onKeydown = (e) => {
    if (!modal.classList.contains('open')) return;
    const openModals = document.querySelectorAll('.modal-overlay.open');
    if (openModals.length && openModals[openModals.length - 1] !== modal) return;

    if (e.key === 'Escape') {
      e.preventDefault();
      closeHandler();
      return;
    }
    if (e.key === 'Tab') {
      const focusable = getFocusableElements(modal);
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && (document.activeElement === first || !modal.contains(document.activeElement))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  };

  const onBackdrop = (e) => {
    if (e.target === modal) closeHandler();
  };

  document.addEventListener('keydown', onKeydown);
  modal.addEventListener('click', onBackdrop);
  modalTrapHandlers.set(modal, { onKeydown, onBackdrop });

  requestAnimationFrame(() => {
    const focusTarget = initialFocusEl || getFocusableElements(modal)[0] || modal;
    if (focusTarget && typeof focusTarget.focus === 'function') {
      focusTarget.focus();
    }
  });
}

export function closeAccessibleModal(modal) {
  if (!modal) return;
  modal.classList.remove('open');
  modal.setAttribute('aria-hidden', 'true');
  if (!document.querySelector('.modal-overlay.open, .mobile-drawer.open')) {
    document.body.style.overflow = '';
  }

  const prev = modalTrapHandlers.get(modal);
  if (prev) {
    document.removeEventListener('keydown', prev.onKeydown);
    modal.removeEventListener('click', prev.onBackdrop);
    modalTrapHandlers.delete(modal);
  }

  const trigger = lastFocusedBeforeModal.get(modal);
  if (trigger && typeof trigger.focus === 'function' && document.contains(trigger)) {
    trigger.focus();
  }
  lastFocusedBeforeModal.delete(modal);
}

/**
 * Initialize all global header/drawer/auth/newsletter/reveal interactions once
 */
export function initGlobalNavUI() {
  if (globalNavBooted) return;
  globalNavBooted = true;

  initHeaderSearchButton();
  initDepartmentChatNavLinks();
  initStickyHeader();
  initScrollProgressAndTopBtn();
  initCommandPalette();
  initMobileDrawer();
  initMobileBottomNav();
  initActiveNavLink();
  initAuthUI();
  initNewsletter();
  initScrollReveals();
  initLinkPrefetch();
}

document.addEventListener('DOMContentLoaded', () => {
  initGlobalNavUI();
});

/**
 * Sticky header shrink on scroll
 */
function initStickyHeader() {
  const header = document.querySelector('.site-header');
  if (!header || header.dataset.stickyBound === 'true') return;
  header.dataset.stickyBound = 'true';

  const handleScroll = () => {
    header.classList.toggle('scrolled', window.scrollY > 20);
  };

  window.addEventListener('scroll', handleScroll, { passive: true });
  handleScroll();
}

/**
 * Mobile slide-in drawer with close button, Escape, focus management & ARIA sync
 */
function initMobileDrawer() {
  const toggleBtn = document.querySelector('.mobile-toggle');
  const drawer = document.querySelector('.mobile-drawer');
  const backdrop = document.querySelector('.mobile-drawer-backdrop');
  const closeBtn = drawer?.querySelector('.mobile-drawer-close');

  if (!toggleBtn || !drawer || !backdrop) return;
  if (toggleBtn.dataset.navBound === 'true') return;
  toggleBtn.dataset.navBound = 'true';

  const setDrawerState = (open) => {
    const shouldOpen = typeof open === 'boolean' ? open : !drawer.classList.contains('open');
    drawer.classList.toggle('open', shouldOpen);
    backdrop.classList.toggle('open', shouldOpen);
    toggleBtn.classList.toggle('is-active', shouldOpen);
    toggleBtn.setAttribute('aria-expanded', String(shouldOpen));
    drawer.setAttribute('aria-hidden', String(!shouldOpen));
    document.body.style.overflow = shouldOpen ? 'hidden' : '';

    if (shouldOpen) {
      requestAnimationFrame(() => {
        (closeBtn || drawer.querySelector('.mobile-nav-link'))?.focus();
      });
    } else if (document.activeElement && drawer.contains(document.activeElement)) {
      toggleBtn.focus();
    }
  };

  drawer.setAttribute('aria-hidden', 'true');
  toggleBtn.setAttribute('aria-expanded', 'false');

  toggleBtn.addEventListener('click', () => setDrawerState());
  backdrop.addEventListener('click', () => setDrawerState(false));
  closeBtn?.addEventListener('click', () => setDrawerState(false));

  drawer.querySelectorAll('.mobile-nav-link').forEach(link => {
    link.addEventListener('click', () => setDrawerState(false));
  });

  // Swipe right to dismiss mobile drawer cleanly
  let touchStartX = 0;
  let touchStartY = 0;
  drawer.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) return;
    touchStartX = e.touches[0].clientX;
    touchStartY = e.touches[0].clientY;
  }, { passive: true });
  drawer.addEventListener('touchend', (e) => {
    if (!drawer.classList.contains('open') || !e.changedTouches.length) return;
    const dx = e.changedTouches[0].clientX - touchStartX;
    const dy = Math.abs(e.changedTouches[0].clientY - touchStartY);
    if (dx > 72 && dy < 60) setDrawerState(false);
  }, { passive: true });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && drawer.classList.contains('open')) {
      setDrawerState(false);
    }
  });
}

/**
 * Thumb-Zone Mobile Bottom Tab Bar (<= 768px on main portal pages)
 */
function initMobileBottomNav() {
  const seg = (window.location.pathname.split('/').pop() || 'index.html').replace(/\.html$/i, '') || 'index';
  const hiddenPages = new Set(['login', 'signup', 'offline', '404', 'chat']);
  if (hiddenPages.has(seg)) return;
  if (!document.querySelector('.mobile-toggle') || document.querySelector('.mobile-bottom-nav')) return;

  const drawerMoreActive = ['videos', 'donate', 'profile', 'admin', 'chat'].includes(seg);
  const nav = document.createElement('nav');
  nav.className = 'mobile-bottom-nav';
  nav.setAttribute('aria-label', 'Mobile Quick Navigation');
  nav.innerHTML = `
    <a href="index.html" class="mbn-item${seg === 'index' ? ' is-active' : ''}"${seg === 'index' ? ' aria-current="page"' : ''}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path><polyline points="9 22 9 12 15 12 15 22"></polyline></svg>
      <span>Home</span>
    </a>
    <a href="directory.html" class="mbn-item${seg === 'directory' ? ' is-active' : ''}"${seg === 'directory' ? ' aria-current="page"' : ''}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg>
      <span>Directory</span>
    </a>
    <a href="news.html" class="mbn-item${seg === 'news' ? ' is-active' : ''}"${seg === 'news' ? ' aria-current="page"' : ''}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-2 2Zm0 0a2 2 0 0 1-2-2v-9c0-1.1.9-2 2-2h2"></path><path d="M18 14h-8"></path><path d="M15 18h-5"></path><path d="M10 6h8v4h-8V6Z"></path></svg>
      <span>News</span>
    </a>
    <a href="events.html" class="mbn-item${seg === 'events' ? ' is-active' : ''}"${seg === 'events' ? ' aria-current="page"' : ''}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
      <span>Events</span>
    </a>
    <button type="button" class="mbn-item mbn-more-btn${drawerMoreActive ? ' is-active' : ''}" aria-label="Open full portal menu">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="1"></circle><circle cx="19" cy="12" r="1"></circle><circle cx="5" cy="12" r="1"></circle></svg>
      <span>More</span>
    </button>
  `;

  document.body.appendChild(nav);
  document.body.classList.add('has-mobile-bottom-nav');

  nav.querySelector('.mbn-more-btn')?.addEventListener('click', () => {
    document.querySelector('.mobile-toggle')?.click();
  });
}

function initDepartmentChatNavLinks() {
  const desktopNav = document.querySelector('.site-header .nav-links');
  if (desktopNav && !desktopNav.querySelector('a[href="chat.html"]')) {
    const link = document.createElement('a');
    link.href = 'chat.html';
    link.className = 'nav-link';
    link.textContent = 'Dept Chat';
    link.title = 'Department Chat';
    desktopNav.appendChild(link);
  }

  const mobileLinks = document.querySelector('#mobile-nav-drawer .mobile-nav-links');
  if (mobileLinks && !mobileLinks.querySelector('a[href="chat.html"]')) {
    const mLink = document.createElement('a');
    mLink.href = 'chat.html';
    mLink.className = 'mobile-nav-link';
    mLink.textContent = 'Department Chat';
    mobileLinks.appendChild(mLink);
  }
}

/**
 * Active Navigation Link State (supports .html and extensionless routes)
 */
function initActiveNavLink() {
  const rawSegment = window.location.pathname.split('/').pop() || 'index.html';
  const normalizedCurrent = rawSegment.replace(/\.html$/i, '') || 'index';

  document.querySelectorAll('.nav-link, .mobile-nav-link').forEach(link => {
    const href = (link.getAttribute('href') || '').split('#')[0].split('?')[0];
    const normalizedHref = href.replace(/\.html$/i, '') || 'index';
    link.classList.toggle('active', normalizedHref === normalizedCurrent);
  });
}

/**
 * Render dynamic auth state in header & mobile drawer cleanly without duplicate listeners
 */
function initAuthUI() {
  if (authObserverRegistered) return;
  authObserverRegistered = true;

  if (!documentDropdownBound) {
    documentDropdownBound = true;
    document.addEventListener('click', (e) => {
      const dropdown = document.getElementById('user-dropdown-menu');
      const menuBtn = document.getElementById('user-menu-btn');
      if (dropdown && menuBtn && !dropdown.contains(e.target) && !menuBtn.contains(e.target)) {
        dropdown.classList.remove('show');
        menuBtn.setAttribute('aria-expanded', 'false');
      }
    });
  }

  onAuthStateChange((user) => {
    const navAuthContainer = document.getElementById('nav-auth-container');
    const mobileAuthContainer = document.getElementById('mobile-auth-container');

    if (user) {
      const displayName = user.name || user.displayName || user.email?.split('@')[0] || 'Alumni Member';
      const initials = displayName
        .split(/\s+/)
        .map(n => n[0] || '')
        .slice(0, 2)
        .join('')
        .toUpperCase();
      const photo = safeImageURL(user.photoURL, '');
      const fallbackAvatar = getFallbackAvatarDataURI(displayName);
      const navAvatarSrc = photo || fallbackAvatar;

      const isAdmin = Boolean(user.isAdmin);
      const isSuperAdmin = user.role === 'super_admin';
      const adminDeptInfo = user.adminDept ? getDepartmentInfo(user.adminDept) : null;
      const roleSubtitle = isSuperAdmin
        ? 'Super Admin • Full Portal'
        : (user.role === 'dept_admin' && user.adminDept
          ? `Dept Admin • ${adminDeptInfo?.shortLabel || user.adminDept}`
          : (user.rollNo ? `Alumni ID: ${user.rollNo}` : (user.uid || user.email || '')));
      const adminNavLabel = isSuperAdmin
        ? 'Admin Console (Super)'
        : (user.adminDept ? `${user.adminDept} Admin Studio` : 'Admin Studio');

      if (navAuthContainer) {
        navAuthContainer.innerHTML = `
          <div class="user-dropdown">
            <button type="button" class="user-avatar-btn" id="user-menu-btn" aria-label="User account menu" aria-expanded="false">
              <img src="${escapeHTML(navAvatarSrc)}" data-fallback="${escapeHTML(fallbackAvatar)}" alt="${escapeHTML(displayName)}" class="user-avatar-img" />
              <span class="user-name-short">${escapeHTML(displayName)}</span>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polyline points="6 9 12 15 18 9"></polyline></svg>
            </button>

            <div class="dropdown-menu" id="user-dropdown-menu" role="menu">
              <div class="dropdown-header">
                <div class="dropdown-header-name">${escapeHTML(displayName)}</div>
                <div class="dropdown-header-email">${escapeHTML(roleSubtitle)}</div>
              </div>
              ${!user.isSystemAccount ? `
                <a href="profile.html" class="dropdown-item" role="menuitem">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
                  My Profile
                </a>
              ` : ''}
              <a href="chat.html" class="dropdown-item" role="menuitem">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>
                Department Chat
              </a>
              <a href="news.html#submit" class="dropdown-item" role="menuitem">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 20h9"></path><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path></svg>
                Submit Story
              </a>
              ${isAdmin ? `
                <a href="admin.html" class="dropdown-item" role="menuitem" style="color: var(--color-accent-ink); font-weight: var(--font-bold);">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>
                  ${escapeHTML(adminNavLabel)}
                </a>
              ` : ''}
              <div class="dropdown-divider"></div>
              <button type="button" class="dropdown-item text-danger" id="logout-nav-btn" role="menuitem" style="color: var(--color-danger-ink);">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path><polyline points="16 17 21 12 16 7"></polyline><line x1="21" y1="21" x2="9" y2="12"></line></svg>
                Sign Out
              </button>
            </div>
          </div>
        `;
        const navAvatarImg = navAuthContainer.querySelector('.user-avatar-img');
        navAvatarImg?.addEventListener('error', () => {
          const fb = navAvatarImg.getAttribute('data-fallback');
          if (fb && navAvatarImg.src !== fb) navAvatarImg.src = fb;
        }, { once: true });
      }

      if (mobileAuthContainer) {
        mobileAuthContainer.innerHTML = `
          <div style="margin-top: var(--space-8); padding-top: var(--space-6); border-top: 1px solid var(--color-border);">
            <div style="font-size: var(--text-sm); font-weight: var(--font-bold); color: var(--color-primary); margin-bottom: 2px;">${escapeHTML(displayName)}</div>
            <div style="font-size: var(--text-xs); color: var(--color-text-secondary); margin-bottom: var(--space-3);">${escapeHTML(roleSubtitle)}</div>
            <div style="display: flex; flex-direction: column; gap: var(--space-2);">
              ${!user.isSystemAccount ? `<a href="profile.html" class="btn btn-outline btn-sm btn-block">My Profile</a>` : ''}
              <a href="chat.html" class="btn btn-outline btn-sm btn-block">Department Chat</a>
              ${isAdmin ? `<a href="admin.html" class="btn btn-accent btn-sm btn-block">${escapeHTML(adminNavLabel)}</a>` : ''}
              <button type="button" id="mobile-logout-btn" class="btn btn-outline btn-sm btn-block" style="color: var(--color-danger-ink); border-color: var(--color-danger);">Sign Out</button>
            </div>
          </div>
        `;
      }

      bindUserMenuEvents();
    } else {
      if (navAuthContainer) {
        navAuthContainer.innerHTML = `<a href="login.html" class="btn btn-outline btn-sm"><span class="nav-auth-prefix">Alumni </span>Login</a>`;
      }
      if (mobileAuthContainer) {
        mobileAuthContainer.innerHTML = `
          <div style="margin-top: var(--space-8); padding-top: var(--space-6); border-top: 1px solid var(--color-border); display: flex; flex-direction: column; gap: var(--space-3);">
            <a href="login.html" class="btn btn-outline btn-block">Alumni Sign In</a>
            <a href="signup.html" class="btn btn-accent btn-block">Join Network</a>
          </div>
        `;
      }
    }
  });
}

function bindUserMenuEvents() {
  const menuBtn = document.getElementById('user-menu-btn');
  const dropdown = document.getElementById('user-dropdown-menu');
  const logoutBtn = document.getElementById('logout-nav-btn');
  const mobileLogoutBtn = document.getElementById('mobile-logout-btn');

  if (menuBtn && dropdown) {
    menuBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const isShown = dropdown.classList.contains('show');
      dropdown.classList.toggle('show', !isShown);
      menuBtn.setAttribute('aria-expanded', String(!isShown));
    });
  }

  const handleLogout = async () => {
    try {
      await logout();
      showToast('Signed out successfully', 'info');
      const protectedPages = ['profile.html', 'admin.html', 'chat.html', 'profile', 'admin', 'chat'];
      const currentPage = (window.location.pathname.split('/').pop() || '').toLowerCase();
      if (protectedPages.includes(currentPage)) {
        window.location.href = 'index.html';
      }
    } catch (err) {
      showToast('Error signing out', 'danger');
    }
  };

  if (logoutBtn) logoutBtn.addEventListener('click', handleLogout);
  if (mobileLogoutBtn) mobileLogoutBtn.addEventListener('click', handleLogout);
}

/**
 * Newsletter Form in Footer
 */
function initNewsletter() {
  document.querySelectorAll('.newsletter-form').forEach(form => {
    if (form.dataset.bound === 'true') return;
    form.dataset.bound = 'true';

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const input = form.querySelector('.newsletter-input');
      const button = form.querySelector('button[type="submit"]');
      if (!input || !input.value.trim()) return;

      if (button) button.disabled = true;
      try {
        await subscribeNewsletter(input.value.trim());
        input.value = '';
        showToast('Thank you for subscribing to GIET Alumni updates!', 'success');
      } catch (err) {
        showToast('Could not subscribe right now. Please try again.', 'danger');
      } finally {
        if (button) button.disabled = false;
      }
    });
  });
}

/**
 * Scroll Reveal Animations via Intersection Observer
 */
function initScrollReveals() {
  const elements = document.querySelectorAll('.reveal');
  if (!elements.length) return;

  if (!('IntersectionObserver' in window)) {
    elements.forEach(el => el.classList.add('is-visible'));
    return;
  }

  const thresholdY = (window.innerHeight || 900) * 1.15;
  const deferred = [];

  elements.forEach(el => {
    const rect = el.getBoundingClientRect();
    if (rect.top <= thresholdY) {
      el.classList.add('is-visible');
    } else {
      deferred.push(el);
    }
  });

  if (!deferred.length) return;

  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('is-visible');
        observer.unobserve(entry.target);
      }
    });
  }, {
    threshold: 0.05,
    rootMargin: '40px 0px -10px 0px'
  });

  deferred.forEach(el => observer.observe(el));
}

/**
 * Lightweight hover/touch link prefetching for instant page transitions
 */
function initLinkPrefetch() {
  if (navigator.connection?.saveData) return;
  const prefetched = new Set();

  const warmHref = (link) => {
    if (!link || prefetched.size >= 8) return;
    const rawHref = link.getAttribute('href');
    if (!rawHref || rawHref.startsWith('#') || rawHref.startsWith('mailto:') || rawHref.startsWith('http')) return;
    let targetUrl;
    try {
      targetUrl = new URL(rawHref, window.location.href);
    } catch {
      return;
    }
    if (targetUrl.origin !== window.location.origin) return;
    if (targetUrl.pathname === window.location.pathname) return;
    const key = targetUrl.pathname;
    if (prefetched.has(key)) return;
    prefetched.add(key);

    const hint = document.createElement('link');
    hint.rel = 'prefetch';
    hint.as = 'document';
    hint.href = targetUrl.href;
    document.head.appendChild(hint);
  };

  document.addEventListener('pointerenter', (e) => {
    if (!(e.target instanceof Element)) return;
    const anchor = e.target.closest('a[href$=".html"]');
    if (anchor) warmHref(anchor);
  }, { capture: true, passive: true });

  document.addEventListener('touchstart', (e) => {
    if (!(e.target instanceof Element)) return;
    const anchor = e.target.closest('a[href$=".html"]');
    if (anchor) warmHref(anchor);
  }, { capture: true, passive: true });
}

// Global Toast Notifications
export function showToast(message, type = 'info') {
  let container = document.querySelector('.toast-container');
  if (!container) {
    container = document.createElement('div');
    container.className = 'toast-container';
    document.body.appendChild(container);
  }

  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.setAttribute('role', 'status');
  toast.setAttribute('aria-live', 'polite');
  toast.innerHTML = `<span>${escapeHTML(message)}</span>`;

  container.appendChild(toast);

  requestAnimationFrame(() => {
    toast.classList.add('show');
  });

  setTimeout(() => {
    toast.classList.remove('show');
    setTimeout(() => toast.remove(), 300);
  }, 3500);
}

/**
 * Inject compact Quick Search trigger into .header-actions across all pages
 */
function initHeaderSearchButton() {
  const headerActions = document.querySelector('.site-header .header-actions');
  if (!headerActions || headerActions.querySelector('#header-search-trigger')) return;

  const isMac = /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent || '');
  const shortcutLabel = isMac ? '⌘K' : 'Ctrl K';

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.id = 'header-search-trigger';
  btn.className = 'header-search-btn';
  btn.setAttribute('aria-label', 'Quick search directory and portal (Ctrl+K)');
  btn.innerHTML = `
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <circle cx="11" cy="11" r="8"></circle>
      <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
    </svg>
    <span class="header-search-label">Quick Search</span>
    <kbd class="header-search-kbd">${shortcutLabel}</kbd>
  `;

  const authEl = headerActions.querySelector('#nav-auth-container');
  headerActions.insertBefore(btn, authEl || headerActions.firstChild);

  const mobileLinks = document.querySelector('#mobile-nav-drawer .mobile-nav-links');
  if (mobileLinks && !mobileLinks.querySelector('.mobile-drawer-search-btn')) {
    const mobileSearchBtn = document.createElement('button');
    mobileSearchBtn.type = 'button';
    mobileSearchBtn.className = 'mobile-drawer-search-btn';
    mobileSearchBtn.setAttribute('data-cmd-open', 'true');
    mobileSearchBtn.innerHTML = `
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <circle cx="11" cy="11" r="8"></circle>
        <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
      </svg>
      <span>Quick Search &amp; Jump...</span>
    `;
    mobileLinks.insertBefore(mobileSearchBtn, mobileLinks.firstChild);
  }
}

/**
 * Scroll Reading Progress Bar & Circular Progress Back-to-Top Control
 */
function initScrollProgressAndTopBtn() {
  const header = document.querySelector('.site-header');
  if (header && !header.querySelector('.site-scroll-progress')) {
    const bar = document.createElement('div');
    bar.className = 'site-scroll-progress';
    bar.setAttribute('aria-hidden', 'true');
    header.appendChild(bar);
  }

  let topBtn = document.getElementById('giet-back-to-top');
  if (!topBtn) {
    topBtn = document.createElement('button');
    topBtn.type = 'button';
    topBtn.id = 'giet-back-to-top';
    topBtn.className = 'back-to-top-btn';
    topBtn.setAttribute('aria-label', 'Back to top of page');
    topBtn.innerHTML = `
      <svg class="back-to-top-ring" viewBox="0 0 48 48" aria-hidden="true">
        <circle cx="24" cy="24" r="20" fill="none" stroke="rgba(212, 175, 55, 0.2)" stroke-width="2.5"></circle>
        <circle class="back-to-top-ring-progress" cx="24" cy="24" r="20" fill="none" stroke="#D4AF37" stroke-width="2.5" stroke-linecap="round" stroke-dasharray="125.66" stroke-dashoffset="125.66"></circle>
      </svg>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <polyline points="18 15 12 9 6 15"></polyline>
      </svg>
    `;
    document.body.appendChild(topBtn);

    topBtn.addEventListener('click', () => {
      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
    });
  }

  const ringCircle = topBtn.querySelector('.back-to-top-ring-progress');
  const circumference = 125.66;
  let rafId = 0;

  const updateScrollMetrics = () => {
    rafId = 0;
    const docHeight = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const ratio = document.documentElement.scrollHeight > window.innerHeight + 60
      ? Math.min(1, Math.max(0, window.scrollY / docHeight))
      : 0;

    document.documentElement.style.setProperty('--scroll-progress', ratio.toFixed(4));
    if (ringCircle) {
      ringCircle.style.strokeDashoffset = (circumference * (1 - ratio)).toFixed(2);
    }
    topBtn.classList.toggle('is-visible', window.scrollY > 360);
  };

  const scheduleUpdate = () => {
    if (!rafId) rafId = requestAnimationFrame(updateScrollMetrics);
  };

  window.addEventListener('scroll', scheduleUpdate, { passive: true });
  window.addEventListener('resize', scheduleUpdate, { passive: true });
  updateScrollMetrics();
}

/**
 * Global Command Palette (Ctrl+K / Cmd+K / '/' or Header Search Pill)
 */
function initCommandPalette() {
  if (document.getElementById('giet-command-palette')) return;

  const COMMANDS = [
    { title: 'Alumni Directory', desc: 'Browse verified graduates by batch, domain & location', url: 'directory.html', tag: 'Directory', keys: 'directory search people alumni graduates batch' },
    { title: 'Alumni Events & Reunions', desc: 'Convocations, chapter meetups, seminars & RSVP calendar', url: 'events.html', tag: 'Events', keys: 'events reunion convocation rsvp meetups' },
    { title: 'News & Gazette Stories', desc: 'Campus breakthroughs, achievements & alumni dispatches', url: 'news.html', tag: 'Gazette', keys: 'news gazette stories articles achievements' },
    { title: 'Keynote Video Archive', desc: 'Lectures, alumni spotlights & campus documentaries', url: 'videos.html', tag: 'Videos', keys: 'videos watch talks keynote media' },
    { title: 'Endowment & Ways to Give', desc: 'Support scholarships, innovation labs & 80G funds', url: 'donate.html', tag: 'Giving', keys: 'donate endowment scholarship fund 80g' },
    { title: 'My Alumni Profile', desc: 'View or update your official academic & career record', url: 'profile.html', tag: 'Portal', keys: 'profile edit account record bio' },
    { title: 'Department Chat', desc: 'Signed-in text group discussion for your academic department', url: 'chat.html', tag: 'Community', keys: 'department chat group messages discussion' },
    { title: 'Submit an Alumni Story', desc: 'Share career milestones or batch news with the Gazette', url: 'news.html#submit', tag: 'Contribute', keys: 'submit story write publish news' },
    { title: 'Alumni Sign In / Registration', desc: 'Access your member portal or register as a graduate', url: 'login.html', tag: 'Account', keys: 'login signin signup register' },
    { title: 'Home — GIET Alumni Network', desc: 'Main institutional alumni landing page', url: 'index.html', tag: 'Home', keys: 'home index main landing' },
    { title: 'GIET University Official Website', desc: 'Visit main university portal (giet.edu)', url: 'https://www.giet.edu/', tag: 'External', keys: 'giet university gunupur official website admissions', external: true }
  ];

  const backdrop = document.createElement('div');
  backdrop.id = 'giet-command-palette';
  backdrop.className = 'cmd-palette-backdrop';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');
  backdrop.setAttribute('aria-hidden', 'true');
  backdrop.setAttribute('aria-label', 'Quick Portal Search');
  backdrop.innerHTML = `
    <div class="cmd-palette-dialog">
      <div class="cmd-palette-search-row">
        <svg class="cmd-palette-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <circle cx="11" cy="11" r="8"></circle>
          <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
        </svg>
        <input type="search" id="cmd-palette-input" class="cmd-palette-input" placeholder="Search directory, events, stories, or portal actions..." autocomplete="off" aria-label="Search portal commands and alumni" />
        <button type="button" id="cmd-palette-close" class="cmd-palette-esc" aria-label="Close search">ESC</button>
      </div>
      <div id="cmd-palette-results" class="cmd-palette-results" role="listbox"></div>
      <div class="cmd-palette-footer">
        <span>Use ↑ ↓ to navigate &bull; Enter to open</span>
        <span>GIET University Portal</span>
      </div>
    </div>
  `;
  document.body.appendChild(backdrop);

  const inputEl = backdrop.querySelector('#cmd-palette-input');
  const resultsEl = backdrop.querySelector('#cmd-palette-results');
  const closeBtn = backdrop.querySelector('#cmd-palette-close');
  let selectedIndex = 0;
  let activeItems = [];
  let prevFocus = null;

  const renderList = (queryText = '') => {
    const q = queryText.trim().toLowerCase();
    const filtered = q
      ? COMMANDS.filter(item => (`${item.title} ${item.desc} ${item.tag} ${item.keys}`).toLowerCase().includes(q))
      : COMMANDS;

    activeItems = [];
    if (queryText.trim().length >= 2) {
      activeItems.push({
        title: `Search Alumni Directory for "${queryText.trim()}"`,
        desc: 'Open directory pre-filtered by name, batch, company, or role',
        url: `directory.html?q=${encodeURIComponent(queryText.trim())}`,
        tag: 'Search People'
      });
    }
    activeItems.push(...filtered);

    if (!activeItems.length) {
      resultsEl.innerHTML = `<div class="cmd-palette-group-title">No instant shortcut — press Enter or refine query</div>`;
      return;
    }

    selectedIndex = Math.min(selectedIndex, activeItems.length - 1);
    if (selectedIndex < 0) selectedIndex = 0;

    resultsEl.innerHTML = `
      <div class="cmd-palette-group-title">${q ? 'Matching Results' : 'Quick Destinations'}</div>
      ${activeItems.map((item, idx) => `
        <button type="button" class="cmd-palette-item${idx === selectedIndex ? ' is-selected' : ''}" data-cmd-idx="${idx}" role="option" aria-selected="${idx === selectedIndex}">
          <span class="cmd-palette-item-main">
            <span class="cmd-palette-item-title">${escapeHTML(item.title)}</span>
            <span class="cmd-palette-item-desc">${escapeHTML(item.desc)}</span>
          </span>
          <span class="cmd-palette-item-tag">${escapeHTML(item.tag)}</span>
        </button>
      `).join('')}
    `;
  };

  const navigateItem = (item) => {
    if (!item) return;
    closePalette();
    if (item.external) {
      window.open(item.url, '_blank', 'noopener,noreferrer');
    } else {
      window.location.href = item.url;
    }
  };

  const openPalette = () => {
    const mobileDrawer = document.querySelector('.mobile-drawer.open');
    if (mobileDrawer) {
      document.querySelector('.mobile-drawer-close')?.click();
    }
    prevFocus = document.activeElement;
    selectedIndex = 0;
    inputEl.value = '';
    renderList('');
    backdrop.classList.add('open');
    backdrop.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    requestAnimationFrame(() => inputEl.focus());
  };

  const closePalette = () => {
    backdrop.classList.remove('open');
    backdrop.setAttribute('aria-hidden', 'true');
    if (!document.querySelector('.modal-overlay.open, .mobile-drawer.open')) {
      document.body.style.overflow = '';
    }
    if (prevFocus && typeof prevFocus.focus === 'function' && document.contains(prevFocus)) {
      prevFocus.focus();
    }
    prevFocus = null;
  };

  document.addEventListener('click', (e) => {
    const trigger = e.target instanceof Element ? e.target.closest('#header-search-trigger, [data-cmd-open]') : null;
    if (trigger) {
      e.preventDefault();
      openPalette();
    }
  });

  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) closePalette();
  });
  closeBtn.addEventListener('click', closePalette);

  inputEl.addEventListener('input', () => {
    selectedIndex = 0;
    renderList(inputEl.value);
  });

  resultsEl.addEventListener('click', (e) => {
    const btn = e.target instanceof Element ? e.target.closest('.cmd-palette-item') : null;
    if (!btn) return;
    const idx = Number(btn.getAttribute('data-cmd-idx'));
    navigateItem(activeItems[idx]);
  });

  inputEl.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!activeItems.length) return;
      selectedIndex = (selectedIndex + 1) % activeItems.length;
      renderList(inputEl.value);
      resultsEl.querySelector('.cmd-palette-item.is-selected')?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!activeItems.length) return;
      selectedIndex = (selectedIndex - 1 + activeItems.length) % activeItems.length;
      renderList(inputEl.value);
      resultsEl.querySelector('.cmd-palette-item.is-selected')?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      navigateItem(activeItems[selectedIndex]);
    }
  });

  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      backdrop.classList.contains('open') ? closePalette() : openPalette();
      return;
    }
    if (e.key === 'Escape' && backdrop.classList.contains('open')) {
      e.preventDefault();
      closePalette();
      return;
    }
    if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const tag = document.activeElement?.tagName;
      const isEditable = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || document.activeElement?.isContentEditable;
      if (!isEditable && !document.querySelector('.modal-overlay.open, .cmd-palette-backdrop.open')) {
        e.preventDefault();
        openPalette();
      }
    }
  });
}



if (typeof window !== 'undefined') {
  window.showToast = showToast;
}
