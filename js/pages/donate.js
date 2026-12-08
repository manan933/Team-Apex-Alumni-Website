/**
 * ==========================================================================
 * PAGE LOGIC: GIVING & PHILANTHROPY (donate.html)
 * 100% DB-driven via /api/content?page=donate + POST /api/content?type=donation
 * ==========================================================================
 */

import { getPageContent, createDonation } from '../storage-service.js';
import {
  showToast,
  escapeHTML,
  safeImageURL,
  getFallbackAvatarDataURI,
  openAccessibleModal,
  closeAccessibleModal
} from '../nav.js';
import { getCurrentUser } from '../auth.js';

const STORAGE_KEY_NOTIFIED = 'giet_notified_donation_ids';
const DEFAULT_AVATAR_PATH = getFallbackAvatarDataURI('GIET');

let currentDonorsList = [];
let recentGiftToastTimeout = null;
let hasAnimatedInitialAmounts = false;

let selectedAmount = 15000;
let selectedTierName = '₹15,000 Contribution';
let selectedFund = 'Alumni Endowment Fund';
let selectedPaymentMethod = 'Online UPI / NetBanking';

function formatINR(amount) {
  const num = Number(amount || 0);
  if (Number.isNaN(num)) return '₹0';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0
  }).format(num);
}

function formatLakhsSummary(total) {
  if (total >= 100000) {
    return `₹${(total / 100000).toFixed(1)}L+`;
  }
  return formatINR(total);
}

function mapCmsDonor(item) {
  return {
    id: item.id,
    name: item.title,
    amount: Number(item.amountInr || 0),
    batch: item.batchLabel || '',
    department: item.category || '',
    currentRole: item.organizerOrRole || '',
    organization: item.companyOrOrg || '',
    location: item.location || '',
    photo: item.imageURL || '',
    donationType: item.badgeText || 'Alumni Contribution',
    donationItem: item.subtitle || 'Alumni Contribution',
    verified: Boolean(item.verified),
    isAnonymous: false
  };
}

function updateMetricsBar() {
  const countEl = document.getElementById('metric-donor-count');
  const totalEl = document.getElementById('metric-donor-total');
  const totalAmount = currentDonorsList.reduce((acc, d) => acc + Number(d.amount || 0), 0);
  if (countEl) countEl.textContent = String(currentDonorsList.length);
  if (totalEl) totalEl.textContent = formatLakhsSummary(totalAmount);
}

async function loadDonorsFromDb() {
  try {
    const res = await getPageContent('donate');
    const cmsDonors = (res.bySection?.donor || []).map(mapCmsDonor);
    const pledges = (res.pledges || []).map(p => ({
      id: p.id,
      serial: p.serial,
      name: p.name,
      amount: Number(p.amount || 0),
      batch: p.batch || '',
      organization: p.organization || 'GIET Alumni Network',
      location: p.location || '',
      photo: '',
      donationType: p.donationType || 'Alumni Contribution',
      donationItem: p.fund || 'Alumni Contribution',
      verified: Boolean(p.verified),
      isAnonymous: Boolean(p.isAnonymous)
    }));
    currentDonorsList = [...pledges, ...cmsDonors];
  } catch (err) {
    console.error('Error loading donors:', err);
    currentDonorsList = [];
  }
  updateMetricsBar();
  renderDonorCards();
}

