/**
 * ==========================================================================
 * PAGE LOGIC: DEPARTMENT CHAT (chat.html)
 * Text-Only Group Chat scoped strictly by Server RBAC (/api/chat)
 * ==========================================================================
 */

import { refreshSession } from '../auth.js';
import {
  getDepartmentChat,
  sendDepartmentChatMessage,
  deleteDepartmentChatMessage
} from '../storage-service.js';
import {
  escapeHTML,
  safeImageURL,
  getFallbackAvatarDataURI,
  showToast
} from '../nav.js';

const POLL_INTERVAL_MS = 4500;
const MAX_MSG_LEN = 1000;

let state = {
  actor: null,
  activeDept: '',
  currentRoom: null,
  rooms: [],
  messages: [],
  hasMore: false,
  pollTimer: null,
  isPolling: false,
  isLoadingOlder: false,
  isSending: false
};

function isNearBottom(container, threshold = 110) {
  if (!container) return true;
  return (container.scrollHeight - container.scrollTop - container.clientHeight) <= threshold;
}

function scrollToBottom(container) {
  if (!container) return;
  container.scrollTop = container.scrollHeight;
  const jumpWrap = document.getElementById('chat-jump-latest-wrap');
  if (jumpWrap) jumpWrap.hidden = true;
}

function formatDayLabel(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Messages';
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);

  const sameDay = (a, b) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();

  if (sameDay(d, today)) return 'Today';
  if (sameDay(d, yesterday)) return 'Yesterday';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function formatTimeLabel(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function showGate({ mode = 'auth', title, desc, primaryHref, primaryLabel, secondaryHref = 'index.html', secondaryLabel = 'Return Home' }) {
  stopPolling();
  document.body.classList.remove('chat-has-session');
  document.getElementById('chat-loading')?.setAttribute('hidden', '');
  document.getElementById('chat-shell')?.setAttribute('hidden', '');

  const gate = document.getElementById('chat-gate');
  if (!gate) return;
  gate.hidden = false;

  const isWarn = mode === 'unmapped' || mode === 'forbidden';
  const iconSvg = isWarn
    ? '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>'
    : '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>';

  gate.innerHTML = `
    <div class="chat-gate-card">
      <div class="chat-gate-icon ${isWarn ? 'is-warn' : ''}" aria-hidden="true">${iconSvg}</div>
      <h1 class="chat-gate-title">${escapeHTML(title)}</h1>
      <p class="chat-gate-desc">${escapeHTML(desc)}</p>
      <div class="chat-gate-actions">
        ${primaryHref ? `<a href="${escapeHTML(primaryHref)}" class="btn btn-primary">${escapeHTML(primaryLabel)}</a>` : ''}
        <a href="${escapeHTML(secondaryHref)}" class="btn btn-outline">${escapeHTML(secondaryLabel)}</a>
      </div>
    </div>
  `;
}

function renderRoleBadgeHtml(msg) {
  if (msg.senderRole === 'super_admin') {
    return '<span class="chat-role-badge is-super">Super Admin</span>';
  }
  if (msg.senderRole === 'dept_admin') {
    return '<span class="chat-role-badge is-dept">Department Rep / Admin</span>';
  }
  if (msg.senderGradYear) {
    return `<span class="chat-batch-pill">Class of '${escapeHTML(String(msg.senderGradYear).slice(-2))}</span>`;
  }
  return '';
}

function renderMessageCardHtml(msg) {
  const isOwn = Boolean(state.actor?.uid && msg.senderUid === state.actor.uid);
  const isAdminSender = msg.senderRole === 'super_admin' || msg.senderRole === 'dept_admin';
  const fallbackAvatar = getFallbackAvatarDataURI(msg.senderName || 'GIET');
  const avatarUrl = msg.senderRole === 'alumni'
    ? safeImageURL(msg.senderPhotoUrl, fallbackAvatar)
    : 'giet-logo.webp';
  const canLinkProfile = msg.senderRole === 'alumni' && Boolean(msg.senderUid);
  const profileUrl = `profile.html?id=${encodeURIComponent(msg.senderUid)}`;

  const avatarMarkup = canLinkProfile
    ? `<a href="${escapeHTML(profileUrl)}" class="chat-msg-avatar-link" aria-label="View profile of ${escapeHTML(msg.senderName)}">
         <img src="${escapeHTML(avatarUrl)}" data-fallback="${escapeHTML(fallbackAvatar)}" alt="${escapeHTML(msg.senderName)}" class="chat-msg-avatar" loading="lazy" />
       </a>`
    : `<div class="chat-msg-avatar-box">
         <img src="${escapeHTML(avatarUrl)}" data-fallback="${escapeHTML(fallbackAvatar)}" alt="${escapeHTML(msg.senderName)}" class="chat-msg-avatar" loading="lazy" />
       </div>`;

  const senderNameMarkup = canLinkProfile
    ? `<a href="${escapeHTML(profileUrl)}" class="chat-sender-name">${escapeHTML(msg.senderName)}</a>`
    : `<span class="chat-sender-name">${escapeHTML(msg.senderName)}</span>`;

  const deleteBtnMarkup = msg.canDelete
    ? `<button type="button" class="chat-msg-delete-btn" data-delete-id="${escapeHTML(msg.id)}" aria-label="Delete message from ${escapeHTML(msg.senderName)}" title="Delete message">
         <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
       </button>`
    : '';

  return `
    <article class="chat-msg-row ${isOwn ? 'is-own' : ''} ${isAdminSender ? 'is-admin-msg' : ''}" data-msg-id="${escapeHTML(msg.id)}">
      ${avatarMarkup}
      <div class="chat-msg-body-wrap">
        <div class="chat-msg-meta">
          <div class="chat-msg-sender-group">
            ${senderNameMarkup}
            ${renderRoleBadgeHtml(msg)}
            ${isOwn ? '<span class="chat-you-tag">You</span>' : ''}
          </div>
          <div class="chat-msg-actions">
            <time class="chat-msg-time" datetime="${escapeHTML(msg.createdAt)}">${escapeHTML(formatTimeLabel(msg.createdAt))}</time>
            ${deleteBtnMarkup}
          </div>
        </div>
        <p class="chat-msg-text">${escapeHTML(msg.message)}</p>
      </div>
    </article>
  `;
}

function attachMessageHandlers() {
  const listEl = document.getElementById('chat-messages-list');
  if (!listEl) return;

  listEl.querySelectorAll('.chat-msg-avatar').forEach(img => {
    if (img.dataset.fbBound === '1') return;
    img.dataset.fbBound = '1';
    img.addEventListener('error', () => {
      const fb = img.getAttribute('data-fallback');
      if (fb && img.src !== fb) img.src = fb;
    }, { once: true });
  });

  listEl.querySelectorAll('.chat-msg-delete-btn').forEach(btn => {
    if (btn.dataset.delBound === '1') return;
    btn.dataset.delBound = '1';
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-delete-id');
      if (!id) return;
      if (!window.confirm('Delete this message from Department Chat?')) return;
      try {
        btn.disabled = true;
        await deleteDepartmentChatMessage(id);
        state.messages = state.messages.filter(m => m.id !== id);
        renderMessages({ preserveScroll: true });
        showToast('Message deleted.', 'info');
      } catch (err) {
        showToast(err.message || 'Could not delete message.', 'danger');
        btn.disabled = false;
      }
    });
  });
}

