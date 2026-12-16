/**
 * ==========================================================================
 * PAGE LOGIC: ALUMNI PROFILE (profile.html)
 * Mode A: Public Conditional Editorial Dossier (shows ONLY filled fields)
 * Mode B: Optional Self-Service Profile Editor + Photo Upload + Live Card Preview
 * ==========================================================================
 */

import {
  onAuthStateChange,
  changePassword,
  syncCachedUser,
  evaluatePasswordPolicy,
  bindPasswordToggles,
  bindPasswordStrengthWidget
} from '../auth.js';
import { getAlumni, getAlumniById, saveAlumniProfile, uploadProfilePhoto, getSubmissions } from '../storage-service.js';
import {
  showToast,
  escapeHTML,
  safeImageURL,
  safeExternalURL,
  getFallbackAvatarDataURI,
  formatRoleCompanyHtml,
  formatAcademicCredential,
  initGlobalNavUI
} from '../nav.js';

let activeAlumnus = null;
let currentLoggedUser = null;
let currentPhotoURL = '';

document.addEventListener('DOMContentLoaded', () => {
  const urlParams = new URLSearchParams(window.location.search);
  const targetId = urlParams.get('id') || urlParams.get('uid');

  initModeSwitchers();
  initFormListeners();
  initPhotoUpload();
  initRepeaters();
  bindPasswordToggles();
  initPasswordForm();

  onAuthStateChange(async (user) => {
    currentLoggedUser = user;

    if (targetId) {
      await loadPublicProfile(targetId, true);
    } else if (user && !user.isSystemAccount) {
      await loadPublicProfile(user.uid, false);
    } else {
      const all = await getAlumni({ limit: 1 });
      if (all && all.length > 0) {
        await loadPublicProfile(all[0].uid, false);
      } else {
        showNotFound();
      }
    }
  });
});

function showNotFound() {
  const publicView = document.getElementById('public-profile-view');
  const editView = document.getElementById('edit-profile-view');
  const notFoundView = document.getElementById('profile-not-found-view');
  document.title = 'Alumni Record Not Found — GIET University Alumni Network';
  if (publicView) publicView.style.display = 'none';
  if (editView) editView.style.display = 'none';
  if (notFoundView) notFoundView.style.display = 'block';
}

/* ==========================================================================
   1. MODE A: PUBLIC CONDITIONAL DOSSIER
   ========================================================================== */