function renderDonorCards() {
  const container = document.getElementById('donor-honor-roll-list');
  if (!container) return;

  if (!currentDonorsList.length) {
    container.innerHTML = '<div class="empty-state" style="grid-column: 1 / -1; padding: var(--space-8);"><p class="empty-text">No verified donor contributions recorded yet.</p></div>';
    return;
  }

  container.innerHTML = currentDonorsList.map((d, index) => {
    const isAnon = Boolean(d.isAnonymous);
    const displayName = isAnon ? 'Anonymous Benefactor' : (d.name || 'GIET Alumnus');
    const cardFallback = getFallbackAvatarDataURI(displayName);
    const photoPath = (isAnon || !d.photo) ? cardFallback : safeImageURL(d.photo, cardFallback);
    const isVerified = Boolean(d.verified);
    const batchYear = d.batch ? `Batch ${d.batch}` : '';
    const purpose = d.donationItem || d.fund || 'Alumni Contribution';
    const roleOrg = d.organization || d.currentRole || d.department || '';
    const locationStr = d.location || '';

    const initialAmountDisplay = hasAnimatedInitialAmounts ? formatINR(d.amount || 0) : '₹0';

    return `
      <div class="giet-donor-card" tabindex="0" role="button" aria-haspopup="dialog" aria-label="View donation details for ${escapeHTML(displayName)}" data-donor-id="${escapeHTML(String(d.id))}" data-index="${index}">
        <div class="giet-donor-photo-wrap">
          <img src="${escapeHTML(photoPath)}" data-fallback="${escapeHTML(cardFallback)}" alt="${escapeHTML(displayName)}" class="giet-donor-photo" />
          ${isVerified ? '<span class="giet-donor-badge" title="Verified Contribution" aria-label="Verified Contribution">✓</span>' : ''}
        </div>
        <h3 class="giet-donor-name">${escapeHTML(displayName)}</h3>
        <div class="giet-donor-amount-pill" data-target-amount="${d.amount || 0}">${initialAmountDisplay}</div>
        <div class="giet-donor-item-box">${escapeHTML(purpose)}</div>
        <div class="giet-donor-divider"></div>
        <div class="giet-donor-meta-info">
          ${batchYear ? `<div class="giet-meta-batch">${escapeHTML(batchYear)}</div>` : ''}
          ${roleOrg ? `<div class="giet-meta-org">${escapeHTML(roleOrg)}</div>` : ''}
          ${locationStr ? `<div class="giet-meta-location">📍 ${escapeHTML(locationStr)}</div>` : ''}
        </div>
      </div>
    `;
  }).join('');

  container.querySelectorAll('.giet-donor-photo').forEach(img => {
    img.addEventListener('error', () => {
      const fb = img.getAttribute('data-fallback') || DEFAULT_AVATAR_PATH;
      if (img.src !== fb) img.src = fb;
    }, { once: true });
  });

  container.querySelectorAll('.giet-donor-card').forEach(card => {
    const donorObj = currentDonorsList.find(x => String(x.id) === card.getAttribute('data-donor-id'));
    if (!donorObj) return;
    card.addEventListener('click', () => openDonorDetailsModal(donorObj, card));
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openDonorDetailsModal(donorObj, card);
      }
    });
  });

  if (!hasAnimatedInitialAmounts) {
    setupAmountCountupAnimations();
    hasAnimatedInitialAmounts = true;
  }
}

function setupAmountCountupAnimations() {
  const amountEls = document.querySelectorAll('.giet-donor-amount-pill');
  if (!amountEls.length) return;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if ('IntersectionObserver' in window && !reduced) {
    const observer = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          const targetVal = parseInt(entry.target.getAttribute('data-target-amount') || '0', 10);
          animateCountup(entry.target, 0, targetVal, 800);
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.15 });
    amountEls.forEach(el => observer.observe(el));
  } else {
    amountEls.forEach(el => {
      el.textContent = formatINR(parseInt(el.getAttribute('data-target-amount') || '0', 10));
    });
  }
}

function animateCountup(element, start, end, duration) {
  let startTime = null;
  function step(ts) {
    if (!startTime) startTime = ts;
    const progress = Math.min((ts - startTime) / duration, 1);
    const ease = 1 - (1 - progress) * (1 - progress);
    element.textContent = formatINR(Math.floor(start + ease * (end - start)));
    if (progress < 1) window.requestAnimationFrame(step);
    else element.textContent = formatINR(end);
  }
  window.requestAnimationFrame(step);
}

function initDonorDetailsModal() {
  const modal = document.getElementById('donor-details-modal');
  const closeBtn = document.getElementById('close-donor-modal');
  if (!modal) return;
  closeBtn?.addEventListener('click', () => closeAccessibleModal(modal));
  modal.addEventListener('click', (e) => { if (e.target === modal) closeAccessibleModal(modal); });
}

