/**
 * ==========================================================================
 * PAGE LOGIC: ALUMNI PROFILE (profile.html)
 * Dual-Mode Engine:
 * 1. Public Editorial Profile Feature View (?id=alumni-xxx)
 * 2. Authenticated Self-Service Record Editor & Photo Uploader
 * ==========================================================================
 */

import { onAuthStateChange, getCurrentUser } from '../auth.js';
import { getAlumni, getAlumniById, saveAlumniProfile, uploadProfilePhoto, getSubmissions } from '../storage-service.js';
import {
  showToast,
  escapeHTML,
  safeImageURL,
  safeExternalURL,
  getFallbackAvatarDataURI,
  initGlobalNavUI
} from '../nav.js';

let activeAlumnus = null;
let currentLoggedUser = null;
let currentPhotoURL = null;

document.addEventListener('DOMContentLoaded', () => {
  const urlParams = new URLSearchParams(window.location.search);
  const targetId = urlParams.get('id') || urlParams.get('uid');

  initModeSwitchers();
  initFormListeners();
  initPhotoUpload();

  onAuthStateChange(async (user) => {
    currentLoggedUser = user;

    if (targetId) {
      await loadPublicProfile(targetId, true);
    } else if (user) {
      await loadPublicProfile(user.uid, false);
    } else {
      await loadPublicProfile('alumni-001', false);
    }
  });
});

/**
 * ==========================================================================
 * 1. PUBLIC EDITORIAL PROFILE VIEW
 * ==========================================================================
 */