async function loadPublicProfile(uid, isExplicitLookup = false) {
  const publicView = document.getElementById('public-profile-view');
  const editView = document.getElementById('edit-profile-view');
  const notFoundView = document.getElementById('profile-not-found-view');

  try {
    activeAlumnus = await getAlumniById(uid);
    if (!activeAlumnus && !isExplicitLookup) {
      const all = await getAlumni({ limit: 1 });
      activeAlumnus = all[0] || null;
    }

    if (!activeAlumnus) {
      showNotFound();
      return;
    }

    if (notFoundView) notFoundView.style.display = 'none';
    if (publicView && editView && editView.style.display !== 'block') {
      publicView.style.display = 'block';
    }

    const roleCo = [activeAlumnus.jobTitle, activeAlumnus.company].filter(Boolean).join(' at ');
    document.title = `${activeAlumnus.name || 'Alumni Profile'}${roleCo ? ` — ${roleCo}` : ''} | GIET University Alumni`;

    const avatar = document.getElementById('pub-avatar');
    const nameEl = document.getElementById('pub-name');
    const verifiedBadge = document.getElementById('pub-verified-badge');
    const badgeRow = document.getElementById('pub-badge-row');
    const headlineEl = document.getElementById('pub-headline');
    const metaTagsEl = document.getElementById('pub-meta-tags');
    const actionsBar = document.getElementById('pub-actions-bar');

    const fallbackAvatar = getFallbackAvatarDataURI(activeAlumnus.name || 'GIET');
    const safePhoto = safeImageURL(activeAlumnus.photoURL, fallbackAvatar);

    if (avatar) {
      avatar.src = safePhoto;
      avatar.alt = `${activeAlumnus.name || 'Alumni'} Portrait`;
      avatar.onerror = () => {
        if (avatar.src !== fallbackAvatar) avatar.src = fallbackAvatar;
      };
    }

    if (nameEl) nameEl.textContent = activeAlumnus.name || 'GIET Alumnus';
    if (verifiedBadge) verifiedBadge.style.display = activeAlumnus.verified ? 'flex' : 'none';

    // Conditional Hero Badges
    if (badgeRow) {
      const badges = [];
      if (activeAlumnus.industry) {
        badges.push(`<span class="badge badge-accent">${escapeHTML(activeAlumnus.industry)}</span>`);
      }
      if (activeAlumnus.batchLabel || activeAlumnus.gradYear) {
        const bText = activeAlumnus.gradYear ? `Class of ${activeAlumnus.gradYear}` : `Batch ${activeAlumnus.batchLabel}`;
        badges.push(`<span class="badge badge-subtle">${escapeHTML(bText)}</span>`);
      }
      if (activeAlumnus.openToMentor) badges.push('<span class="badge badge-success">Open to Mentor</span>');
      if (activeAlumnus.openToHire) badges.push('<span class="badge badge-success">Hiring / Referrals</span>');
      if (activeAlumnus.openToSpeak) badges.push('<span class="badge badge-success">Guest Speaker</span>');
      badgeRow.innerHTML = badges.join('');
      badgeRow.style.display = badges.length ? 'flex' : 'none';
    }

    // Conditional Headline / Job Role
    if (headlineEl) {
      const line = activeAlumnus.headline
        ? escapeHTML(activeAlumnus.headline)
        : formatRoleCompanyHtml(activeAlumnus.jobTitle, activeAlumnus.company, true);
      if (line) {
        headlineEl.innerHTML = line;
        headlineEl.style.display = 'block';
      } else {
        headlineEl.style.display = 'none';
      }
    }

    // Conditional Meta Tags (Location, Degree+Branch, Experience, Roll No)
    if (metaTagsEl) {
      const metaItems = [];
      const loc = [activeAlumnus.city, activeAlumnus.country].filter(Boolean).join(', ');
      if (loc) {
        metaItems.push(`
          <span class="profile-meta-item">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg>
            ${escapeHTML(loc)}
          </span>
        `);
      }
      const acad = formatAcademicCredential(activeAlumnus).badge;
      if (acad) {
        metaItems.push(`
          <span class="profile-meta-item">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M22 10v6M2 10l10-5 10 5-10 5z"></path><path d="M6 12v5c3 3 9 3 12 0v-5"></path></svg>
            ${escapeHTML(acad)}
          </span>
        `);
      }
      if (activeAlumnus.experienceYears) {
        metaItems.push(`<span class="profile-meta-item">Exp: ${escapeHTML(activeAlumnus.experienceYears)}</span>`);
      }
      metaTagsEl.innerHTML = metaItems.join('');
      metaTagsEl.style.display = metaItems.length ? 'flex' : 'none';
    }

    // Conditional Hero Action Links
    if (actionsBar) {
      const btns = [];
      const li = safeExternalURL(activeAlumnus.linkedin, '');
      const gh = safeExternalURL(activeAlumnus.github, '');
      const web = safeExternalURL(activeAlumnus.website, '');
      const tw = safeExternalURL(activeAlumnus.twitter, '');

      if (li) btns.push(`<a href="${escapeHTML(li)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm">LinkedIn &rarr;</a>`);
      if (gh) btns.push(`<a href="${escapeHTML(gh)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-sm">GitHub &rarr;</a>`);
      if (web) btns.push(`<a href="${escapeHTML(web)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-sm">Website &rarr;</a>`);
      if (tw) btns.push(`<a href="${escapeHTML(tw)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-sm">Social &rarr;</a>`);

      btns.push('<button type="button" id="pub-share-profile-btn" class="btn btn-outline btn-sm">Share Profile</button>');
      btns.push('<a href="directory.html" class="btn btn-outline btn-sm">Directory &rarr;</a>');
      actionsBar.innerHTML = btns.join('');

      document.getElementById('pub-share-profile-btn')?.addEventListener('click', handleShareProfile);
    }

    // Bio (Hide if empty)
    const bioWrap = document.getElementById('pub-bio-wrap');
    const bioEl = document.getElementById('pub-bio');
    if (bioWrap && bioEl) {
      if (activeAlumnus.bio) {
        bioEl.textContent = `"${activeAlumnus.bio}"`;
        bioWrap.style.display = 'block';
      } else {
        bioWrap.style.display = 'none';
      }
    }

    // Skills (Hide if empty)
    const skillsWrap = document.getElementById('pub-skills-wrap');
    const skillsList = document.getElementById('pub-skills-list');
    if (skillsWrap && skillsList) {
      if (Array.isArray(activeAlumnus.skills) && activeAlumnus.skills.length) {
        skillsList.innerHTML = activeAlumnus.skills
          .map(s => `<span class="profile-skill-chip">${escapeHTML(s)}</span>`)
          .join('');
        skillsWrap.style.display = 'block';
      } else {
        skillsWrap.style.display = 'none';
      }
    }

    // Achievements (Hide if empty)
    const achWrap = document.getElementById('pub-achievements-wrap');
    const achList = document.getElementById('pub-achievements-list');
    if (achWrap && achList) {
      if (Array.isArray(activeAlumnus.achievements) && activeAlumnus.achievements.length) {
        achList.innerHTML = activeAlumnus.achievements
          .map(item => `<li>${escapeHTML(item)}</li>`)
          .join('');
        achWrap.style.display = 'block';
      } else {
        achWrap.style.display = 'none';
      }
    }

    // Career & Education Timeline (strictly conditional steps!)
    renderConditionalTimeline(activeAlumnus);

    // Institutional Registry Card (strictly conditional rows!)
    renderInstitutionalRecord(activeAlumnus);

    // Links & Direct Contact Card (only visible if opted-in or links added)
    renderContactCard(activeAlumnus);

    // Owner Self-Edit Toggle Button
    const ownerActions = document.getElementById('owner-toggle-actions');
    if (ownerActions) {
      if (currentLoggedUser && currentLoggedUser.uid === activeAlumnus.uid) {
        ownerActions.style.display = 'block';
      } else {
        ownerActions.style.display = 'none';
      }
    }

    await Promise.all([
      loadRelatedAlumni(activeAlumnus),
      loadAuthorStories(activeAlumnus.uid)
    ]);
  } catch (err) {
    console.error('Error loading public profile:', err);
  }
}