function openDonorDetailsModal(donor, triggerEl = null) {
  const modal = document.getElementById('donor-details-modal');
  if (!modal) return;

  const photoEl = document.getElementById('donor-modal-photo');
  const nameEl = document.getElementById('donor-modal-name');
  const badgeEl = document.getElementById('donor-modal-badge');
  const roleOrgEl = document.getElementById('donor-modal-role-org');
  const amountEl = document.getElementById('donor-modal-amount');
  const typeEl = document.getElementById('donor-modal-type');
  const purposeEl = document.getElementById('donor-modal-purpose');
  const batchEl = document.getElementById('donor-modal-batch');
  const deptEl = document.getElementById('donor-modal-dept');
  const locationEl = document.getElementById('donor-modal-location');

  const isAnon = Boolean(donor.isAnonymous);
  const displayName = isAnon ? 'Anonymous Benefactor' : (donor.name || 'GIET Alumnus');
  const fallbackPhoto = getFallbackAvatarDataURI(displayName);
  const photoPath = (isAnon || !donor.photo) ? fallbackPhoto : safeImageURL(donor.photo, fallbackPhoto);

  if (photoEl) {
    photoEl.src = photoPath;
    photoEl.alt = displayName;
    photoEl.onerror = () => { if (photoEl.src !== fallbackPhoto) photoEl.src = fallbackPhoto; };
  }
  if (nameEl) nameEl.textContent = displayName;
  if (badgeEl) badgeEl.hidden = !donor.verified;
  if (roleOrgEl) {
    roleOrgEl.textContent = donor.currentRole && donor.organization
      ? `${donor.currentRole} at ${donor.organization}`
      : (donor.organization || donor.department || 'GIET University Benefactor');
  }
  if (amountEl) amountEl.textContent = formatINR(donor.amount || 0);
  if (typeEl) typeEl.textContent = donor.donationType || 'Alumni Contribution';

  const setField = (wrapId, el, val) => {
    const wrap = document.getElementById(wrapId);
    if (val && wrap && el) {
      el.textContent = val;
      wrap.style.display = 'flex';
    } else if (wrap) {
      wrap.style.display = 'none';
    }
  };

  setField('field-purpose-wrap', purposeEl, donor.donationItem || donor.fund);
  setField('field-batch-wrap', batchEl, donor.batch ? `Batch ${donor.batch}` : '');
  setField('field-dept-wrap', deptEl, donor.department);
  setField('field-location-wrap', locationEl, donor.location);

  openAccessibleModal(modal, document.getElementById('close-donor-modal'), triggerEl);
}

function initGivingConfigForm() {
  const tiersGrid = document.getElementById('tiers-grid');
  const customInput = document.getElementById('custom-amount-input');
  const fundOptionsList = document.getElementById('fund-options-list');

  tiersGrid?.addEventListener('click', (e) => {
    const card = e.target.closest('.tier-card');
    if (!card) return;
    tiersGrid.querySelectorAll('.tier-card').forEach(c => {
      c.classList.remove('active');
      c.setAttribute('aria-pressed', 'false');
    });
    card.classList.add('active');
    card.setAttribute('aria-pressed', 'true');
    selectedAmount = parseInt(card.getAttribute('data-amount') || '15000', 10);
    selectedTierName = card.getAttribute('data-tier') || `${formatINR(selectedAmount)} Contribution`;
    if (customInput) customInput.value = '';
    updateImpactBanner();
  });

  customInput?.addEventListener('input', (e) => {
    const rawVal = e.target.value.trim();
    tiersGrid?.querySelectorAll('.tier-card').forEach(c => {
      c.classList.remove('active');
      c.setAttribute('aria-pressed', 'false');
    });
    const val = parseInt(rawVal, 10);
    if (!rawVal || isNaN(val) || val <= 0) {
      selectedAmount = 0;
      selectedTierName = '';
    } else {
      selectedAmount = val;
      selectedTierName = `${formatINR(val)} Contribution`;
    }
    updateImpactBanner();
  });

  fundOptionsList?.addEventListener('change', (e) => {
    if (e.target.name === 'fund') {
      fundOptionsList.querySelectorAll('.fund-option').forEach(opt => opt.classList.remove('active'));
      e.target.closest('.fund-option')?.classList.add('active');
      selectedFund = e.target.value;
      updateImpactBanner();
    }
  });

  updateImpactBanner();
}

