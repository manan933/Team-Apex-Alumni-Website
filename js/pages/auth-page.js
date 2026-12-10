/**
 * ==========================================================================
 * PAGE LOGIC: AUTH (login.html, signup.html)
 * Signs in strictly with Alumni ID and Password via /api/auth
 * ==========================================================================
 */

import { login, signup, onAuthStateChange } from '../auth.js';
import { showToast, openAccessibleModal, closeAccessibleModal } from '../nav.js';

document.addEventListener('DOMContentLoaded', () => {
  onAuthStateChange((user) => {
    if (user && !window.location.search.includes('redirect=false')) {
      let safeRef = '';
      try {
        if (document.referrer && new URL(document.referrer).origin === window.location.origin) {
          safeRef = document.referrer;
        }
      } catch (_) {}

      if (safeRef && !safeRef.includes('login.html') && !safeRef.includes('signup.html')) {
        window.location.href = 'profile.html';
      }
    }
  });

  initLoginForm();
  initSignupForm();
  initForgotPasswordModal();
  initPasswordToggles();
});

function initPasswordToggles() {
  document.querySelectorAll('[data-toggle-pwd]').forEach(btn => {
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

function initLoginForm() {
  const form = document.getElementById('login-form');
  if (!form) return;

  const alertBox = document.getElementById('auth-alert');

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const idInput = document.getElementById('login-alumni-id');
    const pwdInput = document.getElementById('login-password');
    const alumniId = idInput?.value.trim() || '';
    const password = pwdInput?.value || '';
    const submitBtn = form.querySelector('button[type="submit"]');

    if (!alumniId || !password) {
      if (!alumniId) idInput?.setAttribute('aria-invalid', 'true');
      if (!password) pwdInput?.setAttribute('aria-invalid', 'true');
      showAlert(alertBox, 'Please provide both your Alumni ID and password.', 'error');
      return;
    }
    idInput?.removeAttribute('aria-invalid');
    pwdInput?.removeAttribute('aria-invalid');

    try {
      submitBtn.disabled = true;
      submitBtn.textContent = 'Signing in...';
      showAlert(alertBox, '', 'hidden');

      const user = await login(alumniId, password);
      showToast(`Welcome, ${user.name || 'GIET Alumnus'}!`, 'success');

      setTimeout(() => {
        window.location.href = 'profile.html';
      }, 450);
    } catch (err) {
      console.error(err);
      showAlert(alertBox, err.message || 'Invalid Alumni ID or password.', 'error');
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Sign In to Network';
    }
  });
}

function initSignupForm() {
  const form = document.getElementById('signup-form');
  if (!form) return;

  const alertBox = document.getElementById('auth-alert');

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = document.getElementById('signup-name').value.trim();
    const alumniId = document.getElementById('signup-rollno')?.value.trim() || '';
    const email = document.getElementById('signup-email')?.value.trim() || '';
    const gradYear = document.getElementById('signup-gradyear').value;
    const degree = document.getElementById('signup-degree')?.value.trim() || 'B.Tech';
    const branch = document.getElementById('signup-branch')?.value.trim() || '';
    const password = document.getElementById('signup-password').value;
    const confirmPassword = document.getElementById('signup-confirm-password')?.value;
    const submitBtn = form.querySelector('button[type="submit"]');

    if (!name || !alumniId || !gradYear || !password) {
      showAlert(alertBox, 'Please complete Name, Alumni ID, Class Year, and Password.', 'error');
      return;
    }

    if (confirmPassword && password !== confirmPassword) {
      document.getElementById('signup-confirm-password')?.setAttribute('aria-invalid', 'true');
      showAlert(alertBox, 'Passwords do not match.', 'error');
      return;
    }
    document.getElementById('signup-confirm-password')?.removeAttribute('aria-invalid');

    if (password.length < 6) {
      document.getElementById('signup-password')?.setAttribute('aria-invalid', 'true');
      showAlert(alertBox, 'Password should be at least 6 characters long.', 'error');
      return;
    }
    document.getElementById('signup-password')?.removeAttribute('aria-invalid');

    try {
      submitBtn.disabled = true;
      submitBtn.textContent = 'Creating Account...';
      showAlert(alertBox, '', 'hidden');

      await signup(email, password, { name, alumniId, rollNo: alumniId, gradYear, degree, branch });
      showToast('Account created! Sign in anytime with your Alumni ID.', 'success');

      setTimeout(() => {
        window.location.href = 'profile.html';
      }, 450);
    } catch (err) {
      console.error(err);
      showAlert(alertBox, err.message || 'Could not register account.', 'error');
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Create Alumni Profile';
    }
  });
}

function initForgotPasswordModal() {
  const trigger = document.getElementById('forgot-password-trigger');
  const modal = document.getElementById('forgot-password-modal');
  const closeBtn = document.getElementById('close-forgot-modal');
  const form = document.getElementById('forgot-password-form');

  if (!trigger || !modal) return;

  trigger.addEventListener('click', (e) => {
    e.preventDefault();
    openAccessibleModal(modal, document.getElementById('forgot-alumni-id') || closeBtn);
  });

  closeBtn?.addEventListener('click', () => closeAccessibleModal(modal));
  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeAccessibleModal(modal);
  });

  form?.addEventListener('submit', (e) => {
    e.preventDefault();
    closeAccessibleModal(modal);
    showToast('Please contact the GIET Alumni Cell with your Alumni ID to reset your password.', 'info');
  });
}

function showAlert(alertEl, message, type = 'error') {
  if (!alertEl) return;
  if (type === 'hidden' || !message) {
    alertEl.className = 'auth-alert';
    alertEl.textContent = '';
    return;
  }
  alertEl.className = `auth-alert show auth-alert-${type}`;
  alertEl.textContent = message;
}