async function loadPublicProfile(uid, isExplicitLookup = false) {
  const publicView = document.getElementById('public-profile-view');
  const editView = document.getElementById('edit-profile-view');
  const notFoundView = document.getElementById('profile-not-found-view');

  try {
    activeAlumnus = await getAlumniById(uid);
    if (!activeAlumnus) {
      const all = await getAlumni();
      activeAlumnus = all.find(a => a.uid === uid) || (isExplicitLookup ? null : all[0]);
    }

    if (!activeAlumnus) {
      document.title = 'Alumni Record Not Found — GIET University Alumni Network';
      if (publicView) publicView.style.display = 'none';
      if (editView) editView.style.display = 'none';
      if (notFoundView) notFoundView.style.display = 'block';
      return;
    }

    if (notFoundView) notFoundView.style.display = 'none';
    if (publicView && editView && editView.style.display !== 'block') {
      publicView.style.display = 'block';
    }

    // Set page title
    document.title = `${activeAlumnus.name || 'Alumni Profile'} — GIET University Alumni Network`;

    // Populate Hero Section
    const avatar = document.getElementById('pub-avatar');
    const name = document.getElementById('pub-name');
    const headline = document.getElementById('pub-headline');
    const company = document.getElementById('pub-company');
    const badgeIndustry = document.getElementById('pub-badge-industry');
    const badgeBatch = document.getElementById('pub-badge-batch');
    const location = document.getElementById('pub-location');
    const degree = document.getElementById('pub-degree');
    const bio = document.getElementById('pub-bio');
    const linkedinLink = document.getElementById('pub-linkedin-link');
    const verifiedBadge = document.getElementById('pub-verified-badge');

    const fallbackAvatar = getFallbackAvatarDataURI(activeAlumnus.name || 'GIET');
    const safePhoto = safeImageURL(activeAlumnus.photoURL, fallbackAvatar);

    if (activeAlumnus.name) {
      const roleCo = [activeAlumnus.jobTitle, activeAlumnus.company].filter(Boolean).join(' at ');
      document.title = `${activeAlumnus.name}${roleCo ? ` — ${roleCo}` : ''} | GIET University Alumni`;
      const metaDesc = document.querySelector('meta[name="description"]');
      if (metaDesc) {
        metaDesc.setAttribute(
          'content',
          `${activeAlumnus.name}${activeAlumnus.gradYear ? ` (Class of ${activeAlumnus.gradYear})` : ''} — ${roleCo || 'GIET University Graduate'}. ${activeAlumnus.bio || ''}`.trim().slice(0, 160)
        );
      }
    }

    if (avatar) {
      avatar.src = safePhoto;
      avatar.alt = `${activeAlumnus.name || 'Alumni'} Portrait`;
      avatar.onerror = () => {
        if (avatar.src !== fallbackAvatar) avatar.src = fallbackAvatar;
      };
    }
    if (name) name.textContent = activeAlumnus.name || 'Alumni Member';
    if (company) company.textContent = activeAlumnus.company || 'Distinguished Organization';
    if (headline) {
      headline.innerHTML = `${escapeHTML(activeAlumnus.jobTitle || 'Alumni Member')} at <strong>${escapeHTML(activeAlumnus.company || 'GIET Alumni Network')}</strong>`;
    }
    if (badgeIndustry) badgeIndustry.textContent = activeAlumnus.industry || 'Academic Excellence';
    if (badgeBatch) badgeBatch.textContent = activeAlumnus.gradYear ? `Class of ${activeAlumnus.gradYear}` : 'Alumni Cohort';
    if (location) location.textContent = [activeAlumnus.city, activeAlumnus.country].filter(Boolean).join(', ') || 'Global';
    if (degree) degree.textContent = activeAlumnus.degree || 'GIET University Graduate';
    if (bio) bio.textContent = `"${activeAlumnus.bio || 'Where legacy and discovery converge to transform society.'}"`;
    if (verifiedBadge) verifiedBadge.style.display = activeAlumnus.verified ? 'flex' : 'none';

    const safeLinkedIn = safeExternalURL(activeAlumnus.linkedin);
    if (linkedinLink) {
      if (safeLinkedIn) {
        linkedinLink.href = safeLinkedIn;
        linkedinLink.style.display = 'inline-flex';
      } else {
        linkedinLink.style.display = 'none';
      }
    }

    // Bind Web Share API / Clipboard Share Profile Button
    const actionsBar = document.querySelector('.profile-actions-bar');
    if (actionsBar) {
      let shareBtn = document.getElementById('pub-share-profile-btn');
      if (!shareBtn) {
        shareBtn = document.createElement('button');
        shareBtn.type = 'button';
        shareBtn.id = 'pub-share-profile-btn';
        shareBtn.className = 'btn btn-outline btn-sm';
        shareBtn.innerHTML = `
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <circle cx="18" cy="5" r="3"></circle><circle cx="6" cy="12" r="3"></circle><circle cx="18" cy="19" r="3"></circle>
            <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line>
          </svg>
          Share Profile
        `;
        actionsBar.appendChild(shareBtn);

        shareBtn.addEventListener('click', async () => {
          const nameText = activeAlumnus?.name || 'GIET University Alumnus';
          const roleText = [activeAlumnus?.jobTitle, activeAlumnus?.company].filter(Boolean).join(' at ');
          const shareUrl = `${window.location.origin}${window.location.pathname}?id=${encodeURIComponent(activeAlumnus?.uid || '')}`;
          const shareData = {
            title: `${nameText} — GIET University Alumni Network`,
            text: roleText ? `${nameText} (${roleText}) on GIET University Alumni Network` : `${nameText} on GIET University Alumni Network`,
            url: shareUrl
          };
          if (navigator.share) {
            try {
              await navigator.share(shareData);
              return;
            } catch (err) {
              if (err?.name === 'AbortError') return;
            }
          }
          try {
            await navigator.clipboard?.writeText(shareUrl);
            showToast('Alumni profile link copied to clipboard!', 'success');
          } catch {
            showToast('Copy URL from your browser address bar to share.', 'info');
          }
        });
      }
    }

    // Populate Institutional Registry Box
    const recBatch = document.getElementById('rec-batch');
    const recDegree = document.getElementById('rec-degree');
    const recChapter = document.getElementById('rec-chapter');
    const recVerified = document.getElementById('rec-verified-status');

    if (recBatch) recBatch.textContent = activeAlumnus.gradYear ? `Class of ${activeAlumnus.gradYear}` : 'Registered Batch';
    if (recDegree) recDegree.textContent = activeAlumnus.degree || 'Official Credential';
    if (recChapter) recChapter.textContent = `${(activeAlumnus.city || 'Gunupur').split(',')[0].trim()} Chapter`;
    if (recVerified) {
      recVerified.textContent = activeAlumnus.verified ? 'Official Fellow ✓' : 'Verified Graduate';
      recVerified.style.color = activeAlumnus.verified ? 'var(--color-accent)' : 'var(--color-text-inverse)';
    }

    // Populate Dynamic Timeline Steps
    const timelineTitle = document.getElementById('timeline-current-title');
    const timelineCompany = document.getElementById('timeline-current-company');
    const timelineDegree = document.getElementById('timeline-edu-degree');
    const timelineEduDesc = document.getElementById('timeline-edu-desc');
    const timelineFoundationTitle = document.getElementById('timeline-foundation-title');
    const timelineFoundationDesc = document.getElementById('timeline-foundation-desc');

    if (timelineTitle) timelineTitle.textContent = activeAlumnus.jobTitle || 'Professional Appointment';
    if (timelineCompany) {
      timelineCompany.textContent = activeAlumnus.company
        ? `Leading initiatives and impact in ${activeAlumnus.industry || 'their field'} at ${activeAlumnus.company}.`
        : 'Advancing leadership and professional excellence across industry.';
    }
    if (timelineDegree) timelineDegree.textContent = activeAlumnus.degree || 'GIET University Degree Program';
    if (timelineEduDesc) {
      const yrText = activeAlumnus.gradYear ? ` (Class of ${activeAlumnus.gradYear})` : '';
      timelineEduDesc.textContent = `Completed university studies at GIET University, Gunupur${yrText}.`;
    }
    if (timelineFoundationTitle) {
      timelineFoundationTitle.textContent = `${(activeAlumnus.city || 'Global').split(',')[0].trim()} Chapter Member`;
    }
    if (timelineFoundationDesc) {
      timelineFoundationDesc.textContent = `Connecting with fellow GIET graduates and mentoring emerging scholars across ${activeAlumnus.industry || 'multiple disciplines'}.`;
    }

    // Check if the viewer owns this profile
    const ownerActions = document.getElementById('owner-toggle-actions');
    if (ownerActions) {
      if (currentLoggedUser && (currentLoggedUser.uid === activeAlumnus.uid || currentLoggedUser.isAdmin)) {
        ownerActions.style.display = 'block';
      } else {
        ownerActions.style.display = 'none';
      }
    }

    // Load Related Alumni & Author Stories
    await loadRelatedAlumni(activeAlumnus);
    await loadAuthorStories(activeAlumnus.uid);

  } catch (err) {
    console.error('Error loading public profile:', err);
  }
}

