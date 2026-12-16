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

export async function changePassword(currentPassword, newPassword, confirmPassword) {
  const res = await fetch('/api/auth?action=change-password', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ currentPassword, newPassword, confirmPassword })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Unable to update password.');
  }
  return data;
}

export async function verifyForgotIdentity({ alumniId, gradYear, contact }) {
  const res = await fetch('/api/auth?action=forgot-verify', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ alumniId, gradYear, contact })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Details could not be verified.');
  }
  return data;
}

export async function completeForgotPasswordReset({ resetToken, newPassword, confirmPassword }) {
  const res = await fetch('/api/auth?action=forgot-reset', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ resetToken, newPassword, confirmPassword })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Unable to reset password.');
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
    message: 'Use the Reset Your Password dialog on the Sign In page to verify your identity and set a new password.'
  };
}

const COMMON_WEAK_PASSWORDS = new Set([
  'password', 'password1', 'password123', 'pass1234', 'pass@123',
  '12345678', '123456789', '1234567890', 'qwerty123', 'qwerty1234',
  'admin123', 'admin1234', 'welcome123', 'letmein123', 'iloveyou1',
  'giet1234', 'giet@123', 'giet@alumni123', 'alumni123', 'alumni1234',
  'india1234', 'abc12345', 'test@123', 'test1234'
]);

/**
 * Pure client-side mirror of server password policy for instant form validation & strength UI.
 */
export function evaluatePasswordPolicy(password, { confirmPassword, alumniId = '', email = '' } = {}) {
  const pwd = typeof password === 'string' ? password : '';
  const rules = {
    length: pwd.length >= 8 && pwd.length <= 128,
    upper: /[A-Z]/.test(pwd),
    lower: /[a-z]/.test(pwd),
    number: /[0-9]/.test(pwd),
    special: /[^A-Za-z0-9\s]/.test(pwd)
  };

  const lower = pwd.toLowerCase();
  const idClean = String(alumniId || '').trim().toLowerCase();
  const emailLocal = String(email || '').trim().toLowerCase().split('@')[0];
  const containsPersonal =
    (idClean.length >= 4 && lower.includes(idClean)) ||
    (emailLocal.length >= 4 && lower.includes(emailLocal));
  const isCommon = COMMON_WEAK_PASSWORDS.has(lower);
  const blankOnly = pwd.length > 0 && !pwd.trim();

  const matches = confirmPassword === undefined
    ? null
    : (pwd.length > 0 && pwd === String(confirmPassword || ''));

  let error = '';
  if (!pwd || blankOnly) {
    error = 'Password cannot be empty.';
  } else if (pwd.length < 8) {
    error = 'Password must be at least 8 characters long.';
  } else if (pwd.length > 128) {
    error = 'Password must not exceed 128 characters.';
  } else if (!rules.upper) {
    error = 'Include at least one uppercase letter (A-Z).';
  } else if (!rules.lower) {
    error = 'Include at least one lowercase letter (a-z).';
  } else if (!rules.number) {
    error = 'Include at least one number (0-9).';
  } else if (isCommon) {
    error = 'That password is too common. Choose a stronger combination.';
  } else if (containsPersonal) {
    error = 'Password cannot contain your Alumni ID or email username.';
  } else if (confirmPassword !== undefined && !matches) {
    error = 'Passwords do not match.';
  }

  let score = 0;
  if (pwd.length >= 8) score++;
  if (rules.upper && rules.lower) score++;
  if (rules.number) score++;
  if ((rules.special || pwd.length >= 12) && !isCommon && !containsPersonal) score++;
  if (!pwd) score = 0;
  else if (isCommon || containsPersonal || blankOnly) score = 1;
  else score = Math.max(1, score);

  const labels = ['', 'Weak', 'Fair', 'Good', 'Strong'];
  return {
    valid: !error,
    rules,
    isCommon,
    containsPersonal,
    matches,
    score,
    label: pwd ? labels[score] : '',
    error
  };
}

/**
 * Attaches accessible show/hide password toggles for any [data-toggle-pwd] buttons.
 */
