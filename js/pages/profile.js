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
  EXTRA_FIELD_LABELS,
  EXTRA_FIELD_DEFS,
  normalizeVisibilityMap,
  computeProfileCompletion
} from '../../lib/profile-fields.mjs';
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
let currentVisibility = normalizeVisibilityMap({}, false, false);
let pendingEditRedirect = false;

function isFieldVisibleForOwnerPreview(alumnus, key) {
  return Boolean(alumnus?.visibility?.[key] === false);
}

function hiddenBadgeHtml(alumnus, isOwner, key) {
  if (isOwner && isFieldVisibleForOwnerPreview(alumnus, key)) {
    return ' <span class="pub-hidden-note">Hidden from others</span>';
  }
  return '';
}

function openEditMode() {
  const publicView = document.getElementById('public-profile-view');
  const editView = document.getElementById('edit-profile-view');
  if (!activeAlumnus) return;
  if (publicView) publicView.style.display = 'none';
  if (editView) editView.style.display = 'block';
  populateEditForm(activeAlumnus);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

document.addEventListener('DOMContentLoaded', () => {
  const urlParams = new URLSearchParams(window.location.search);
  const targetId = urlParams.get('id') || urlParams.get('uid');
  pendingEditRedirect = urlParams.get('edit') === '1';

  initModeSwitchers();
  initVisibilityToggles();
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

    if (
      pendingEditRedirect &&
      user &&
      !user.isSystemAccount &&
      activeAlumnus &&
      activeAlumnus.uid === user.uid
    ) {
      pendingEditRedirect = false;
      openEditMode();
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

function renderOwnerCompletionBanner(alumnus, isOwner) {
  const card = document.getElementById('owner-completion-card');
  if (!card) return;
  if (!isOwner || !alumnus) {
    card.style.display = 'none';
    return;
  }

  const stats = computeProfileCompletion(alumnus);
  card.style.display = 'block';

  const titleEl = document.getElementById('owner-completion-title');
  const fillEl = document.getElementById('owner-completion-fill');
  const statsEl = document.getElementById('owner-completion-stats');
  const chipsEl = document.getElementById('owner-missing-chips');

  if (titleEl) {
    titleEl.textContent = stats.percentage >= 85
      ? 'Your alumni profile looks comprehensive'
      : 'Complete your alumni profile & choose what others see';
  }
  if (fillEl) {
    fillEl.style.width = `${stats.percentage}%`;
  }
  if (statsEl) {
    statsEl.textContent = `${stats.completedCount} of ${stats.totalCount} details added (${stats.percentage}%)`;
  }
  if (chipsEl) {
    chipsEl.innerHTML = stats.missingTop
      .slice(0, 4)
      .map(m => `<span class="owner-missing-chip">+ ${escapeHTML(m.label)}</span>`)
      .join('');
  }
}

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

    const isOwner = Boolean(currentLoggedUser && currentLoggedUser.uid === activeAlumnus.uid);
    const extra = (activeAlumnus.extra && typeof activeAlumnus.extra === 'object') ? activeAlumnus.extra : {};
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

    if (badgeRow) {
      const badges = [];
      if (extra.careerStatus) {
        badges.push(`<span class="badge badge-subtle">${escapeHTML(extra.careerStatus)}${hiddenBadgeHtml(activeAlumnus, isOwner, 'careerStatus')}</span>`);
      }
      if (activeAlumnus.industry) {
        badges.push(`<span class="badge badge-accent">${escapeHTML(activeAlumnus.industry)}${hiddenBadgeHtml(activeAlumnus, isOwner, 'industry')}</span>`);
      }
      if (activeAlumnus.batchLabel || activeAlumnus.gradYear) {
        const bText = activeAlumnus.gradYear ? `Class of ${activeAlumnus.gradYear}` : `Batch ${activeAlumnus.batchLabel}`;
        badges.push(`<span class="badge badge-subtle">${escapeHTML(bText)}${hiddenBadgeHtml(activeAlumnus, isOwner, 'gradYear')}</span>`);
      }
      if (activeAlumnus.openToMentor) badges.push('<span class="badge badge-success">Open to Mentor</span>');
      if (activeAlumnus.openToHire) badges.push('<span class="badge badge-success">Hiring / Referrals</span>');
      if (activeAlumnus.openToSpeak) badges.push('<span class="badge badge-success">Guest Speaker</span>');
      badgeRow.innerHTML = badges.join('');
      badgeRow.style.display = badges.length ? 'flex' : 'none';
    }

    if (headlineEl) {
      const roleHiddenNote = (!activeAlumnus.headline && isOwner && (isFieldVisibleForOwnerPreview(activeAlumnus, 'jobTitle') || isFieldVisibleForOwnerPreview(activeAlumnus, 'company')))
        ? ' <span class="pub-hidden-note">Hidden from others</span>'
        : '';
      const line = activeAlumnus.headline
        ? `${escapeHTML(activeAlumnus.headline)}${hiddenBadgeHtml(activeAlumnus, isOwner, 'headline')}`
        : `${formatRoleCompanyHtml(activeAlumnus.jobTitle, activeAlumnus.company, true)}${roleHiddenNote}`;
      if (line) {
        headlineEl.innerHTML = line;
        headlineEl.style.display = 'block';
      } else {
        headlineEl.style.display = 'none';
      }
    }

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
      if (extra.workMode) {
        metaItems.push(`<span class="profile-meta-item">${escapeHTML(extra.workMode)}</span>`);
      }
      metaTagsEl.innerHTML = metaItems.join('');
      metaTagsEl.style.display = metaItems.length ? 'flex' : 'none';
    }

    if (actionsBar) {
      const btns = [];
      const li = safeExternalURL(activeAlumnus.linkedin, '');
      const gh = safeExternalURL(activeAlumnus.github, '');
      const web = safeExternalURL(activeAlumnus.website, '');
      const tw = safeExternalURL(activeAlumnus.twitter, '');
      const ig = safeExternalURL(activeAlumnus.instagram, '');

      if (li) btns.push(`<a href="${escapeHTML(li)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm">LinkedIn &rarr;</a>`);
      if (gh) btns.push(`<a href="${escapeHTML(gh)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-sm">GitHub &rarr;</a>`);
      if (web) btns.push(`<a href="${escapeHTML(web)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-sm">Website &rarr;</a>`);
      if (tw) btns.push(`<a href="${escapeHTML(tw)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-sm">X &rarr;</a>`);
      if (ig) btns.push(`<a href="${escapeHTML(ig)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-sm">Instagram &rarr;</a>`);

      btns.push('<button type="button" id="pub-share-profile-btn" class="btn btn-outline btn-sm">Share Profile</button>');
      btns.push('<a href="directory.html" class="btn btn-outline btn-sm">Directory &rarr;</a>');
      actionsBar.innerHTML = btns.join('');

      document.getElementById('pub-share-profile-btn')?.addEventListener('click', handleShareProfile);
    }

    renderOwnerCompletionBanner(activeAlumnus, isOwner);

    const bioWrap = document.getElementById('pub-bio-wrap');
    const bioEl = document.getElementById('pub-bio');
    if (bioWrap && bioEl) {
      if (activeAlumnus.bio) {
        bioEl.innerHTML = `"${escapeHTML(activeAlumnus.bio)}"${hiddenBadgeHtml(activeAlumnus, isOwner, 'bio')}`;
        bioWrap.style.display = 'block';
      } else {
        bioWrap.style.display = 'none';
      }
    }

    const memWrap = document.getElementById('pub-memory-wrap');
    const memEl = document.getElementById('pub-campus-memory');
    if (memWrap && memEl) {
      if (extra.campusMemory) {
        memEl.innerHTML = `${escapeHTML(extra.campusMemory)}${hiddenBadgeHtml(activeAlumnus, isOwner, 'campusMemory')}`;
        memWrap.style.display = 'block';
      } else {
        memWrap.style.display = 'none';
      }
    }

    const skillsWrap = document.getElementById('pub-skills-wrap');
    const skillsList = document.getElementById('pub-skills-list');
    const langWrap = document.getElementById('pub-languages-wrap');
    const langList = document.getElementById('pub-languages-list');
    if (skillsWrap && skillsList) {
      const hasSkills = Array.isArray(activeAlumnus.skills) && activeAlumnus.skills.length > 0;
      const langItems = extra.languages ? String(extra.languages).split(',').map(v => v.trim()).filter(Boolean) : [];
      const hasLangs = langItems.length > 0;

      if (hasSkills) {
        skillsList.innerHTML = activeAlumnus.skills
          .map(s => `<span class="profile-skill-chip">${escapeHTML(s)}</span>`)
          .join('') + hiddenBadgeHtml(activeAlumnus, isOwner, 'skills');
        skillsList.style.display = 'flex';
      } else {
        skillsList.innerHTML = '';
        skillsList.style.display = 'none';
      }

      if (langWrap && langList) {
        if (hasLangs) {
          langList.innerHTML = langItems
            .map(l => `<span class="profile-skill-chip">${escapeHTML(l)}</span>`)
            .join('') + hiddenBadgeHtml(activeAlumnus, isOwner, 'languages');
          langWrap.style.display = 'block';
        } else {
          langWrap.style.display = 'none';
        }
      }

      skillsWrap.style.display = (hasSkills || hasLangs) ? 'block' : 'none';
    }

    const mentorWrap = document.getElementById('pub-mentorship-wrap');
    const mentorEl = document.getElementById('pub-mentorship-text');
    if (mentorWrap && mentorEl) {
      if (extra.mentorshipTopics) {
        mentorEl.innerHTML = `${escapeHTML(extra.mentorshipTopics)}${hiddenBadgeHtml(activeAlumnus, isOwner, 'mentorshipTopics')}`;
        mentorWrap.style.display = 'block';
      } else {
        mentorWrap.style.display = 'none';
      }
    }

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

    renderConditionalTimeline(activeAlumnus, isOwner);
    renderInstitutionalRecord(activeAlumnus, isOwner);
    renderContactCard(activeAlumnus, isOwner);

    const ownerActions = document.getElementById('owner-toggle-actions');
    if (ownerActions) {
      if (currentLoggedUser && currentLoggedUser.uid === activeAlumnus.uid) {
        ownerActions.style.display = 'block';
      } else {
        ownerActions.style.display = 'none';
      }
    }

    await loadAuthorStories(activeAlumnus.uid);
  } catch (err) {
    console.error('Error loading public profile:', err);
  }
}

function renderConditionalTimeline(a, isOwner = false) {
  const wrap = document.getElementById('pub-timeline-wrap');
  const list = document.getElementById('pub-timeline-list');
  if (!wrap || !list) return;

  const extra = (a.extra && typeof a.extra === 'object') ? a.extra : {};
  const steps = [];

  if (a.jobTitle || a.company) {
    steps.push({
      date: extra.workMode ? `Current Role · ${extra.workMode}` : 'Current Role',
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
  if (gietEdu || a.gradYear || a.batchLabel || extra.campusSchool || extra.admissionYear || extra.sectionGroup || a.campusClubs) {
    const yrRange = extra.admissionYear && a.gradYear
      ? `${extra.admissionYear} – ${a.gradYear}`
      : (a.gradYear ? `Class of ${a.gradYear}` : (a.batchLabel ? `Batch ${a.batchLabel}` : 'GIET University'));
    steps.push({
      date: yrRange,
      title: gietEdu || extra.campusSchool || 'GIET University Graduate',
      desc: [
        extra.campusSchool || 'GIET University, Gunupur',
        extra.sectionGroup ? `Section ${extra.sectionGroup}` : '',
        a.campusClubs ? `Activities: ${a.campusClubs}` : ''
      ].filter(Boolean).join(' • ')
    });
  }

  if (extra.finalYearProject) {
    steps.push({
      date: 'Final Year Project / Thesis',
      title: extra.finalYearProject,
      desc: hiddenBadgeHtml(a, isOwner, 'finalYearProject') ? 'Hidden from others' : ''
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

function formatDisplayLocation(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  if (raw !== raw.toUpperCase()) return raw;
  const keepUpper = new Set(['USA', 'UK', 'UAE', 'NCR', 'AP', 'UP', 'MP', 'HP']);
  return raw.split(/\s+/).map(part => {
    const clean = part.replace(/,$/, '');
    if (keepUpper.has(clean)) return part;
    return part.charAt(0).toUpperCase() + part.slice(1).toLowerCase();
  }).join(' ');
}

function formatFriendlyLink(href) {
  try {
    const url = new URL(href);
    const host = url.hostname.replace(/^www\./i, '');
    const path = url.pathname && url.pathname !== '/' ? url.pathname.replace(/\/$/, '') : '';
    const combined = `${host}${path}`;
    return combined.length > 36 ? `${combined.slice(0, 33)}...` : combined;
  } catch {
    return String(href || '').replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '');
  }
}

function renderInstitutionalRecord(a, isOwner = false) {
  const list = document.getElementById('pub-record-details');
  if (!list) return;

  const canSeeAlumniId = Boolean(currentLoggedUser && (currentLoggedUser.uid === a.uid || currentLoggedUser.isAdmin));
  const extra = (a.extra && typeof a.extra === 'object') ? a.extra : {};
  const rows = [];
  const acadRecord = formatAcademicCredential(a);

  if (canSeeAlumniId && a.rollNo) {
    rows.push({
      label: 'Alumni ID (Private)',
      html: `<code class="record-id-code">${escapeHTML(a.rollNo)}</code>`
    });
  }
  if (extra.careerStatus) rows.push({ label: 'Current Status', html: `<strong>${escapeHTML(extra.careerStatus)}${hiddenBadgeHtml(a, isOwner, 'careerStatus')}</strong>` });
  if (a.gradYear || a.batchLabel) rows.push({ label: 'Batch / Class', html: `<strong>${escapeHTML(a.gradYear ? `Class of ${a.gradYear}` : a.batchLabel)}${hiddenBadgeHtml(a, isOwner, 'gradYear')}</strong>` });
  if (extra.admissionYear) rows.push({ label: 'Admission Year', html: `<strong>${escapeHTML(extra.admissionYear)}${hiddenBadgeHtml(a, isOwner, 'admissionYear')}</strong>` });
  if (acadRecord.programme) rows.push({ label: 'Programme', html: `<strong>${escapeHTML(acadRecord.programme)}${hiddenBadgeHtml(a, isOwner, 'degree')}</strong>` });
  if (acadRecord.course) rows.push({ label: 'Course / Branch', html: `<strong>${escapeHTML(acadRecord.course)}${hiddenBadgeHtml(a, isOwner, 'branch')}</strong>` });
  if (extra.campusSchool) rows.push({ label: 'School / Institute', html: `<strong>${escapeHTML(extra.campusSchool)}${hiddenBadgeHtml(a, isOwner, 'campusSchool')}</strong>` });
  if (extra.sectionGroup) rows.push({ label: 'Section / Group', html: `<strong>${escapeHTML(extra.sectionGroup)}${hiddenBadgeHtml(a, isOwner, 'sectionGroup')}</strong>` });
  if (extra.hostel) rows.push({ label: 'Hostel / Residence', html: `<strong>${escapeHTML(extra.hostel)}${hiddenBadgeHtml(a, isOwner, 'hostel')}</strong>` });
  if (a.campusClubs) rows.push({ label: 'Clubs & Societies', html: `<strong>${escapeHTML(a.campusClubs)}${hiddenBadgeHtml(a, isOwner, 'campusClubs')}</strong>` });
  if (extra.workMode) rows.push({ label: 'Work Mode', html: `<strong>${escapeHTML(extra.workMode)}${hiddenBadgeHtml(a, isOwner, 'workMode')}</strong>` });
  if (a.city) rows.push({ label: 'City Hub', html: `<strong>${escapeHTML(formatDisplayLocation(a.city.split(',')[0]))}${hiddenBadgeHtml(a, isOwner, 'city')}</strong>` });
  if (extra.hometown) rows.push({ label: 'Hometown', html: `<strong>${escapeHTML(extra.hometown)}${hiddenBadgeHtml(a, isOwner, 'hometown')}</strong>` });

  rows.push({
    label: 'Status',
    html: `<span class="record-status-pill ${a.verified ? 'is-verified' : 'is-member'}">${a.verified ? 'Verified Alumnus' : 'Registered Member'}</span>`
  });

  const shownExtraKeys = new Set(['careerStatus', 'admissionYear', 'campusSchool', 'sectionGroup', 'hostel', 'workMode', 'hometown', 'finalYearProject', 'campusMemory', 'languages', 'mentorshipTopics']);
  Object.entries(extra).forEach(([k, v]) => {
    if (!shownExtraKeys.has(k) && v && !/password|hash|secret/i.test(k)) {
      rows.push({ label: EXTRA_FIELD_LABELS[k] || k, html: `<strong>${escapeHTML(String(v))}</strong>` });
    }
  });

  list.innerHTML = rows.map(row => `
    <div class="record-detail-row">
      <span>${escapeHTML(row.label)}</span>
      ${row.html}
    </div>
  `).join('');
}

function renderContactCard(a, isOwner = false) {
  const card = document.getElementById('pub-contact-card');
  const list = document.getElementById('pub-contact-list');
  if (!card || !list) return;

  const rows = [];
  const emailToShow = a.personalEmail || a.email;
  if (emailToShow && (a.showEmail || isOwner)) {
    rows.push(`
      <div class="profile-contact-row">
        <span>Email${a.showEmail ? '' : ' (Hidden from others)'}</span>
        <a href="mailto:${escapeHTML(emailToShow)}" class="profile-contact-link">${escapeHTML(emailToShow)}</a>
      </div>
    `);
  }
  if (a.phone && (a.showPhone || isOwner)) {
    rows.push(`
      <div class="profile-contact-row">
        <span>Phone / WhatsApp${a.showPhone ? '' : ' (Hidden from others)'}</span>
        <strong>${escapeHTML(a.phone)}</strong>
      </div>
    `);
  }
  const links = [
    ['LinkedIn', safeExternalURL(a.linkedin, ''), 'linkedin'],
    ['GitHub', safeExternalURL(a.github, ''), 'github'],
    ['Website', safeExternalURL(a.website, ''), 'website'],
    ['X (Twitter)', safeExternalURL(a.twitter, ''), 'social'],
    ['Instagram', safeExternalURL(a.instagram, ''), 'instagram']
  ];
  links.forEach(([label, href, visKey]) => {
    if (href) {
      const hiddenNote = (isOwner && isFieldVisibleForOwnerPreview(a, visKey)) ? ' (Hidden)' : '';
      rows.push(`
        <div class="profile-contact-row">
          <span>${escapeHTML(label)}${escapeHTML(hiddenNote)}</span>
          <a href="${escapeHTML(href)}" target="_blank" rel="noopener noreferrer" class="profile-contact-link" title="${escapeHTML(href)}">${escapeHTML(formatFriendlyLink(href))} &#8599;</a>
        </div>
      `);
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
      <a href="news.html" class="profile-author-story-card">
        <span class="badge badge-accent">${escapeHTML(s.category || 'Gazette Article')}</span>
        <h4>${escapeHTML(s.title)}</h4>
        <p>${escapeHTML(s.excerpt || (s.body || '').slice(0, 120))}</p>
      </a>
    `).join('');
  } catch (err) {
    console.error('Error loading author stories:', err);
  }
}

function initModeSwitchers() {
  const publicView = document.getElementById('public-profile-view');
  const editView = document.getElementById('edit-profile-view');
  const switchToEditBtn = document.getElementById('switch-to-edit-btn');
  const completeBannerBtn = document.getElementById('complete-profile-banner-btn');
  const switchToPublicBtn = document.getElementById('switch-to-public-btn');

  switchToEditBtn?.addEventListener('click', openEditMode);
  completeBannerBtn?.addEventListener('click', openEditMode);

  switchToPublicBtn?.addEventListener('click', () => {
    if (editView) editView.style.display = 'none';
    if (publicView) publicView.style.display = 'block';
    loadPublicProfile(activeAlumnus.uid, true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
}

function syncVisibilityButtonsUI() {
  document.querySelectorAll('.vis-toggle-btn[data-vis-key]').forEach(btn => {
    const key = btn.getAttribute('data-vis-key');
    if (!key) return;
    const isVisible = currentVisibility[key] !== false;
    btn.classList.toggle('is-hidden', !isVisible);
    btn.setAttribute('aria-pressed', isVisible ? 'true' : 'false');
    const textEl = btn.querySelector('.vis-text');
    if (textEl) textEl.textContent = isVisible ? 'Show' : 'Hidden';
    btn.title = isVisible ? 'Visible to other alumni — click to hide' : 'Hidden from other alumni — click to show';
  });
}

function initVisibilityToggles() {
  document.querySelectorAll('.vis-toggle-btn[data-vis-key]').forEach(btn => {
    btn.addEventListener('click', () => {
      const key = btn.getAttribute('data-vis-key');
      if (!key) return;
      const curVal = currentVisibility[key] !== false;
      currentVisibility[key] = !curVal;
      syncVisibilityButtonsUI();
      updateLivePreview();
    });
  });

  document.getElementById('vis-show-all-btn')?.addEventListener('click', () => {
    Object.keys(currentVisibility).forEach(k => {
      if (k !== 'phone' && k !== 'email') currentVisibility[k] = true;
    });
    syncVisibilityButtonsUI();
    updateLivePreview();
    showToast('All non-contact profile fields set to Show. Save to apply.', 'info');
  });

  document.getElementById('vis-hide-contact-btn')?.addEventListener('click', () => {
    currentVisibility.phone = false;
    currentVisibility.email = false;
    syncVisibilityButtonsUI();
    showToast('Phone and email set to Hidden. Save to apply.', 'info');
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

  row.querySelector('.repeater-remove-btn')?.addEventListener('click', () => {
    row.remove();
    updateEditorCompletion();
  });
  row.querySelectorAll('input').forEach(inp => inp.addEventListener('input', updateEditorCompletion));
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
    updateEditorCompletion();
  });

  document.getElementById('add-study-btn')?.addEventListener('click', () => {
    addRepeaterRow('study-repeater-list', [
      { key: 'degree', placeholder: 'Degree / Cert' },
      { key: 'institution', placeholder: 'Institute' },
      { key: 'year', placeholder: 'Year' }
    ]);
    updateEditorCompletion();
  });
}

function readEditorFormPayload() {
  const val = (id) => document.getElementById(id)?.value.trim() || '';
  const checked = (id) => Boolean(document.getElementById(id)?.checked);

  const extra = {};
  const extraInputMap = {
    careerStatus: 'profile-career-status',
    workMode: 'profile-work-mode',
    admissionYear: 'profile-admission-year',
    campusSchool: 'profile-campus-school',
    sectionGroup: 'profile-section-group',
    hostel: 'profile-hostel',
    finalYearProject: 'profile-final-project',
    campusMemory: 'profile-campus-memory',
    hometown: 'profile-hometown',
    languages: 'profile-languages',
    mentorshipTopics: 'profile-mentorship-topics'
  };
  for (const def of EXTRA_FIELD_DEFS) {
    const domId = extraInputMap[def.key];
    extra[def.key] = domId ? val(domId) : '';
  }

  return {
    name: val('profile-name') || activeAlumnus?.name || '',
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
    instagram: safeExternalURL(val('profile-instagram'), ''),
    phone: val('profile-phone'),
    email: val('profile-email'),
    personalEmail: val('profile-personal-email'),
    showPhone: Boolean(currentVisibility.phone),
    showEmail: Boolean(currentVisibility.email),
    photoURL: currentPhotoURL,
    extra,
    visibility: { ...currentVisibility }
  };
}

function updateEditorCompletion() {
  const draft = readEditorFormPayload();
  const stats = computeProfileCompletion(draft);
  const labelEl = document.getElementById('editor-completion-label');
  const fillEl = document.getElementById('editor-completion-fill');
  if (labelEl) {
    labelEl.textContent = `${stats.completedCount} of ${stats.totalCount} details added (${stats.percentage}%)`;
  }
  if (fillEl) {
    fillEl.style.width = `${stats.percentage}%`;
  }
}

function populateEditForm(profile) {
  if (!profile) return;

  const extra = (profile.extra && typeof profile.extra === 'object') ? profile.extra : {};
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
  setVal('profile-admission-year', extra.admissionYear || '');
  setVal('profile-campus-school', extra.campusSchool || '');
  setVal('profile-section-group', extra.sectionGroup || '');
  setVal('profile-hostel', extra.hostel || '');
  setVal('profile-final-project', extra.finalYearProject || '');
  setVal('profile-campus-memory', extra.campusMemory || '');
  setVal('profile-career-status', extra.careerStatus || '');
  setVal('profile-work-mode', extra.workMode || '');
  setVal('profile-headline', profile.headline);
  setVal('profile-jobtitle', profile.jobTitle);
  setVal('profile-company', profile.company);
  setVal('profile-industry', profile.industry || '');
  setVal('profile-experience', profile.experienceYears);
  setVal('profile-city', profile.city);
  setVal('profile-country', profile.country);
  setVal('profile-hometown', extra.hometown || '');
  setVal('profile-languages', extra.languages || '');
  setVal('profile-skills', Array.isArray(profile.skills) ? profile.skills.join(', ') : '');
  setVal('profile-achievements', Array.isArray(profile.achievements) ? profile.achievements.join(', ') : '');
  setVal('profile-bio', profile.bio);
  setVal('profile-mentorship-topics', extra.mentorshipTopics || '');
  setVal('profile-linkedin', profile.linkedin);
  setVal('profile-github', profile.github);
  setVal('profile-website', profile.website);
  setVal('profile-twitter', profile.twitter);
  setVal('profile-instagram', profile.instagram);
  setVal('profile-phone', profile.phone);
  setVal('profile-email', profile.email);
  setVal('profile-personal-email', profile.personalEmail);

  setCheck('profile-mentor', profile.openToMentor);
  setCheck('profile-hire', profile.openToHire);
  setCheck('profile-speak', profile.openToSpeak);

  currentVisibility = normalizeVisibilityMap(profile.visibility || {}, profile.showPhone, profile.showEmail);
  syncVisibilityButtonsUI();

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
  updateEditorCompletion();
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

  form.querySelectorAll('input, select, textarea').forEach(el => {
    const evt = el.tagName === 'SELECT' || el.type === 'checkbox' ? 'change' : 'input';
    el.addEventListener(evt, () => {
      updateLivePreview();
      updateEditorCompletion();
    });
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const saveBtn = document.getElementById('save-profile-btn');
    if (!saveBtn || !activeAlumnus) return;

    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving Profile...';

    try {
      const updatedProfile = readEditorFormPayload();
      const saved = await saveAlumniProfile(activeAlumnus.uid, updatedProfile);
      activeAlumnus = saved || { ...activeAlumnus, ...updatedProfile };

      if (currentLoggedUser && currentLoggedUser.uid === activeAlumnus.uid) {
        syncCachedUser(activeAlumnus);
      }

      showToast('Profile and visibility settings saved!', 'success');
      setTimeout(() => {
        document.getElementById('switch-to-public-btn')?.click();
      }, 450);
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
  const vis = currentVisibility;

  const jobTitle = vis.jobTitle !== false ? val('profile-jobtitle') : '';
  const company = vis.company !== false ? val('profile-company') : '';
  const headline = vis.headline !== false ? val('profile-headline') : '';
  const gradYear = vis.gradYear !== false ? val('profile-gradyear') : '';
  const degreeBadge = formatAcademicCredential({
    degree: vis.degree !== false ? val('profile-degree') : '',
    branch: vis.branch !== false ? val('profile-branch') : '',
    rollNo: (vis.degree !== false && vis.branch !== false) ? val('profile-rollno') : ''
  }).badge || 'GIET ALUMNI';
  const city = vis.city !== false ? val('profile-city') : '';
  const country = vis.country !== false ? val('profile-country') : '';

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
    const visiblePhoto = vis.photoURL !== false ? currentPhotoURL : '';
    previewAvatar.src = safeImageURL(visiblePhoto, fb);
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
    updateEditorCompletion();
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
      updateEditorCompletion();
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