function renderConditionalTimeline(a) {
  const wrap = document.getElementById('pub-timeline-wrap');
  const list = document.getElementById('pub-timeline-list');
  if (!wrap || !list) return;

  const steps = [];

  if (a.jobTitle || a.company) {
    steps.push({
      date: 'Current Role',
      title: a.jobTitle || a.company,
      desc: a.company
        ? [a.company, a.industry, a.city].filter(Boolean).join(' • ')
        : [a.industry, a.city].filter(Boolean).join(' • ')
    });
  }

  if (Array.isArray(a.careerHistory)) {
    a.careerHistory.forEach(item => {
      if (item.role || item.company) {
        steps.push({
          date: item.period || 'Prior Experience',
          title: [item.role, item.company].filter(Boolean).join(' — '),
          desc: item.summary || ''
        });
      }
    });
  }

  if (Array.isArray(a.higherStudies)) {
    a.higherStudies.forEach(item => {
      if (item.degree || item.institution) {
        steps.push({
          date: item.year || 'Higher Education / Certification',
          title: item.degree || item.institution,
          desc: item.degree && item.institution ? item.institution : ''
        });
      }
    });
  }

  const gietEdu = formatAcademicCredential(a).badge;
  if (gietEdu || a.gradYear || a.batchLabel) {
    const yr = a.gradYear ? `Class of ${a.gradYear}` : `Batch ${a.batchLabel}`;
    steps.push({
      date: yr || 'GIET University',
      title: gietEdu || 'GIET University Graduate',
      desc: [
        'GIET University, Gunupur',
        a.campusClubs ? `Activities: ${a.campusClubs}` : ''
      ].filter(Boolean).join(' • ')
    });
  }

  if (!steps.length) {
    wrap.style.display = 'none';
    return;
  }

  wrap.style.display = 'block';
  list.innerHTML = steps.map(st => `
    <div class="timeline-step">
      <div class="timeline-marker"></div>
      <div class="timeline-step-content">
        <span class="timeline-step-date">${escapeHTML(st.date)}</span>
        <h3 class="timeline-step-title">${escapeHTML(st.title)}</h3>
        ${st.desc ? `<p class="timeline-step-desc">${escapeHTML(st.desc)}</p>` : ''}
      </div>
    </div>
  `).join('');
}

function renderInstitutionalRecord(a) {
  const list = document.getElementById('pub-record-details');
  if (!list) return;

  const rows = [];
  const acadRecord = formatAcademicCredential(a);
  if (a.rollNo) rows.push(['Alumni ID', a.rollNo]);
  if (a.gradYear || a.batchLabel) rows.push(['Batch / Class', a.gradYear ? `Class of ${a.gradYear}` : a.batchLabel]);
  if (acadRecord.programme) rows.push(['Programme', acadRecord.programme]);
  if (acadRecord.course) rows.push(['Course / Branch', acadRecord.course]);
  if (a.campusClubs) rows.push(['Clubs & Hostel', a.campusClubs]);
  if (a.city) rows.push(['City Hub', a.city.split(',')[0].trim()]);
  rows.push(['Status', a.verified ? 'Verified Alumnus' : 'Registered Member']);

  // Append any clean spreadsheet extra attributes
  if (a.extra && typeof a.extra === 'object') {
    Object.entries(a.extra).slice(0, 5).forEach(([k, v]) => {
      if (v && !/password|hash|secret/i.test(k)) {
        rows.push([k, String(v)]);
      }
    });
  }

  list.innerHTML = rows.map(([label, val]) => `
    <div class="record-detail-row">
      <span>${escapeHTML(label)}</span>
      <strong>${escapeHTML(val)}</strong>
    </div>
  `).join('');
}