function renderMessages({ scrollBehavior = 'none', preserveScroll = false } = {}) {
  const scrollContainer = document.getElementById('chat-messages-scroll');
  const listEl = document.getElementById('chat-messages-list');
  const emptyEl = document.getElementById('chat-empty-state');
  const olderWrap = document.getElementById('chat-load-older-wrap');
  if (!listEl || !scrollContainer) return;

  const prevScrollTop = scrollContainer.scrollTop;

  if (olderWrap) {
    olderWrap.hidden = !state.hasMore || !state.messages.length;
  }

  if (!state.messages.length) {
    listEl.innerHTML = '';
    if (emptyEl) emptyEl.hidden = false;
    return;
  }

  if (emptyEl) emptyEl.hidden = true;

  let lastDayKey = '';
  const htmlParts = [];
  for (const msg of state.messages) {
    const dayLabel = formatDayLabel(msg.createdAt);
    if (dayLabel !== lastDayKey) {
      lastDayKey = dayLabel;
      htmlParts.push(`<div class="chat-date-divider"><span>${escapeHTML(dayLabel)}</span></div>`);
    }
    htmlParts.push(renderMessageCardHtml(msg));
  }

  listEl.innerHTML = htmlParts.join('');
  attachMessageHandlers();

  if (scrollBehavior === 'bottom') {
    scrollToBottom(scrollContainer);
  } else if (preserveScroll) {
    scrollContainer.scrollTop = prevScrollTop;
  }
}

