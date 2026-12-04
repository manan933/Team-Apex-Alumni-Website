/**
 * ==========================================================================
 * NAVIGATION, ACCESSIBLE MODAL, SECURITY & GLOBAL UI UTILITIES
 * Single source of truth for sticky nav, mobile drawer, auth UI, toasts,
 * accessible dialogs, HTML escaping, and offline image fallbacks.
 * ==========================================================================
 */

import { onAuthStateChange, logout } from './auth.js';
import { subscribeNewsletter } from './storage-service.js';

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
 * Generates an instant offline-ready monogram SVG data URI for alumni without photos
 */
export function getFallbackAvatarDataURI(name = 'GIET Alumni') {
  const initials = String(name || 'GA')
    .trim()
    .split(/\s+/)
    .map(part => part[0] || '')
    .slice(0, 2)
    .join('')
    .toUpperCase() || 'GA';

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160" width="160" height="160"><rect width="160" height="160" fill="#0B192C"/><circle cx="80" cy="80" r="74" fill="none" stroke="#D4AF37" stroke-width="2" stroke-opacity="0.45"/><text x="80" y="92" text-anchor="middle" font-family="Georgia, serif" font-size="50" font-weight="700" fill="#D4AF37">${escapeHTML(initials)}</text></svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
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

/**
 * Validates external anchor URLs safely
 */
export function safeExternalURL(url, fallback = '#') {
  const raw = typeof url === 'string' ? url.trim() : '';
  if (!raw) return fallback;
  const lower = raw.toLowerCase();
  if (lower.startsWith('https://') || lower.startsWith('http://') || lower.startsWith('mailto:') || raw.startsWith('/')) {
    return raw;
  }
  return fallback;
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

  initStickyHeader();
  initMobileDrawer();
  initActiveNavLink();
  initAuthUI();
  initNewsletter();
  initScrollReveals();
  initLinkPrefetch();
}

document.addEventListener('DOMContentLoaded', () => {
  // Component-injected pages call initGlobalNavUI() via js/components.js once markup is in the DOM
  const usesDynamicHeader = Boolean(document.getElementById('site-header-container'));
  if (!usesDynamicHeader) {
    initGlobalNavUI();
  }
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

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && drawer.classList.contains('open')) {
      setDrawerState(false);
    }
  });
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

      if (navAuthContainer) {
        navAuthContainer.innerHTML = `
          <div class="user-dropdown">
            <button type="button" class="user-avatar-btn" id="user-menu-btn" aria-label="User account menu" aria-expanded="false">
              ${photo
                ? `<img src="${escapeHTML(photo)}" alt="${escapeHTML(displayName)}" class="user-avatar-img" />`
                : `<div class="user-avatar-img">${escapeHTML(initials)}</div>`
              }
              <span class="user-name-short">${escapeHTML(displayName)}</span>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polyline points="6 9 12 15 18 9"></polyline></svg>
            </button>

            <div class="dropdown-menu" id="user-dropdown-menu" role="menu">
              <div class="dropdown-header">
                <div class="dropdown-header-name">${escapeHTML(displayName)}</div>
                <div class="dropdown-header-email">${escapeHTML(user.email || '')}</div>
              </div>
              <a href="profile.html" class="dropdown-item" role="menuitem">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
                My Profile
              </a>
              <a href="news.html#submit" class="dropdown-item" role="menuitem">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 20h9"></path><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path></svg>
                Submit Story
              </a>
              ${user.isAdmin ? `
                <a href="admin.html" class="dropdown-item" role="menuitem" style="color: var(--color-accent-ink); font-weight: var(--font-bold);">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>
                  Admin Console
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
      }

      if (mobileAuthContainer) {
        mobileAuthContainer.innerHTML = `
          <div style="margin-top: var(--space-8); padding-top: var(--space-6); border-top: 1px solid var(--color-border);">
            <div style="font-size: var(--text-sm); font-weight: var(--font-bold); color: var(--color-primary); margin-bottom: var(--space-2);">${escapeHTML(displayName)}</div>
            <div style="display: flex; flex-direction: column; gap: var(--space-2);">
              <a href="profile.html" class="btn btn-outline btn-sm btn-block">My Profile</a>
              ${user.isAdmin ? `<a href="admin.html" class="btn btn-accent btn-sm btn-block">Admin Console</a>` : ''}
              <button type="button" id="mobile-logout-btn" class="btn btn-outline btn-sm btn-block" style="color: var(--color-danger-ink); border-color: var(--color-danger);">Sign Out</button>
            </div>
          </div>
        `;
      }

      bindUserMenuEvents();
    } else {
      if (navAuthContainer) {
        navAuthContainer.innerHTML = `<a href="login.html" class="btn btn-outline btn-sm">Alumni Login</a>`;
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
      const protectedPages = ['profile.html', 'admin.html'];
      const currentPage = window.location.pathname.split('/').pop();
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

if (typeof window !== 'undefined') {
  window.showToast = showToast;
}