function renderContactCard(a) {
  const card = document.getElementById('pub-contact-card');
  const list = document.getElementById('pub-contact-list');
  if (!card || !list) return;

  const rows = [];
  const emailToShow = a.personalEmail || a.email;
  if (emailToShow && (a.showEmail || (currentLoggedUser && currentLoggedUser.uid === a.uid))) {
    rows.push(`<div class="profile-contact-row"><span>Email${a.showEmail ? '' : ' (Private to You)'}</span><a href="mailto:${escapeHTML(emailToShow)}">${escapeHTML(emailToShow)}</a></div>`);
  }
  if (a.phone && (a.showPhone || (currentLoggedUser && currentLoggedUser.uid === a.uid))) {
    rows.push(`<div class="profile-contact-row"><span>Phone / WhatsApp${a.showPhone ? '' : ' (Private to You)'}</span><strong>${escapeHTML(a.phone)}</strong></div>`);
  }
  const links = [
    ['LinkedIn', safeExternalURL(a.linkedin, '')],
    ['GitHub', safeExternalURL(a.github, '')],
    ['Website', safeExternalURL(a.website, '')],
    ['Social', safeExternalURL(a.twitter || a.instagram, '')]
  ];
  links.forEach(([label, href]) => {
    if (href) {
      rows.push(`<div class="profile-contact-row"><span>${escapeHTML(label)}</span><a href="${escapeHTML(href)}" target="_blank" rel="noopener noreferrer">${escapeHTML(href)}</a></div>`);
    }
  });

  if (!rows.length) {
    card.style.display = 'none';
    return;
  }
  card.style.display = 'block';
  list.innerHTML = rows.join('');
}

async function handleShareProfile() {
  const nameText = activeAlumnus?.name || 'GIET University Alumnus';
  const roleText = [activeAlumnus?.jobTitle, activeAlumnus?.company].filter(Boolean).join(' at ');
  const shareUrl = `${window.location.origin}${window.location.pathname}?id=${encodeURIComponent(activeAlumnus?.uid || '')}`;
  if (navigator.share) {
    try {
      await navigator.share({
        title: `${nameText} — GIET University Alumni Network`,
        text: roleText ? `${nameText} (${roleText})` : nameText,
        url: shareUrl
      });
      return;
    } catch (err) {
      if (err?.name === 'AbortError') return;
    }
  }
  try {
    await navigator.clipboard?.writeText(shareUrl);
    showToast('Alumni profile link copied!', 'success');
  } catch {
    showToast('Copy URL from your browser address bar to share.', 'info');
  }
}

async function loadRelatedAlumni(target) {
  const container = document.getElementById('related-alumni-list');
  if (!container) return;

  let related = await getAlumni({
    batch: target.gradYear || '',
    excludeUid: target.uid,
    limit: 4
  });
  if (related.length < 4 && (target.branch || target.industry)) {
    const extra = await getAlumni({
      branch: target.branch || '',
      industry: target.branch ? '' : (target.industry || ''),
      excludeUid: target.uid,
      limit: 6
    });
    const seen = new Set(related.map(r => r.uid));
    extra.forEach(item => {
      if (!seen.has(item.uid) && related.length < 4) {
        seen.add(item.uid);
        related.push(item);
      }
    });
  }

  if (!related.length) {
    container.innerHTML = '<p style="font-size: var(--text-xs); color: var(--color-text-secondary);">No overlapping batch or industry profiles yet.</p>';
    return;
  }

  container.innerHTML = related.map(a => {
    const fb = getFallbackAvatarDataURI(a.name || 'GIET');
    const imgSrc = safeImageURL(a.photoURL, fb);
    const sub = [a.jobTitle, a.company, a.gradYear ? `'${String(a.gradYear).slice(-2)}` : ''].filter(Boolean).join(' • ');
    return `
      <a href="profile.html?id=${encodeURIComponent(a.uid || '')}" class="related-alumnus-item">
        <img src="${escapeHTML(imgSrc)}" data-fallback="${escapeHTML(fb)}" alt="${escapeHTML(a.name)}" class="related-alumnus-avatar" loading="lazy" />
        <div>
          <div class="related-alumnus-name">${escapeHTML(a.name)}</div>
          ${sub ? `<div class="related-alumnus-role">${escapeHTML(sub)}</div>` : ''}
        </div>
      </a>
    `;
  }).join('');

  container.querySelectorAll('.related-alumnus-avatar').forEach(img => {
    img.addEventListener('error', () => {
      const fb = img.getAttribute('data-fallback');
      if (fb && img.src !== fb) img.src = fb;
    }, { once: true });
  });
}