function renderRoomHeader() {
  const room = state.currentRoom || {};
  const actor = state.actor || {};

  const codeEl = document.getElementById('chat-room-code');
  const titleEl = document.getElementById('chat-room-title');
  const branchesEl = document.getElementById('chat-room-branches');
  const actorPill = document.getElementById('chat-actor-pill');
  const inputEl = document.getElementById('chat-input');

  if (codeEl) codeEl.textContent = room.key || state.activeDept || 'DEPT';
  if (titleEl) titleEl.textContent = room.name ? `${room.name}` : 'Department Chat';
  if (branchesEl) {
    const branchesText = Array.isArray(room.branches) && room.branches.length
      ? room.branches.join(' • ')
      : '';
    branchesEl.textContent = branchesText;
  }
  if (actorPill) {
    if (actor.role === 'super_admin') {
      actorPill.className = 'chat-actor-pill is-super';
      actorPill.textContent = 'Super Admin • All Departments';
    } else if (actor.role === 'dept_admin') {
      actorPill.className = 'chat-actor-pill is-dept';
      actorPill.textContent = `Department Rep / Admin • ${actor.adminDept || state.activeDept}`;
    } else {
      actorPill.className = 'chat-actor-pill';
      actorPill.textContent = `Alumni • ${state.activeDept}`;
    }
  }
  if (inputEl) {
    const deptLabel = room.key || state.activeDept || 'department';
    inputEl.placeholder = window.innerWidth <= 640
      ? `Message ${deptLabel} room...`
      : `Message ${deptLabel} room... (Enter to send, Shift+Enter for new line)`;
  }
}

function renderSuperAdminSwitcher() {
  const isSuper = state.actor?.role === 'super_admin';
  const grid = document.getElementById('chat-workspace-grid');
  const sidebar = document.getElementById('chat-dept-sidebar');
  const listEl = document.getElementById('chat-dept-list');
  const totalEl = document.getElementById('chat-rooms-total');
  const selectWrap = document.getElementById('chat-dept-select-wrap');
  const selectEl = document.getElementById('chat-dept-select');

  if (!isSuper) {
    grid?.classList.add('is-single-room');
    if (sidebar) sidebar.hidden = true;
    if (selectWrap) selectWrap.hidden = true;
    return;
  }

  grid?.classList.remove('is-single-room');
  if (sidebar) sidebar.hidden = false;
  if (selectWrap) selectWrap.hidden = false;
  if (totalEl) totalEl.textContent = `${state.rooms.length} Rooms`;

  if (listEl) {
    listEl.innerHTML = state.rooms.map(r => `
      <button type="button" class="chat-dept-item ${r.key === state.activeDept ? 'is-active' : ''}" data-dept="${escapeHTML(r.key)}">
        <div class="chat-dept-item-main">
          <div class="chat-dept-item-top">
            <span class="chat-dept-item-key">${escapeHTML(r.key)}</span>
            <span class="chat-dept-item-name">${escapeHTML(r.name)}</span>
          </div>
          <div class="chat-dept-item-branches">${escapeHTML(r.shortLabel || '')}</div>
        </div>
        <span class="chat-dept-msg-count">${Number(r.messageCount || 0)}</span>
      </button>
    `).join('');

    listEl.querySelectorAll('.chat-dept-item').forEach(btn => {
      btn.addEventListener('click', () => {
        const nextDept = btn.getAttribute('data-dept');
        if (nextDept && nextDept !== state.activeDept) {
          loadRoom(nextDept);
        }
      });
    });
  }

  if (selectEl) {
    selectEl.innerHTML = state.rooms.map(r => `
      <option value="${escapeHTML(r.key)}" ${r.key === state.activeDept ? 'selected' : ''}>
        ${escapeHTML(r.key)} — ${escapeHTML(r.name)} (${Number(r.messageCount || 0)})
      </option>
    `).join('');
  }
}

