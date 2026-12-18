/**
 * ==========================================================================
 * STORAGE SERVICE — UNIFIED TURSO / VERCEL API REPOSITORY
 * ==========================================================================
 */

import { INITIAL_STATS } from './mock-data.js';

async function apiJson(url, options = {}) {
  const res = await fetch(url, {
    credentials: 'same-origin',
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {})
    }
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.code = data.code || '';
    err.data = data;
    throw err;
  }
  return data;
}

/* --------------------------------------------------------------------------
   ALUMNI PROFILES & PHOTO UPLOAD
   -------------------------------------------------------------------------- */

export async function getAlumniPage(filters = {}, options = {}) {
  const params = new URLSearchParams();
  Object.entries(filters || {}).forEach(([k, v]) => {
    if (v !== undefined && v !== null && String(v).trim() !== '') {
      params.set(k, String(v).trim());
    }
  });
  const qs = params.toString() ? `?${params.toString()}` : '';
  return apiJson(`/api/alumni${qs}`, options?.signal ? { signal: options.signal } : {});
}

export async function getAlumni(filters = {}) {
  const data = await getAlumniPage(filters);
  return data.alumni || [];
}

export async function getAlumniById(uid) {
  if (!uid) return null;
  try {
    const data = await apiJson(`/api/alumni?uid=${encodeURIComponent(uid)}`);
    return data.alumnus || null;
  } catch {
    return null;
  }
}

export async function saveAlumniProfile(uid, profileData) {
  const data = await apiJson('/api/alumni', {
    method: 'PUT',
    body: JSON.stringify({ uid, ...profileData })
  });
  return data.alumnus;
}

/**
 * Resize & compress image client-side cleanly before uploading to /api/upload
 */
export function compressImageToDataURL(file, maxDim = 900, quality = 0.84) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read selected image.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => resolve({ dataUrl: String(reader.result), mimeType: file.type || 'image/jpeg' });
      img.onload = () => {
        try {
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            const scale = Math.min(maxDim / width, maxDim / height);
            width = Math.max(1, Math.round(width * scale));
            height = Math.max(1, Math.round(height * scale));
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, width, height);

          let out = canvas.toDataURL('image/webp', quality);
          let outMime = 'image/webp';
          if (!out.startsWith('data:image/webp')) {
            out = canvas.toDataURL('image/jpeg', quality);
            outMime = 'image/jpeg';
          }
          resolve({ dataUrl: out, mimeType: outMime });
        } catch {
          resolve({ dataUrl: String(reader.result), mimeType: file.type || 'image/jpeg' });
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export async function uploadProfilePhoto(uid, file, folder = 'alumni') {
  const { dataUrl, mimeType } = await compressImageToDataURL(file, folder === 'cms' ? 1400 : 800, 0.85);
  const res = await apiJson('/api/upload', {
    method: 'POST',
    body: JSON.stringify({
      filename: `${uid || folder}-photo`,
      mimeType,
      dataUrl,
      folder
    })
  });
  return res.url;
}

/* --------------------------------------------------------------------------
   PUBLIC CONTENT FEEDS & COMMUNITY ACTIONS
   -------------------------------------------------------------------------- */

export async function getPageContent(page = 'all') {
  return apiJson(`/api/content?page=${encodeURIComponent(page)}`);
}

export async function getContentSection(section) {
  const data = await apiJson(`/api/content?section=${encodeURIComponent(section)}`);
  return data.items || [];
}

export async function getSubmissions(statusFilter = 'approved', authorUid = null) {
  const params = new URLSearchParams({ page: 'news' });
  if (statusFilter) params.set('status', statusFilter);
  if (authorUid) params.set('authorUid', authorUid);
  const data = await apiJson(`/api/content?${params.toString()}`);
  return data.submissions || [];
}

export async function createSubmission(submission) {
  const data = await apiJson('/api/content?type=submission', {
    method: 'POST',
    body: JSON.stringify(submission)
  });
  return data.submission;
}

export async function submitPublicProject(project) {
  const data = await apiJson('/api/content?type=project', {
    method: 'POST',
    body: JSON.stringify(project)
  });
  return data.project;
}

export async function createVoice(voice) {
  const data = await apiJson('/api/content?type=voice', {
    method: 'POST',
    body: JSON.stringify(voice)
  });
  return data.voice;
}

export async function createDonation(donation) {
  const data = await apiJson('/api/content?type=donation', {
    method: 'POST',
    body: JSON.stringify(donation)
  });
  return data.donation;
}

export async function getVideos(category = null) {
  const items = await getContentSection('video');
  if (category && category !== 'All') {
    return items.filter(v => v.category === category);
  }
  return items;
}

export async function subscribeNewsletter(email) {
  return apiJson('/api/content?type=subscriber', {
    method: 'POST',
    body: JSON.stringify({ email })
  });
}

export async function getStats() {
  try {
    const data = await getPageContent('home');
    return data.stats || INITIAL_STATS;
  } catch {
    return INITIAL_STATS;
  }
}

/* --------------------------------------------------------------------------
   ADMIN STUDIO REPOSITORY
   -------------------------------------------------------------------------- */

export async function adminGetOverview() {
  return apiJson('/api/admin?section=overview');
}

export async function adminGetSection(section, query = {}) {
  const params = new URLSearchParams({ section, ...query });
  return apiJson(`/api/admin?${params.toString()}`);
}

export async function adminSaveItem(section, item) {
  return apiJson(`/api/admin?section=${encodeURIComponent(section)}`, {
    method: 'POST',
    body: JSON.stringify({ section, ...item })
  });
}

export async function adminDeleteItem(section, id) {
  return apiJson(`/api/admin?section=${encodeURIComponent(section)}&id=${encodeURIComponent(id)}`, {
    method: 'DELETE'
  });
}

export async function adminBulkImportAlumni(rows, options = {}) {
  return apiJson('/api/admin?section=alumni', {
    method: 'POST',
    body: JSON.stringify({
      section: 'alumni',
      action: 'bulk-import',
      rows,
      replaceAll: Boolean(options.replaceAll),
      overwritePasswords: Boolean(options.overwritePasswords)
    })
  });
}

export async function updateSubmissionStatus(id, newStatus) {
  return adminSaveItem('submissions', { id, status: newStatus });
}

export async function adminGetSheetSyncStatus() {
  return apiJson('/api/sync-sheet?mode=status');
}

export async function adminSyncGoogleSheetNow() {
  return apiJson('/api/sync-sheet', { method: 'POST', body: JSON.stringify({}) });
}

export async function adminToggleAccountActive(uid, isActive) {
  return adminSaveItem('admin_accounts', { action: 'toggle-active', uid, isActive });
}

/* --------------------------------------------------------------------------
   DEPARTMENT CHAT REPOSITORY (/api/chat)
   -------------------------------------------------------------------------- */

export async function getDepartmentChat({ dept = '', after = '', before = '', limit = 50 } = {}) {
  const params = new URLSearchParams();
  if (dept) params.set('dept', dept);
  if (after) params.set('after', after);
  if (before) params.set('before', before);
  if (limit) params.set('limit', String(limit));
  const qs = params.toString();
  return apiJson(`/api/chat${qs ? `?${qs}` : ''}`);
}

export async function sendDepartmentChatMessage({ department = '', message = '' } = {}) {
  return apiJson('/api/chat', {
    method: 'POST',
    body: JSON.stringify({ department, message })
  });
}

export async function deleteDepartmentChatMessage(id) {
  return apiJson(`/api/chat?id=${encodeURIComponent(id)}`, {
    method: 'DELETE'
  });
}