async function loadAuthorStories(uid) {
  const wrap = document.getElementById('pub-author-stories-wrap');
  const list = document.getElementById('pub-author-stories-list');
  if (!wrap || !list) return;

  try {
    const stories = await getSubmissions('approved', uid);
    if (!stories || !stories.length) {
      wrap.style.display = 'none';
      return;
    }

    wrap.style.display = 'block';
    list.innerHTML = stories.map(s => `
      <div style="padding: var(--space-4); background: var(--color-surface); border: 1px solid var(--color-border); border-radius: var(--radius-sm); margin-bottom: var(--space-3);">
        <span class="badge badge-accent" style="margin-bottom: var(--space-2); display: inline-block;">${escapeHTML(s.category || 'Gazette Article')}</span>
        <h4 style="font-family: var(--font-heading); font-size: var(--text-base); margin-bottom: 2px;">
          <a href="news.html" style="color: inherit; text-decoration: none;">${escapeHTML(s.title)}</a>
        </h4>
        <p style="font-size: var(--text-xs); color: var(--color-text-secondary); margin-bottom: 0;">
          ${escapeHTML(s.excerpt || (s.body || '').slice(0, 110))}
        </p>
      </div>
    `).join('');
  } catch (err) {
    console.error('Error loading author stories:', err);
  }
}

/* ==========================================================================
   2. MODE B: OPTIONAL SELF-SERVICE PROFILE EDITOR
   ========================================================================== */
