/**
 * ==========================================================================
 * AUTH SERVICE — TURSO + VERCEL COOKIE SESSION
 * Supports Email OR Roll / Registration No. + spreadsheet password
 * ==========================================================================
 */

const AUTH_USER_KEY = 'alumni_auth_current_user';
const authListeners = [];
let sessionValidated = false;
let validationPromise = null;

function notifyAuthListeners(user) {
  authListeners.forEach(fn => {
    try { fn(user); } catch (e) { console.error(e); }
  });
}

export function getCurrentUser() {
  const raw = localStorage.getItem(AUTH_USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function syncCachedUser(partial) {
  if (!partial) {
    localStorage.removeItem(AUTH_USER_KEY);
    notifyAuthListeners(null);
    return null;
  }
  const next = { ...(getCurrentUser() || {}), ...partial };
  localStorage.setItem(AUTH_USER_KEY, JSON.stringify(next));
  notifyAuthListeners(next);
  return next;
}

export async function refreshSession() {
  if (!window.location.protocol.startsWith('http')) {
    return getCurrentUser();
  }
  try {
    const res = await fetch('/api/auth?action=me', {
      credentials: 'same-origin',
      headers: { Accept: 'application/json' }
    });
    if (!res.ok) return getCurrentUser();
    const data = await res.json();
    if (data?.user) {
      localStorage.setItem(AUTH_USER_KEY, JSON.stringify(data.user));
      notifyAuthListeners(data.user);
      return data.user;
    } else {
      localStorage.removeItem(AUTH_USER_KEY);
      notifyAuthListeners(null);
      return null;
    }
  } catch {
    return getCurrentUser();
  }
}

export function onAuthStateChange(callback) {
  authListeners.push(callback);

  const cached = getCurrentUser();
  queueMicrotask(() => callback(cached));

  if (!sessionValidated && window.location.protocol.startsWith('http')) {
    sessionValidated = true;
    validationPromise = refreshSession();
  } else if (validationPromise) {
    validationPromise.then(u => callback(u)).catch(() => {});
  }

  return () => {
    const idx = authListeners.indexOf(callback);
    if (idx >= 0) authListeners.splice(idx, 1);
  };
}

export async function login(alumniId, password) {
  const res = await fetch('/api/auth?action=login', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ alumniId, password })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Invalid Alumni ID or password.');
  }
  localStorage.setItem(AUTH_USER_KEY, JSON.stringify(data.user));
  notifyAuthListeners(data.user);
  return data.user;
}

export async function signup(email, password, { name, gradYear, degree, rollNo, alumniId, branch } = {}) {
  const res = await fetch('/api/auth?action=signup', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, email, alumniId: alumniId || rollNo, rollNo: rollNo || alumniId, gradYear, degree, branch, password })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Unable to register alumni account.');
  }
  localStorage.setItem(AUTH_USER_KEY, JSON.stringify(data.user));
  notifyAuthListeners(data.user);
  return data.user;
}

export async function changePassword(currentPassword, newPassword) {
  const res = await fetch('/api/auth?action=change-password', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ currentPassword, newPassword })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Unable to update password.');
  }
  return data;
}

export async function logout() {
  localStorage.removeItem(AUTH_USER_KEY);
  try {
    await fetch('/api/auth?action=logout', {
      method: 'POST',
      credentials: 'same-origin'
    });
  } catch {}
  notifyAuthListeners(null);
  return true;
}

export async function resetPassword() {
  return {
    success: false,
    message: 'Password resets for imported college accounts are handled by the GIET Alumni Cell or from your Profile Security settings once signed in.'
  };
}
