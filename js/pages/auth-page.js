/**
 * ==========================================================================
 * PAGE LOGIC: AUTH (login.html, signup.html)
 * Signs in strictly with Alumni ID and Password via /api/auth
 * ==========================================================================
 */

import {
  login,
  signup,
  verifyForgotIdentity,
  completeForgotPasswordReset,
  evaluatePasswordPolicy,
  bindPasswordToggles,
  bindPasswordStrengthWidget,
  onAuthStateChange
} from '../auth.js';
import { showToast, openAccessibleModal, closeAccessibleModal } from '../nav.js';

function resolvePostLoginRedirect(user) {
  const params = new URLSearchParams(window.location.search);
  const requestedNext = (params.get('next') || '').trim();
  const safeNext = (/^[a-zA-Z0-9_-]+\.html(?:[?#][^\s]*)?$/i.test(requestedNext) &&
    !requestedNext.includes('..') &&
    !/^(login|signup)\.html/i.test(requestedNext))
    ? requestedNext
    : '';

  if (user?.isAdmin) {
    if (safeNext) return safeNext;
    return 'admin.html';
  }
  if (safeNext && !/^admin\.html/i.test(safeNext)) {
    return safeNext;
  }
  return 'profile.html';
}

document.addEventListener('DOMContentLoaded', () => {
  onAuthStateChange((user) => {
    if (user && !window.location.search.includes('redirect=false')) {
      const params = new URLSearchParams(window.location.search);
      if (params.has('next')) {
        window.location.href = resolvePostLoginRedirect(user);
        return;
      }
      let safeRef = '';
      try {
        if (document.referrer && new URL(document.referrer).origin === window.location.origin) {
          safeRef = document.referrer;
        }
      } catch (_) {}

      if (safeRef && !safeRef.includes('login.html') && !safeRef.includes('signup.html')) {
        window.location.href = resolvePostLoginRedirect(user);
      }
    }
  });

  bindPasswordToggles();
  initLoginForm();
  initSignupForm();
  initForgotPasswordModal();
});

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

    idInput?.removeAttribute('aria-invalid');
    pwdInput?.removeAttribute('aria-invalid');

    if (!alumniId || !password) {
      if (!alumniId) idInput?.setAttribute('aria-invalid', 'true');
      if (!password) pwdInput?.setAttribute('aria-invalid', 'true');
      showAlert(alertBox, 'Please provide both your Alumni ID and password.', 'error');
      (!alumniId ? idInput : pwdInput)?.focus();
      return;
    }

    try {
      submitBtn.disabled = true;
      submitBtn.textContent = 'Signing in...';
      showAlert(alertBox, '', 'hidden');

      const user = await login(alumniId, password);
      const roleNote = user.role === 'super_admin'
        ? 'Super Admin Console'
        : (user.role === 'dept_admin' && user.adminDept ? `${user.adminDept} Admin Studio` : 'GIET Alumni Network');
      showToast(`Welcome, ${user.name || 'GIET Member'} (${roleNote})!`, 'success');

      setTimeout(() => {
        window.location.href = resolvePostLoginRedirect(user);
      }, 450);
    } catch (err) {
      console.error(err);
      pwdInput?.setAttribute('aria-invalid', 'true');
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
  const pwdEl = document.getElementById('signup-password');
  const confirmEl = document.getElementById('signup-confirm-password');
  const rollEl = document.getElementById('signup-rollno');
  const emailEl = document.getElementById('signup-email');
  const gradYearEl = document.getElementById('signup-gradyear');

  bindPasswordStrengthWidget({
    input: pwdEl,
    confirmInput: confirmEl,
    container: document.getElementById('signup-pwd-meter'),
    matchHintEl: document.getElementById('signup-match-hint'),
    getContext: () => ({
      alumniId: rollEl?.value || '',
      email: emailEl?.value || ''
    })
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = document.getElementById('signup-name')?.value.trim() || '';
    const alumniId = rollEl?.value.trim() || '';
    const email = emailEl?.value.trim() || '';
    const gradYearRaw = gradYearEl?.value.trim() || '';
    const gradYear = parseInt(gradYearRaw, 10);
    const degree = document.getElementById('signup-degree')?.value.trim() || 'B.Tech';
    const branch = document.getElementById('signup-branch')?.value.trim() || '';
    const password = pwdEl?.value || '';
    const confirmPassword = confirmEl?.value || '';
    const submitBtn = form.querySelector('button[type="submit"]');

    [document.getElementById('signup-name'), rollEl, emailEl, gradYearEl, pwdEl, confirmEl].forEach(el =>
      el?.removeAttribute('aria-invalid')
    );

    if (!name || !alumniId || !gradYearRaw || !password || !confirmPassword) {
      showAlert(alertBox, 'Please complete Name, Alumni ID, Class Year, and Password.', 'error');
      return;
    }

    if (!Number.isInteger(gradYear) || gradYear < 1990 || gradYear > 2040) {
      gradYearEl?.setAttribute('aria-invalid', 'true');
      showAlert(alertBox, 'Enter a valid Class Year (1990–2040).', 'error');
      gradYearEl?.focus();
      return;
    }

    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      emailEl?.setAttribute('aria-invalid', 'true');
      showAlert(alertBox, 'Enter a valid email address or leave Email blank.', 'error');
      emailEl?.focus();
      return;
    }

    const policy = evaluatePasswordPolicy(password, { confirmPassword, alumniId, email });
    if (!policy.valid) {
      if (password !== confirmPassword && confirmEl) {
        confirmEl.setAttribute('aria-invalid', 'true');
        confirmEl.focus();
      } else if (pwdEl) {
        pwdEl.setAttribute('aria-invalid', 'true');
        pwdEl.focus();
      }
      showAlert(alertBox, policy.error, 'error');
      return;
    }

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
  const alertEl = document.getElementById('forgot-alert');
  const stepPill1 = document.getElementById('forgot-step-pill-1');
  const stepPill2 = document.getElementById('forgot-step-pill-2');

  const verifyForm = document.getElementById('forgot-verify-form');
  const idInput = document.getElementById('forgot-alumni-id');
  const yearInput = document.getElementById('forgot-grad-year');
  const contactInput = document.getElementById('forgot-contact');
  const verifyBtn = document.getElementById('forgot-verify-btn');

  const resetForm = document.getElementById('forgot-reset-form');
  const verifiedText = document.getElementById('forgot-verified-text');
  const expiryBadge = document.getElementById('forgot-expiry-badge');
  const newPwdInput = document.getElementById('forgot-new-password');
  const confirmPwdInput = document.getElementById('forgot-confirm-password');
  const backBtn = document.getElementById('forgot-back-btn');
  const resetBtn = document.getElementById('forgot-reset-btn');

  if (!trigger || !modal || !verifyForm || !resetForm) return;

  const state = {
    resetToken: '',
    alumniId: '',
    expiresAtMs: 0,
    timerId: null
  };

  const refreshStrength = bindPasswordStrengthWidget({
    input: newPwdInput,
    confirmInput: confirmPwdInput,
    container: document.getElementById('forgot-pwd-meter'),
    matchHintEl: document.getElementById('forgot-match-hint'),
    getContext: () => ({ alumniId: state.alumniId || idInput?.value || '' })
  });

  function stopCountdown() {
    if (state.timerId) {
      clearInterval(state.timerId);
      state.timerId = null;
    }
  }

  function startCountdown(seconds) {
    stopCountdown();
    state.expiresAtMs = Date.now() + Math.max(0, Number(seconds || 600)) * 1000;
    const tick = () => {
      const remSec = Math.max(0, Math.ceil((state.expiresAtMs - Date.now()) / 1000));
      const mm = String(Math.floor(remSec / 60)).padStart(2, '0');
      const ss = String(remSec % 60).padStart(2, '0');
      if (expiryBadge) {
        expiryBadge.textContent = remSec > 0 ? `${mm}:${ss}` : 'Expired';
      }
      if (remSec <= 0) {
        stopCountdown();
        state.resetToken = '';
        showAlert(alertEl, 'Your reset session expired. Click Back to verify your identity again.', 'error');
      }
    };
    tick();
    state.timerId = setInterval(tick, 1000);
  }

  function setStep(step) {
    showAlert(alertEl, '', 'hidden');
    if (step === 1) {
      stopCountdown();
      state.resetToken = '';
      if (newPwdInput) newPwdInput.value = '';
      if (confirmPwdInput) confirmPwdInput.value = '';
      refreshStrength();
      verifyForm.hidden = false;
      resetForm.hidden = true;
      stepPill1?.classList.add('is-active');
      stepPill1?.classList.remove('is-done');
      stepPill2?.classList.remove('is-active');
    } else {
      verifyForm.hidden = true;
      resetForm.hidden = false;
      stepPill1?.classList.remove('is-active');
      stepPill1?.classList.add('is-done');
      stepPill2?.classList.add('is-active');
      refreshStrength();
      setTimeout(() => newPwdInput?.focus(), 60);
    }
  }

  function cleanupTransientState() {
    stopCountdown();
    state.resetToken = '';
    if (newPwdInput) newPwdInput.value = '';
    if (confirmPwdInput) confirmPwdInput.value = '';
  }

  function handleModalClose() {
    cleanupTransientState();
    closeAccessibleModal(modal);
  }

  trigger.addEventListener('click', (e) => {
    e.preventDefault();
    setStep(1);
    const loginIdVal = document.getElementById('login-alumni-id')?.value.trim() || '';
    if (idInput && !idInput.value.trim() && loginIdVal) {
      idInput.value = loginIdVal;
    }
    const focusTarget = (idInput && !idInput.value.trim()) ? idInput : (yearInput || closeBtn);
    openAccessibleModal(modal, {
      initialFocusEl: focusTarget,
      triggerEl: trigger,
      onClose: cleanupTransientState
    });
  });

  closeBtn?.addEventListener('click', handleModalClose);

  backBtn?.addEventListener('click', () => {
    setStep(1);
    idInput?.focus();
  });

  verifyForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const alumniId = idInput?.value.trim() || '';
    const gradYearRaw = yearInput?.value.trim() || '';
    const gradYear = parseInt(gradYearRaw, 10);
    const contact = contactInput?.value.trim() || '';

    [idInput, yearInput, contactInput].forEach(el => el?.removeAttribute('aria-invalid'));

    if (!alumniId || !gradYearRaw || !contact) {
      if (!alumniId) idInput?.setAttribute('aria-invalid', 'true');
      if (!gradYearRaw) yearInput?.setAttribute('aria-invalid', 'true');
      if (!contact) contactInput?.setAttribute('aria-invalid', 'true');
      showAlert(alertEl, 'Please fill in your Alumni ID, graduation year, and registered phone or email.', 'error');
      (!alumniId ? idInput : (!gradYearRaw ? yearInput : contactInput))?.focus();
      return;
    }

    if (!Number.isInteger(gradYear) || gradYear < 1990 || gradYear > 2040) {
      yearInput?.setAttribute('aria-invalid', 'true');
      showAlert(alertEl, 'Enter a valid 4-digit graduation year (1990–2040).', 'error');
      yearInput?.focus();
      return;
    }

    const looksLikeEmail = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(contact);
    const digitCount = contact.replace(/\D/g, '').length;
    if (!looksLikeEmail && digitCount < 10) {
      contactInput?.setAttribute('aria-invalid', 'true');
      showAlert(alertEl, 'Enter a valid 10-digit mobile number or registered email address.', 'error');
      contactInput?.focus();
      return;
    }

    try {
      verifyBtn.disabled = true;
      verifyBtn.textContent = 'Verifying...';
      showAlert(alertEl, '', 'hidden');

      const data = await verifyForgotIdentity({ alumniId, gradYear, contact });
      state.resetToken = data.resetToken || '';
      state.alumniId = data.alumniId || alumniId.toUpperCase();
      if (verifiedText) {
        verifiedText.textContent = `Verified: ${state.alumniId}`;
      }
      startCountdown(data.expiresInSec || 600);
      setStep(2);
    } catch (err) {
      showAlert(alertEl, err.message || 'Identity verification failed.', 'error');
    } finally {
      verifyBtn.disabled = false;
      verifyBtn.textContent = 'Verify & Continue';
    }
  });

  resetForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const newPassword = newPwdInput?.value || '';
    const confirmPassword = confirmPwdInput?.value || '';

    newPwdInput?.removeAttribute('aria-invalid');
    confirmPwdInput?.removeAttribute('aria-invalid');

    if (!state.resetToken || Date.now() >= state.expiresAtMs) {
      showAlert(alertEl, 'Your verification expired. Click Back to verify again.', 'error');
      return;
    }

    const policy = evaluatePasswordPolicy(newPassword, {
      confirmPassword,
      alumniId: state.alumniId
    });
    if (!policy.valid) {
      if (newPassword !== confirmPassword && confirmPwdInput) {
        confirmPwdInput.setAttribute('aria-invalid', 'true');
        confirmPwdInput.focus();
      } else if (newPwdInput) {
        newPwdInput.setAttribute('aria-invalid', 'true');
        newPwdInput.focus();
      }
      showAlert(alertEl, policy.error, 'error');
      return;
    }

    try {
      resetBtn.disabled = true;
      resetBtn.textContent = 'Saving Password...';
      showAlert(alertEl, '', 'hidden');

      const result = await completeForgotPasswordReset({
        resetToken: state.resetToken,
        newPassword,
        confirmPassword
      });

      const updatedId = result.alumniId || state.alumniId;
      handleModalClose();

      const loginIdInput = document.getElementById('login-alumni-id');
      const loginPwdInput = document.getElementById('login-password');
      const loginAlert = document.getElementById('auth-alert');
      if (loginIdInput && updatedId) loginIdInput.value = updatedId;
      if (loginPwdInput) loginPwdInput.value = '';
      showAlert(
        loginAlert,
        result.message || 'Password updated and saved! Sign in with your new password.',
        'success'
      );
      showToast('Password updated and saved!', 'success');
      loginPwdInput?.focus();
    } catch (err) {
      showAlert(alertEl, err.message || 'Could not reset password.', 'error');
    } finally {
      resetBtn.disabled = false;
      resetBtn.textContent = 'Save New Password';
    }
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