async function loadRoom(deptKey = '') {
  stopPolling();
  try {
    const data = await getDepartmentChat({ dept: deptKey, limit: 50 });
    state.actor = data.actor;
    state.activeDept = data.activeDept;
    state.currentRoom = data.currentRoom;
    state.rooms = data.rooms || [];
    state.messages = data.messages || [];
    state.hasMore = Boolean(data.hasMore);

    if (state.actor?.role === 'super_admin' && state.activeDept) {
      const nextUrl = new URL(window.location.href);
      nextUrl.searchParams.set('dept', state.activeDept);
      window.history.replaceState({}, '', nextUrl.toString());
    }

    document.getElementById('chat-loading')?.setAttribute('hidden', '');
    document.getElementById('chat-gate')?.setAttribute('hidden', '');
    document.getElementById('chat-shell')?.removeAttribute('hidden');
    document.body.classList.add('chat-has-session');

    renderRoomHeader();
    renderSuperAdminSwitcher();
    renderMessages({ scrollBehavior: 'bottom' });
    startPolling();
  } catch (err) {
    handleChatLoadError(err);
  }
}

function handleChatLoadError(err) {
  const status = Number(err?.status || 0);
  const code = err?.code || err?.data?.code || '';

  if (status === 401) {
    showGate({
      mode: 'auth',
      title: 'Sign In to Join Department Chat',
      desc: 'Department Chat is a private text-only room for verified GIET University Alumni, Department Representatives, and the Super Admin.',
      primaryHref: 'login.html?next=chat.html',
      primaryLabel: 'Sign In with Alumni ID'
    });
    return;
  }

  if (status === 403 && (code === 'UNMAPPED_DEPARTMENT' || /not have a mapped academic/i.test(err?.message || ''))) {
    showGate({
      mode: 'unmapped',
      title: 'Academic Department Not Mapped Yet',
      desc: err.message || 'Your alumni profile does not currently specify a branch mapped to a department room. Update your academic branch in My Profile or contact Admin.',
      primaryHref: 'profile.html',
      primaryLabel: 'Update Academic Branch',
      secondaryHref: 'directory.html',
      secondaryLabel: 'Alumni Directory'
    });
    return;
  }

  showGate({
    mode: 'forbidden',
    title: 'Access Restricted',
    desc: err?.message || 'Unable to open this department chat room right now.',
    primaryHref: 'index.html',
    primaryLabel: 'Back to Home'
  });
}

async function pollNewMessages() {
  if (document.hidden || state.isPolling || !state.activeDept || !state.actor) return;
  state.isPolling = true;
  try {
    const lastMsg = state.messages[state.messages.length - 1];
    const afterCursor = lastMsg?.id || '';
    const scrollContainer = document.getElementById('chat-messages-scroll');
    const wasNearBottom = isNearBottom(scrollContainer);

    const data = await getDepartmentChat({
      dept: state.activeDept,
      after: afterCursor,
      limit: 50
    });

    if (Array.isArray(data.rooms) && data.rooms.length) {
      state.rooms = data.rooms;
      if (state.actor?.role === 'super_admin') renderSuperAdminSwitcher();
    }

    let changed = false;
    if (Array.isArray(data.deletedIds) && data.deletedIds.length) {
      const delSet = new Set(data.deletedIds);
      const beforeLen = state.messages.length;
      state.messages = state.messages.filter(m => !delSet.has(m.id));
      if (state.messages.length !== beforeLen) changed = true;
    }

    const existingIds = new Set(state.messages.map(m => m.id));
    const incoming = (data.messages || []).filter(m => !existingIds.has(m.id));
    if (incoming.length) {
      state.messages.push(...incoming);
      changed = true;
    }

    if (changed) {
      renderMessages({ scrollBehavior: wasNearBottom ? 'bottom' : 'none', preserveScroll: !wasNearBottom });
      const jumpWrap = document.getElementById('chat-jump-latest-wrap');
      if (!wasNearBottom && incoming.length && jumpWrap) {
        jumpWrap.hidden = false;
      }
    }
  } catch (err) {
    if (err?.status === 401) {
      handleChatLoadError(err);
    }
  } finally {
    state.isPolling = false;
  }
}

function startPolling() {
  stopPolling();
  state.pollTimer = window.setInterval(pollNewMessages, POLL_INTERVAL_MS);
}

function stopPolling() {
  if (state.pollTimer) {
    clearInterval(state.pollTimer);
    state.pollTimer = null;
  }
}