function updateImpactBanner() {
  const amountEl = document.getElementById('impact-preview-amount');
  const textEl = document.getElementById('impact-preview-text');
  const btnAmountEl = document.getElementById('btn-gift-amount');

  if (amountEl) amountEl.textContent = selectedAmount > 0 ? `${formatINR(selectedAmount)} Gift Selected` : 'Select a Donation Amount';
  if (btnAmountEl) btnAmountEl.textContent = selectedAmount > 0 ? `(${formatINR(selectedAmount)})` : '';

  if (textEl) {
    let msg = `Your contribution directly supports ${selectedFund} at GIET University.`;
    if (selectedAmount >= 100000) msg = `Your major contribution endows state-of-the-art campus facilities and scholarships in ${selectedFund}.`;
    else if (selectedAmount >= 25000) msg = `Your gift provides academic grants and laboratory aid in ${selectedFund}.`;
    else if (selectedAmount === 0) msg = 'Select a contribution card above or enter a custom amount to support GIET University.';
    textEl.textContent = msg;
  }
}

function initDonationFormModal() {
  const modal = document.getElementById('donation-modal');
  const openBtn = document.getElementById('open-gift-modal-btn');
  const closeBtn = document.getElementById('close-donation-modal');
  const cancelBtn = document.getElementById('cancel-donation-btn');
  const form = document.getElementById('donation-form');
  const paymentPillsWrap = form?.querySelector('.payment-pills');

  paymentPillsWrap?.addEventListener('click', (e) => {
    const pill = e.target.closest('.payment-pill');
    if (!pill) return;
    paymentPillsWrap.querySelectorAll('.payment-pill').forEach(p => {
      p.classList.remove('active');
      p.setAttribute('aria-pressed', 'false');
    });
    pill.classList.add('active');
    pill.setAttribute('aria-pressed', 'true');
    selectedPaymentMethod = pill.getAttribute('data-method') || pill.textContent.trim();
  });

  openBtn?.addEventListener('click', () => {
    if (!selectedAmount || selectedAmount < 100) {
      showToast('Please select a contribution tier or enter an amount of at least ₹100.', 'warning');
      document.getElementById('custom-amount-input')?.focus();
      return;
    }

    document.getElementById('modal-summary-amount').textContent = formatINR(selectedAmount);
    document.getElementById('modal-summary-fund').textContent = selectedFund;
    document.getElementById('modal-tier-badge').textContent = selectedTierName || `${formatINR(selectedAmount)} Contribution`;
    document.getElementById('modal-btn-amount').textContent = formatINR(selectedAmount);

    const user = getCurrentUser();
    if (user) {
      const nameInput = document.getElementById('donor-full-name');
      const emailInput = document.getElementById('donor-email');
      const gradInput = document.getElementById('donor-grad-year');
      if (nameInput && !nameInput.value) nameInput.value = user.name || '';
      if (emailInput && !emailInput.value) emailInput.value = user.email || '';
      if (gradInput && !gradInput.value && user.gradYear) gradInput.value = String(user.gradYear);
    }

    if (modal) openAccessibleModal(modal, document.getElementById('donor-full-name') || closeBtn, openBtn);
  });

  const closeModal = () => { if (modal) closeAccessibleModal(modal); };
  closeBtn?.addEventListener('click', closeModal);
  cancelBtn?.addEventListener('click', closeModal);
  modal?.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });

  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fullName = document.getElementById('donor-full-name')?.value.trim();
    const gradYear = document.getElementById('donor-grad-year')?.value.trim();
    const email = document.getElementById('donor-email')?.value.trim();
    const organization = document.getElementById('donor-dedication')?.value.trim();
    const isAnonymous = document.getElementById('donor-anonymous')?.checked || false;
    const submitBtn = document.getElementById('submit-donation-btn');

    if (!fullName || !email) {
      showToast('Please provide your full name and email.', 'warning');
      return;
    }
    if (!selectedAmount || selectedAmount < 100) {
      showToast('Contribution amount must be at least ₹100.', 'warning');
      return;
    }

    try {
      if (submitBtn) submitBtn.disabled = true;
      const saved = await createDonation({
        name: fullName,
        batch: gradYear,
        email,
        organization: organization || 'GIET Alumni Network',
        amount: selectedAmount,
        fund: selectedFund,
        paymentMethod: selectedPaymentMethod,
        isAnonymous
      });

      closeModal();
      showToast('Thank you! Your contribution has been recorded in Turso DB.', 'success');
      openReceiptModal(saved);

      currentDonorsList.unshift(saved);
      updateMetricsBar();
      renderDonorCards();
      broadcastNewDonation(saved);
      triggerRecentGiftNotification(saved);
    } catch (err) {
      showToast(err.message || 'Unable to record contribution.', 'danger');
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });
}