async function loadRelatedAlumni(target) {
  const container = document.getElementById('related-alumni-list');
  if (!container) return;

  const all = await getAlumni();
  const related = all.filter(a => a.uid !== target.uid && (a.gradYear === target.gradYear || a.industry === target.industry)).slice(0, 4);

  if (!related.length) {
    container.innerHTML = `<p style="font-size: var(--text-xs); color: var(--color-text-secondary);">No related cohort alumni found.</p>`;
    return;
  }

  container.innerHTML = related.map(a => {
    const fb = getFallbackAvatarDataURI(a.name || 'GIET');
    const imgSrc = safeImageURL(a.photoURL, fb);
    return `
      <a href="profile.html?id=${encodeURIComponent(a.uid || '')}" class="related-alumnus-item">
        <img src="${escapeHTML(imgSrc)}" data-fallback="${escapeHTML(fb)}" alt="${escapeHTML(a.name)}" class="related-alumnus-avatar" loading="lazy" />
        <div>
          <div class="related-alumnus-name">${escapeHTML(a.name)}</div>
          <div class="related-alumnus-role">${escapeHTML(a.jobTitle || 'Alumni')} at ${escapeHTML(a.company || 'GIET Network')}${a.gradYear ? ` &bull; '${escapeHTML(String(a.gradYear).slice(-2))}` : ''}</div>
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
          ${escapeHTML(s.excerpt || s.body.slice(0, 100) + '...')}
        </p>
      </div>
    `).join('');
  } catch (err) {
    console.error('Error loading author stories:', err);
  }
}

/**
 * ==========================================================================
 * 2. MODE SWITCHERS (Public View vs Private Editor)
 * ==========================================================================
 */
function initModeSwitchers() {
  const publicView = document.getElementById('public-profile-view');
  const editView = document.getElementById('edit-profile-view');
  const switchToEditBtn = document.getElementById('switch-to-edit-btn');
  const switchToPublicBtn = document.getElementById('switch-to-public-btn');

  if (switchToEditBtn) {
    switchToEditBtn.addEventListener('click', () => {
      publicView.style.display = 'none';
      editView.style.display = 'block';
      populateEditForm(activeAlumnus);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  if (switchToPublicBtn) {
    switchToPublicBtn.addEventListener('click', () => {
      editView.style.display = 'none';
      publicView.style.display = 'block';
      loadPublicProfile(activeAlumnus.uid);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }
}

/**
 * ==========================================================================
 * 3. SELF-SERVICE FORM LOGIC
 * ==========================================================================
 */
function populateEditForm(profile) {
  if (!profile) return;

  document.getElementById('profile-name').value = profile.name || '';
  document.getElementById('profile-email').value = profile.email || '';
  document.getElementById('profile-gradyear').value = profile.gradYear || '';
  document.getElementById('profile-degree').value = profile.degree || '';
  document.getElementById('profile-company').value = profile.company || '';
  document.getElementById('profile-jobtitle').value = profile.jobTitle || '';
  document.getElementById('profile-city').value = profile.city || '';
  document.getElementById('profile-country').value = profile.country || '';
  document.getElementById('profile-industry').value = profile.industry || 'Technology & Engineering';
  document.getElementById('profile-linkedin').value = profile.linkedin || '';
  document.getElementById('profile-bio').value = profile.bio || '';

  const fallbackAvatar = getFallbackAvatarDataURI(profile.name || 'GIET');
  currentPhotoURL = safeImageURL(profile.photoURL, fallbackAvatar);

  const avatarImg = document.getElementById('avatar-preview-img');
  if (avatarImg) {
    avatarImg.src = currentPhotoURL;
    avatarImg.onerror = () => {
      if (avatarImg.src !== fallbackAvatar) avatarImg.src = fallbackAvatar;
    };
  }

  const previewVerified = document.getElementById('preview-verified-badge');
  if (previewVerified) previewVerified.style.display = profile.verified ? 'flex' : 'none';

  updateLivePreview();
  loadMySubmissions(profile.uid);
}

function initFormListeners() {
  const form = document.getElementById('profile-form');
  if (!form) return;

  const liveInputs = [
    'profile-name', 'profile-jobtitle', 'profile-company',
    'profile-gradyear', 'profile-degree', 'profile-city', 'profile-country'
  ];

  liveInputs.forEach(id => {
    document.getElementById(id)?.addEventListener('input', updateLivePreview);
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const saveBtn = document.getElementById('save-profile-btn');
    if (!saveBtn || !activeAlumnus) return;

    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving Changes...';

    try {
      const rawLinkedin = document.getElementById('profile-linkedin').value.trim();
      const updatedProfile = {
        name: document.getElementById('profile-name').value.trim(),
        gradYear: parseInt(document.getElementById('profile-gradyear').value, 10) || activeAlumnus.gradYear,
        degree: document.getElementById('profile-degree').value.trim(),
        company: document.getElementById('profile-company').value.trim(),
        jobTitle: document.getElementById('profile-jobtitle').value.trim(),
        city: document.getElementById('profile-city').value.trim(),
        country: document.getElementById('profile-country').value.trim(),
        industry: document.getElementById('profile-industry').value,
        linkedin: safeExternalURL(rawLinkedin) || '',
        bio: document.getElementById('profile-bio').value.trim(),
        photoURL: currentPhotoURL,
        profileComplete: true
      };

      await saveAlumniProfile(activeAlumnus.uid, updatedProfile);
      activeAlumnus = { ...activeAlumnus, ...updatedProfile };

      // Sync cached session user if editing own account
      try {
        const authRaw = localStorage.getItem('alumni_auth_current_user');
        if (authRaw) {
          const authObj = JSON.parse(authRaw);
          if (authObj.uid === activeAlumnus.uid) {
            localStorage.setItem('alumni_auth_current_user', JSON.stringify({
              ...authObj,
              name: updatedProfile.name,
              photoURL: updatedProfile.photoURL
            }));
            initGlobalNavUI();
          }
        }
      } catch (_) {}

      showToast('Profile updated successfully!', 'success');

      // Auto-switch back to public view after brief delay
      setTimeout(() => {
        document.getElementById('switch-to-public-btn')?.click();
      }, 650);

    } catch (err) {
      console.error(err);
      showToast('Error saving profile: ' + err.message, 'danger');
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = 'Save Profile Changes';
    }
  });
}

function updateLivePreview() {
  const name = document.getElementById('profile-name')?.value || 'Your Name';
  const jobTitle = document.getElementById('profile-jobtitle')?.value || 'Job Title';
  const company = document.getElementById('profile-company')?.value || 'Company Name';
  const gradYear = document.getElementById('profile-gradyear')?.value || new Date().getFullYear();
  const city = document.getElementById('profile-city')?.value || 'City';
  const country = document.getElementById('profile-country')?.value || 'Country';

  const previewName = document.getElementById('preview-name');
  const previewRole = document.getElementById('preview-role');
  const previewMeta = document.getElementById('preview-meta');
  const previewLocation = document.getElementById('preview-location');
  const previewAvatar = document.getElementById('preview-avatar');

  if (previewName) previewName.textContent = name;
  if (previewRole) previewRole.innerHTML = `${escapeHTML(jobTitle)} at <strong>${escapeHTML(company)}</strong>`;
  if (previewMeta) previewMeta.textContent = `Class of ${gradYear}`;
  if (previewLocation) previewLocation.textContent = `${city}${country ? ', ' + country : ''}`;
  if (previewAvatar && currentPhotoURL) {
    const fb = getFallbackAvatarDataURI(name || 'GIET');
    previewAvatar.src = currentPhotoURL;
    previewAvatar.onerror = () => {
      if (previewAvatar.src !== fb) previewAvatar.src = fb;
    };
  }
}

function initPhotoUpload() {
  const fileInput = document.getElementById('avatar-file-input');
  const uploadBtn = document.getElementById('upload-photo-btn');

  uploadBtn?.addEventListener('click', () => fileInput?.click());

  fileInput?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file || !activeAlumnus) return;

    if (!file.type.startsWith('image/')) {
      showToast('Please select a valid image file (WebP, JPG, or PNG).', 'danger');
      fileInput.value = '';
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      showToast('Portrait file size must be under 2 MB.', 'danger');
      fileInput.value = '';
      return;
    }

    try {
      uploadBtn.disabled = true;
      uploadBtn.textContent = 'Uploading Portrait...';
      const uploadedURL = await uploadProfilePhoto(activeAlumnus.uid, file);
      currentPhotoURL = uploadedURL;

      const avatarImg = document.getElementById('avatar-preview-img');
      if (avatarImg) avatarImg.src = uploadedURL;
      updateLivePreview();
      showToast('Portrait photo updated!', 'success');
    } catch (err) {
      showToast('Photo upload failed: ' + err.message, 'danger');
    } finally {
      uploadBtn.disabled = false;
      uploadBtn.textContent = 'Upload Portrait Image';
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