function initModeSwitchers() {
  const publicView = document.getElementById('public-profile-view');
  const editView = document.getElementById('edit-profile-view');
  const switchToEditBtn = document.getElementById('switch-to-edit-btn');
  const switchToPublicBtn = document.getElementById('switch-to-public-btn');

  switchToEditBtn?.addEventListener('click', () => {
    if (publicView) publicView.style.display = 'none';
    if (editView) editView.style.display = 'block';
    populateEditForm(activeAlumnus);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  switchToPublicBtn?.addEventListener('click', () => {
    if (editView) editView.style.display = 'none';
    if (publicView) publicView.style.display = 'block';
    loadPublicProfile(activeAlumnus.uid, true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
}

function addRepeaterRow(containerId, fields, values = {}) {
  const container = document.getElementById(containerId);
  if (!container) return;

  const row = document.createElement('div');
  row.className = 'repeater-item';
  row.innerHTML = fields.map(f => `
    <input type="text" class="form-control" data-key="${escapeHTML(f.key)}" placeholder="${escapeHTML(f.placeholder)}" value="${escapeHTML(values[f.key] || '')}" />
  `).join('') + `<button type="button" class="btn btn-outline btn-sm repeater-remove-btn" aria-label="Remove item">&times;</button>`;

  row.querySelector('.repeater-remove-btn')?.addEventListener('click', () => row.remove());
  container.appendChild(row);
}

function collectRepeaterRows(containerId) {
  const container = document.getElementById(containerId);
  if (!container) return [];
  const rows = [];
  container.querySelectorAll('.repeater-item').forEach(el => {
    const obj = {};
    let hasValue = false;
    el.querySelectorAll('input[data-key]').forEach(inp => {
      const val = inp.value.trim();
      obj[inp.getAttribute('data-key')] = val;
      if (val) hasValue = true;
    });
    if (hasValue) rows.push(obj);
  });
  return rows;
}

function initRepeaters() {
  document.getElementById('add-career-btn')?.addEventListener('click', () => {
    addRepeaterRow('career-repeater-list', [
      { key: 'role', placeholder: 'Role (e.g. Analyst)' },
      { key: 'company', placeholder: 'Company' },
      { key: 'period', placeholder: '2020–2023' }
    ]);
  });

  document.getElementById('add-study-btn')?.addEventListener('click', () => {
    addRepeaterRow('study-repeater-list', [
      { key: 'degree', placeholder: 'Degree / Cert' },
      { key: 'institution', placeholder: 'Institute' },
      { key: 'year', placeholder: 'Year' }
    ]);
  });
}

function populateEditForm(profile) {
  if (!profile) return;

  const setVal = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.value = val ?? '';
  };
  const setCheck = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.checked = Boolean(val);
  };

  setVal('profile-name', profile.name);
  setVal('profile-rollno', profile.rollNo);
  setVal('profile-gradyear', profile.gradYear || '');
  setVal('profile-degree', profile.degree);
  setVal('profile-branch', profile.branch);
  setVal('profile-clubs', profile.campusClubs);
  setVal('profile-headline', profile.headline);
  setVal('profile-jobtitle', profile.jobTitle);
  setVal('profile-company', profile.company);
  setVal('profile-industry', profile.industry || '');
  setVal('profile-experience', profile.experienceYears);
  setVal('profile-city', profile.city);
  setVal('profile-country', profile.country);
  setVal('profile-skills', Array.isArray(profile.skills) ? profile.skills.join(', ') : '');
  setVal('profile-achievements', Array.isArray(profile.achievements) ? profile.achievements.join(', ') : '');
  setVal('profile-bio', profile.bio);
  setVal('profile-linkedin', profile.linkedin);
  setVal('profile-github', profile.github);
  setVal('profile-website', profile.website);
  setVal('profile-twitter', profile.twitter || profile.instagram);
  setVal('profile-phone', profile.phone);
  setVal('profile-email', profile.email);
  setVal('profile-personal-email', profile.personalEmail);

  setCheck('profile-show-phone', profile.showPhone);
  setCheck('profile-show-email', profile.showEmail);
  setCheck('profile-mentor', profile.openToMentor);
  setCheck('profile-hire', profile.openToHire);
  setCheck('profile-speak', profile.openToSpeak);

  // Repeaters
  const careerList = document.getElementById('career-repeater-list');
  if (careerList) {
    careerList.innerHTML = '';
    (profile.careerHistory || []).forEach(item => {
      addRepeaterRow('career-repeater-list', [
        { key: 'role', placeholder: 'Role' },
        { key: 'company', placeholder: 'Company' },
        { key: 'period', placeholder: 'Years' }
      ], item);
    });
  }

  const studyList = document.getElementById('study-repeater-list');
  if (studyList) {
    studyList.innerHTML = '';
    (profile.higherStudies || []).forEach(item => {
      addRepeaterRow('study-repeater-list', [
        { key: 'degree', placeholder: 'Degree / Cert' },
        { key: 'institution', placeholder: 'Institute' },
        { key: 'year', placeholder: 'Year' }
      ], item);
    });
  }

  currentPhotoURL = profile.photoURL || '';
  refreshAvatarUI(profile.name, currentPhotoURL);
  updateLivePreview();
  loadMySubmissions(profile.uid);
}

function refreshAvatarUI(name, photoUrl) {
  const fallbackAvatar = getFallbackAvatarDataURI(name || 'GIET');
  const displaySrc = safeImageURL(photoUrl, fallbackAvatar);
  const avatarImg = document.getElementById('avatar-preview-img');
  const removeBtn = document.getElementById('remove-photo-btn');

  if (avatarImg) {
    avatarImg.src = displaySrc;
    avatarImg.onerror = () => { if (avatarImg.src !== fallbackAvatar) avatarImg.src = fallbackAvatar; };
  }
  if (removeBtn) {
    removeBtn.style.display = photoUrl ? 'inline-flex' : 'none';
  }
}

function initFormListeners() {
  const form = document.getElementById('profile-form');
  if (!form) return;

  [
    'profile-name', 'profile-jobtitle', 'profile-company', 'profile-headline',
    'profile-gradyear', 'profile-degree', 'profile-branch', 'profile-city', 'profile-country'
  ].forEach(id => {
    document.getElementById(id)?.addEventListener('input', updateLivePreview);
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const saveBtn = document.getElementById('save-profile-btn');
    if (!saveBtn || !activeAlumnus) return;

    const val = (id) => document.getElementById(id)?.value.trim() || '';
    const checked = (id) => Boolean(document.getElementById(id)?.checked);

    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving Profile...';

    try {
      const updatedProfile = {
        name: val('profile-name') || activeAlumnus.name,
        gradYear: val('profile-gradyear') ? parseInt(val('profile-gradyear'), 10) : null,
        degree: val('profile-degree'),
        branch: val('profile-branch'),
        campusClubs: val('profile-clubs'),
        headline: val('profile-headline'),
        jobTitle: val('profile-jobtitle'),
        company: val('profile-company'),
        industry: val('profile-industry'),
        experienceYears: val('profile-experience'),
        city: val('profile-city'),
        country: val('profile-country'),
        skills: val('profile-skills').split(',').map(s => s.trim()).filter(Boolean),
        achievements: val('profile-achievements').split(',').map(s => s.trim()).filter(Boolean),
        bio: val('profile-bio'),
        careerHistory: collectRepeaterRows('career-repeater-list'),
        higherStudies: collectRepeaterRows('study-repeater-list'),
        openToMentor: checked('profile-mentor'),
        openToHire: checked('profile-hire'),
        openToSpeak: checked('profile-speak'),
        linkedin: safeExternalURL(val('profile-linkedin'), ''),
        github: safeExternalURL(val('profile-github'), ''),
        website: safeExternalURL(val('profile-website'), ''),
        twitter: safeExternalURL(val('profile-twitter'), ''),
        phone: val('profile-phone'),
        personalEmail: val('profile-personal-email'),
        showPhone: checked('profile-show-phone'),
        showEmail: checked('profile-show-email'),
        photoURL: currentPhotoURL
      };

      const saved = await saveAlumniProfile(activeAlumnus.uid, updatedProfile);
      activeAlumnus = saved || { ...activeAlumnus, ...updatedProfile };

      if (currentLoggedUser && currentLoggedUser.uid === activeAlumnus.uid) {
        syncCachedUser(activeAlumnus);
      }

      showToast('Profile saved and live in Directory!', 'success');
      setTimeout(() => {
        document.getElementById('switch-to-public-btn')?.click();
      }, 500);
    } catch (err) {
      console.error(err);
      showToast('Error saving profile: ' + err.message, 'danger');
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = 'Save Profile & Update Directory';
    }
  });
}

function updateLivePreview() {
  const val = (id) => document.getElementById(id)?.value.trim() || '';
  const name = val('profile-name') || 'Your Name';
  const jobTitle = val('profile-jobtitle');
  const company = val('profile-company');
  const headline = val('profile-headline');
  const gradYear = val('profile-gradyear');
  const degreeBadge = formatAcademicCredential({
    degree: val('profile-degree'),
    branch: val('profile-branch'),
    rollNo: val('profile-rollno')
  }).badge || 'GIET ALUMNI';
  const city = val('profile-city');
  const country = val('profile-country');

  const previewName = document.getElementById('preview-name');
  const previewDegree = document.getElementById('preview-degree');
  const previewYear = document.getElementById('preview-year');
  const previewRole = document.getElementById('preview-role');
  const previewLocation = document.getElementById('preview-location');
  const previewAvatar = document.getElementById('preview-avatar');

  if (previewName) previewName.textContent = name;
  if (previewDegree) previewDegree.textContent = degreeBadge;
  if (previewYear) {
    previewYear.textContent = gradYear ? `· '${String(gradYear).slice(-2)}` : '';
    previewYear.style.display = gradYear ? 'inline' : 'none';
  }

  const roleText = (jobTitle && company)
    ? `${jobTitle} · ${company}`
    : (jobTitle || company || headline || '');
  if (previewRole) {
    previewRole.textContent = roleText;
    previewRole.style.display = roleText ? 'block' : 'none';
  }

  const loc = [city, country].filter(Boolean)[0] || '';
  if (previewLocation) {
    previewLocation.textContent = loc;
  }

  if (previewAvatar) {
    const fb = getFallbackAvatarDataURI(name);
    previewAvatar.src = safeImageURL(currentPhotoURL, fb);
    previewAvatar.onerror = () => { if (previewAvatar.src !== fb) previewAvatar.src = fb; };
  }
}

function initPhotoUpload() {
  const fileInput = document.getElementById('avatar-file-input');
  const uploadBtn = document.getElementById('upload-photo-btn');
  const removeBtn = document.getElementById('remove-photo-btn');

  uploadBtn?.addEventListener('click', () => fileInput?.click());

  removeBtn?.addEventListener('click', () => {
    currentPhotoURL = '';
    refreshAvatarUI(document.getElementById('profile-name')?.value, '');
    updateLivePreview();
    showToast('Profile picture cleared. Click Save Profile to apply.', 'info');
  });

  fileInput?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file || !activeAlumnus) return;

    if (!file.type.startsWith('image/')) {
      showToast('Please select a valid image file (WebP, JPG, or PNG).', 'danger');
      fileInput.value = '';
      return;
    }

    if (file.size > 4 * 1024 * 1024) {
      showToast('Please choose an image under 4 MB.', 'danger');
      fileInput.value = '';
      return;
    }

    try {
      uploadBtn.disabled = true;
      uploadBtn.textContent = 'Uploading Photo...';
      const uploadedURL = await uploadProfilePhoto(activeAlumnus.uid, file, 'alumni');
      currentPhotoURL = uploadedURL;

      refreshAvatarUI(document.getElementById('profile-name')?.value, currentPhotoURL);
      updateLivePreview();
      showToast('Profile picture uploaded! Remember to click Save Profile.', 'success');
    } catch (err) {
      showToast('Photo upload failed: ' + err.message, 'danger');
    } finally {
      uploadBtn.disabled = false;
      uploadBtn.textContent = 'Add Profile Picture';
      fileInput.value = '';
    }
  });
}