export function bindPasswordToggles(root = document) {
  root.querySelectorAll('[data-toggle-pwd]').forEach(btn => {
    if (btn.dataset.pwdToggleBound === '1') return;
    btn.dataset.pwdToggleBound = '1';
    btn.addEventListener('click', () => {
      const targetId = btn.getAttribute('data-toggle-pwd');
      const input = targetId ? document.getElementById(targetId) : null;
      if (!input) return;

      const showing = input.type === 'text';
      input.type = showing ? 'password' : 'text';
      btn.setAttribute('aria-pressed', String(!showing));
      btn.setAttribute('aria-label', showing ? 'Show password' : 'Hide password');
      btn.innerHTML = showing
        ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>`
        : `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line></svg>`;
    });
  });
}

/**
 * Renders live password strength meter & rule checklist, updating as the user types.
 */
export function bindPasswordStrengthWidget({ input, confirmInput, container, matchHintEl, getContext } = {}) {
  if (!input || !container) return () => {};

  const render = () => {
    const pwd = input.value || '';
    const confirmVal = confirmInput ? confirmInput.value : undefined;
    const ctx = typeof getContext === 'function' ? (getContext() || {}) : {};
    const status = evaluatePasswordPolicy(pwd, {
      ...ctx,
      confirmPassword: confirmInput && confirmVal.length > 0 ? confirmVal : undefined
    });

    if (!pwd) {
      container.innerHTML = `
        <div class="pwd-strength-box">
          <div class="pwd-strength-header">
            <span>Password Strength</span>
            <span class="pwd-strength-label">Min. 8 chars</span>
          </div>
          <div class="pwd-strength-track" aria-hidden="true"><div class="pwd-strength-fill" data-score="0"></div></div>
          <ul class="pwd-rules-list" aria-label="Password requirements">
            <li class="pwd-rule-item">8+ characters</li>
            <li class="pwd-rule-item">Uppercase (A-Z)</li>
            <li class="pwd-rule-item">Lowercase (a-z)</li>
            <li class="pwd-rule-item">Number (0-9)</li>
          </ul>
        </div>
      `;
    } else {
      const ruleHtml = (met, text) =>
        `<li class="pwd-rule-item${met ? ' is-met' : ''}">${text}</li>`;
      const warnText = status.isCommon
        ? 'Avoid common passwords like password123.'
        : status.containsPersonal
          ? 'Do not include your Alumni ID or email.'
          : '';
      container.innerHTML = `
        <div class="pwd-strength-box">
          <div class="pwd-strength-header">
            <span>Password Strength</span>
            <span class="pwd-strength-label is-score-${status.score}">${status.label}</span>
          </div>
          <div class="pwd-strength-track" aria-hidden="true"><div class="pwd-strength-fill" data-score="${status.score}"></div></div>
          <ul class="pwd-rules-list" aria-label="Password requirements">
            ${ruleHtml(status.rules.length, '8+ characters')}
            ${ruleHtml(status.rules.upper, 'Uppercase (A-Z)')}
            ${ruleHtml(status.rules.lower, 'Lowercase (a-z)')}
            ${ruleHtml(status.rules.number, 'Number (0-9)')}
          </ul>
          ${warnText ? `<div class="pwd-policy-warn">${warnText}</div>` : ''}
        </div>
      `;
    }

    if (matchHintEl && confirmInput) {
      const cVal = confirmInput.value || '';
      if (!cVal) {
        matchHintEl.textContent = '';
        matchHintEl.className = 'pwd-match-hint';
        confirmInput.removeAttribute('aria-invalid');
      } else if (pwd === cVal) {
        matchHintEl.textContent = 'Passwords match';
        matchHintEl.className = 'pwd-match-hint is-match';
        confirmInput.removeAttribute('aria-invalid');
      } else {
        matchHintEl.textContent = 'Passwords do not match yet';
        matchHintEl.className = 'pwd-match-hint is-mismatch';
        confirmInput.setAttribute('aria-invalid', 'true');
      }
    }
  };

  input.addEventListener('input', render);
  confirmInput?.addEventListener('input', render);
  render();
  return render;
}
