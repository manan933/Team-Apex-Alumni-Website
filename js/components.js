/**
 * ==========================================================================
 * GIET UNIVERSITY ALUMNI NETWORK — REUSABLE COMPONENT LOADER
 * File: js/components.js
 *
 * Fetches components/header.html and components/footer.html into any page
 * containing placeholder containers, then initializes shared global nav/UI
 * once from js/nav.js (no duplicate listeners or timing races).
 * ==========================================================================
 */

import { initGlobalNavUI } from './nav.js';

export async function initSharedComponents() {
  const headerTarget =
    document.getElementById('site-header-container') ||
    document.getElementById('site-header') ||
    document.querySelector('[data-component="header"]') ||
    document.querySelector('giet-header');

  const footerTarget =
    document.getElementById('site-footer-container') ||
    document.getElementById('site-footer') ||
    document.querySelector('[data-component="footer"]') ||
    document.querySelector('giet-footer');

  const tasks = [];

  if (headerTarget) {
    tasks.push(
      fetch('components/header.html')
        .then(res => {
          if (!res.ok) throw new Error(`Failed to fetch header: ${res.status}`);
          return res.text();
        })
        .then(html => {
          headerTarget.outerHTML = html;
        })
        .catch(err => console.error('Error loading header component:', err))
    );
  }

  if (footerTarget) {
    tasks.push(
      fetch('components/footer.html')
        .then(res => {
          if (!res.ok) throw new Error(`Failed to fetch footer: ${res.status}`);
          return res.text();
        })
        .then(html => {
          footerTarget.outerHTML = html;
        })
        .catch(err => console.error('Error loading footer component:', err))
    );
  }

  await Promise.all(tasks);
  initGlobalNavUI();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initSharedComponents);
} else {
  initSharedComponents();
}