function bindUIEvents() {
  const scrollContainer = document.getElementById('chat-messages-scroll');
  const jumpBtn = document.getElementById('chat-jump-latest-btn');
  const olderBtn = document.getElementById('chat-load-older-btn');
  const selectEl = document.getElementById('chat-dept-select');
  const form = document.getElementById('chat-composer-form');
  const input = document.getElementById('chat-input');
  const charCountEl = document.getElementById('chat-char-count');
  const sendBtn = document.getElementById('chat-send-btn');

  scrollContainer?.addEventListener('scroll', () => {
    const jumpWrap = document.getElementById('chat-jump-latest-wrap');
    if (jumpWrap && isNearBottom(scrollContainer)) {
      jumpWrap.hidden = true;
    }
  }, { passive: true });

  jumpBtn?.addEventListener('click', () => {
    scrollToBottom(scrollContainer);
  });

  selectEl?.addEventListener('change', (e) => {
    const nextDept = e.target.value;
    if (nextDept && nextDept !== state.activeDept) {
      loadRoom(nextDept);
    }
  });

  olderBtn?.addEventListener('click', async () => {
    if (state.isLoadingOlder || !state.hasMore || !state.messages.length) return;
    state.isLoadingOlder = true;
    olderBtn.disabled = true;
    olderBtn.textContent = 'Loading...';

    try {
      const oldestId = state.messages[0].id;
      const prevHeight = scrollContainer?.scrollHeight || 0;
      const data = await getDepartmentChat({
        dept: state.activeDept,
        before: oldestId,
        limit: 50
      });

      const existingIds = new Set(state.messages.map(m => m.id));
      const olderMsgs = (data.messages || []).filter(m => !existingIds.has(m.id));
      state.messages = [...olderMsgs, ...state.messages];
      state.hasMore = Boolean(data.hasMore);

      renderMessages();
      if (scrollContainer) {
        const newHeight = scrollContainer.scrollHeight;
        scrollContainer.scrollTop = Math.max(0, newHeight - prevHeight);
      }
    } catch (err) {
      showToast(err.message || 'Could not load older messages.', 'danger');
    } finally {
      state.isLoadingOlder = false;
      olderBtn.disabled = false;
      olderBtn.textContent = 'Load older messages';
    }
  });

  const syncInputMetrics = () => {
    if (!input) return;
    input.style.height = 'auto';
    const nextHeight = Math.min(120, Math.max(44, input.scrollHeight));
    input.style.height = `${nextHeight}px`;
    input.style.overflowY = input.scrollHeight > 120 ? 'auto' : 'hidden';
    const len = input.value.length;
    if (charCountEl) {
      charCountEl.textContent = len > 0 ? `${len}/${MAX_MSG_LEN}` : '';
      charCountEl.classList.toggle('is-near-limit', len >= MAX_MSG_LEN - 80);
    }
  };

  input?.addEventListener('input', syncInputMetrics);
  input?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      form?.requestSubmit();
    }
  });

  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (state.isSending || !input || !state.activeDept) return;

    const text = input.value.trim();
    if (!text) {
      showToast('Please type a message before sending.', 'warning');
      input.focus();
      return;
    }

    state.isSending = true;
    if (sendBtn) sendBtn.disabled = true;

    try {
      const res = await sendDepartmentChatMessage({
        department: state.activeDept,
        message: text
      });
      input.value = '';
      syncInputMetrics();

      if (res?.message) {
        const exists = state.messages.some(m => m.id === res.message.id);
        if (!exists) {
          state.messages.push(res.message);
        }
        renderMessages({ scrollBehavior: 'bottom' });
      }
      await pollNewMessages();
    } catch (err) {
      showToast(err.message || 'Unable to send message.', 'danger');
    } finally {
      state.isSending = false;
      if (sendBtn) sendBtn.disabled = false;
      input?.focus();
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && state.activeDept && state.actor) {
      pollNewMessages();
    }
  });

  window.addEventListener('beforeunload', stopPolling);
}

document.addEventListener('DOMContentLoaded', async () => {
  bindUIEvents();
  const user = await refreshSession().catch(() => null);
  if (!user?.uid) {
    showGate({
      mode: 'auth',
      title: 'Sign In to Join Department Chat',
      desc: 'Department Chat is a private text-only discussion space for verified GIET University Alumni, Department Representatives, and the Super Admin.',
      primaryHref: 'login.html?next=chat.html',
      primaryLabel: 'Sign In with Alumni ID'
    });
    return;
  }

  const params = new URLSearchParams(window.location.search);
  const initialDept = (params.get('dept') || '').trim();
  await loadRoom(initialDept);
});