function initPasswordForm() {
  const form = document.getElementById('change-password-form');
  if (!form) return;

  const curEl = document.getElementById('pwd-current');
  const newEl = document.getElementById('pwd-new');
  const confirmEl = document.getElementById('pwd-confirm');
  const alertEl = document.getElementById('pwd-change-alert');
  const btn = document.getElementById('change-password-btn');

  const showPwdAlert = (msg, type = 'error') => {
    if (!alertEl) return;
    if (!msg) {
      alertEl.className = 'profile-pwd-alert';
      alertEl.textContent = '';
      return;
    }
    alertEl.className = `profile-pwd-alert show is-${type}`;
    alertEl.textContent = msg;
  };

  const refreshStrength = bindPasswordStrengthWidget({
    input: newEl,
    confirmInput: confirmEl,
    container: document.getElementById('profile-pwd-meter'),
    matchHintEl: document.getElementById('profile-pwd-match'),
    getContext: () => ({
      alumniId: activeAlumnus?.rollNo || currentLoggedUser?.rollNo || '',
      email: activeAlumnus?.email || currentLoggedUser?.email || ''
    })
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const curPwd = curEl?.value || '';
    const newPwd = newEl?.value || '';
    const confirmPwd = confirmEl?.value || '';

    [curEl, newEl, confirmEl].forEach(el => el?.removeAttribute('aria-invalid'));
    showPwdAlert('');

    if (!curPwd) {
      curEl?.setAttribute('aria-invalid', 'true');
      showPwdAlert('Please enter your current password.', 'error');
      curEl?.focus();
      return;
    }

    if (newPwd === curPwd) {
      newEl?.setAttribute('aria-invalid', 'true');
      showPwdAlert('Choose a new password different from your current password.', 'error');
      newEl?.focus();
      return;
    }

    const policy = evaluatePasswordPolicy(newPwd, {
      confirmPassword: confirmPwd,
      alumniId: activeAlumnus?.rollNo || currentLoggedUser?.rollNo || '',
      email: activeAlumnus?.email || currentLoggedUser?.email || ''
    });
    if (!policy.valid) {
      if (newPwd !== confirmPwd && confirmEl) {
        confirmEl.setAttribute('aria-invalid', 'true');
        confirmEl.focus();
      } else if (newEl) {
        newEl.setAttribute('aria-invalid', 'true');
        newEl.focus();
      }
      showPwdAlert(policy.error, 'error');
      return;
    }

    try {
      btn.disabled = true;
      btn.textContent = 'Updating...';
      const data = await changePassword(curPwd, newPwd, confirmPwd);
      form.reset();
      refreshStrength();
      const okMsg = data?.message || 'Login password updated successfully!';
      showPwdAlert(okMsg, 'success');
      showToast(okMsg, 'success');
    } catch (err) {
      const errMsg = err.message || 'Unable to update password.';
      showPwdAlert(errMsg, 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Update Password';
    }
  });
}

async function loadMySubmissions(uid) {
  const list = document.getElementById('my-submissions-list');
  if (!list) return;

  try {
    const submissions = await getSubmissions(null, uid);
    if (!submissions || !submissions.length) {
      list.innerHTML = `
        <div class="empty-state" style="padding: var(--space-8);">
          <p class="empty-text">You have not submitted any Gazette stories yet.</p>
          <a href="news.html#submit" class="btn btn-primary btn-sm">Submit an Article</a>
        </div>
      `;
      return;
    }

    list.innerHTML = submissions.map(s => {
      const statusClass = s.status === 'approved' ? 'badge-success' : s.status === 'rejected' ? 'badge-danger' : 'badge-warning';
      return `
        <div class="submission-item">
          <div>
            <h4 style="font-size: var(--text-sm); font-weight: var(--font-bold); color: var(--color-primary); margin-bottom: 2px;">${escapeHTML(s.title)}</h4>
            <span style="font-size: var(--text-xs); color: var(--color-text-muted);">${escapeHTML(s.category)} &bull; ${new Date(s.createdAt).toLocaleDateString()}</span>
          </div>
          <span class="badge ${statusClass}" style="text-transform: capitalize;">${escapeHTML(s.status)}</span>
        </div>
      `;
    }).join('');
  } catch (err) {
    console.error('Error loading submissions:', err);
  }
}