function initReceiptModal() {
  const modal = document.getElementById('receipt-modal');
  document.getElementById('close-receipt-btn')?.addEventListener('click', () => {
    if (modal) closeAccessibleModal(modal);
  });
  modal?.addEventListener('click', (e) => { if (e.target === modal) closeAccessibleModal(modal); });
}

function openReceiptModal(don) {
  const modal = document.getElementById('receipt-modal');
  if (!modal) return;
  document.getElementById('receipt-serial-num').textContent = don.serial || `GIET-DON-${new Date().getFullYear()}`;
  document.getElementById('receipt-donor-name').textContent = don.isAnonymous ? 'An Anonymous Benefactor' : don.name;
  document.getElementById('receipt-tier-name').textContent = selectedTierName || `${formatINR(don.amount)} Contribution`;
  document.getElementById('receipt-amount-display').textContent = formatINR(don.amount);
  document.getElementById('receipt-fund-display').textContent = don.fund || don.donationItem;
  document.getElementById('receipt-date-display').textContent = new Date().toLocaleDateString('en-IN', { year: 'numeric', month: 'long', day: 'numeric' });
  openAccessibleModal(modal, document.getElementById('close-receipt-btn'));
}

function initRecentGiftNotificationSystem() {
  const toast = document.getElementById('recent-donor-toast');
  if (!toast) return;
  toast.hidden = true;
  toast.classList.add('toast-hidden');
  toast.classList.remove('toast-visible');

  document.getElementById('close-donor-toast')?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (recentGiftToastTimeout) clearTimeout(recentGiftToastTimeout);
    toast.classList.remove('toast-visible');
    toast.classList.add('toast-hidden');
    toast.hidden = true;
  });

  if (window.BroadcastChannel) {
    try {
      const ch = new BroadcastChannel('giet_alumni_donations_channel');
      ch.onmessage = (ev) => {
        if (ev.data?.type === 'VERIFIED_NEW_DONATION' && ev.data.donation) {
          triggerRecentGiftNotification(ev.data.donation);
        }
      };
    } catch {}
  }
}

function broadcastNewDonation(donation) {
  try {
    if (window.BroadcastChannel) {
      new BroadcastChannel('giet_alumni_donations_channel').postMessage({ type: 'VERIFIED_NEW_DONATION', donation });
    }
  } catch {}
}

function triggerRecentGiftNotification(donation) {
  const toast = document.getElementById('recent-donor-toast');
  if (!toast || !donation) return;
  let notified = [];
  try { notified = JSON.parse(localStorage.getItem(STORAGE_KEY_NOTIFIED) || '[]'); } catch {}
  if (notified.includes(donation.id)) return;
  notified.push(donation.id);
  localStorage.setItem(STORAGE_KEY_NOTIFIED, JSON.stringify(notified));

  const displayName = donation.isAnonymous ? 'Anonymous Benefactor' : (donation.name || 'GIET Alumnus');
  const fb = getFallbackAvatarDataURI(displayName);
  document.getElementById('toast-donor-name').textContent = displayName;
  document.getElementById('toast-donor-meta').textContent = `${donation.fund || 'Scholarship Fund'} • ${donation.batch ? `Batch ${donation.batch}` : 'Alumni Network'}`;
  document.getElementById('toast-donor-amount').textContent = formatINR(donation.amount || 0);
  const avatar = document.getElementById('toast-donor-photo');
  if (avatar) avatar.src = (donation.isAnonymous || !donation.photo) ? fb : safeImageURL(donation.photo, fb);

  toast.hidden = false;
  toast.classList.remove('toast-hidden');
  void toast.offsetWidth;
  toast.classList.add('toast-visible');
  recentGiftToastTimeout = setTimeout(() => {
    toast.classList.remove('toast-visible');
    toast.classList.add('toast-hidden');
    toast.hidden = true;
  }, 6500);
}

document.addEventListener('DOMContentLoaded', () => {
  loadDonorsFromDb();
  initGivingConfigForm();
  initDonationFormModal();
  initReceiptModal();
  initDonorDetailsModal();
  initRecentGiftNotificationSystem();
});
