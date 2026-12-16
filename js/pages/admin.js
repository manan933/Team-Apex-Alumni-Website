/**
 * ==========================================================================
 * UNIFIED WEBSITE MANAGEMENT STUDIO (admin.html)
 * Select any website section -> Add / Edit / Delete -> Updates Turso DB live
 * ==========================================================================
 */

import {
  adminGetOverview,
  adminGetSection,
  adminSaveItem,
  adminDeleteItem,
  adminBulkImportAlumni,
  adminGetSheetSyncStatus,
  adminSyncGoogleSheetNow,
  uploadProfilePhoto
} from '../storage-service.js';
import { showToast, escapeHTML, safeImageURL } from '../nav.js';

const SECTION_SCHEMAS = {
  alumni: {
    group: 'People & Moderation',
    title: 'Alumni Directory',
    desc: 'Add, edit, feature in Spotlight, delete individual alumni, or bulk import your college spreadsheet.',
    idKey: 'uid',
    allowCreate: true,
    showBulkImport: true,
    fields: [
      { key: 'name', label: 'Full Name *', type: 'text', required: true },
      { key: 'rollNo', label: 'Alumni ID *', type: 'text', required: true, placeholder: 'Used for alumnus login' },
      { key: 'email', label: 'Email ID (Optional)', type: 'email' },
      { key: 'password', label: 'Login Password (set/reset)', type: 'text', placeholder: 'Leave blank to keep existing' },
      { key: 'gradYear', label: 'Graduation Year', type: 'number', placeholder: 'e.g. 2022' },
      { key: 'degree', label: 'Programme', type: 'text', placeholder: 'e.g. BTECH, MTECH, MBA' },
      { key: 'branch', label: 'Course / Branch', type: 'text', placeholder: 'e.g. CSE, EE, MECH' },
      { key: 'jobTitle', label: 'Current Role / Job Title', type: 'text' },
      { key: 'company', label: 'Company / Organization', type: 'text' },
      { key: 'industry', label: 'Industry Domain', type: 'text', placeholder: 'e.g. Software & IT' },
      { key: 'city', label: 'City', type: 'text' },
      { key: 'linkedin', label: 'LinkedIn URL', type: 'url' },
      { key: 'photoURL', label: 'Profile Picture URL', type: 'image' },
      { key: 'bio', label: 'Bio / Notes', type: 'textarea', full: true },
      { key: 'featured', label: 'Feature on Home Alumni Spotlight', type: 'checkbox' },
      { key: 'verified', label: 'Verified Alumni Badge', type: 'checkbox', default: true }
    ]
  },
  submissions: {
    group: 'People & Moderation',
    title: 'Stories Moderation Queue',
    desc: 'Approve pending community articles, edit copy, or add/delete stories directly.',
    idKey: 'id',
    allowCreate: true,
    fields: [
      { key: 'title', label: 'Story Title *', type: 'text', required: true, full: true },
      { key: 'category', label: 'Category', type: 'select', options: ['Achievement', 'Career', 'Campus', 'Events', 'Startups', 'Awards', 'Research', 'Announcements'] },
      { key: 'status', label: 'Publish Status', type: 'select', options: ['approved', 'pending', 'rejected'] },
      { key: 'authorName', label: 'Author Name', type: 'text', placeholder: 'GIET Editorial Board' },
      { key: 'authorRole', label: 'Author Role', type: 'text' },
      { key: 'imageURL', label: 'Cover Image', type: 'image', full: true },
      { key: 'excerpt', label: 'Short Excerpt', type: 'text', full: true },
      { key: 'body', label: 'Full Story Body', type: 'textarea', full: true }
    ]
  },
  news_featured: {
    group: 'News & Gazette Sections',
    title: 'News: Featured Stories',
    desc: 'Controls the hero bento lead & side featured stories at the top of news.html.',
    idKey: 'id',
    fields: [
      { key: 'title', label: 'Headline *', type: 'text', required: true, full: true },
      { key: 'category', label: 'Category', type: 'text', placeholder: 'Achievement / Campus' },
      { key: 'badgeText', label: 'Feature Badge Tag', type: 'text', placeholder: 'ACADEMIC RECOGNITION' },
      { key: 'organizerOrRole', label: 'Byline', type: 'text', placeholder: 'By Editorial Board' },
      { key: 'sortOrder', label: 'Display Order', type: 'number', placeholder: '1' },
      { key: 'imageURL', label: 'Feature Image', type: 'image', full: true },
      { key: 'description', label: 'Short Excerpt', type: 'text', full: true },
      { key: 'body', label: 'Full Story Text', type: 'textarea', full: true }
    ]
  },
  news_essay: {
    group: 'News & Gazette Sections',
    title: 'News: Stories & Essays',
    desc: 'Controls the 3-column Stories & Essays grid on news.html.',
    idKey: 'id',
    fields: [
      { key: 'title', label: 'Article Title *', type: 'text', required: true, full: true },
      { key: 'badgeText', label: 'Kicker Label', type: 'text', placeholder: 'AEROSPACE & PHYSICS' },
      { key: 'category', label: 'Category', type: 'text', placeholder: 'Research' },
      { key: 'organizerOrRole', label: 'Author / Dept', type: 'text' },
      { key: 'sortOrder', label: 'Order', type: 'number' },
      { key: 'imageURL', label: 'Cover Image', type: 'image', full: true },
      { key: 'description', label: 'Summary', type: 'text', full: true },
      { key: 'body', label: 'Full Article', type: 'textarea', full: true }
    ]
  },
  news_project: {
    group: 'News & Gazette Sections',
    title: 'News: Student Projects & Highlights',
    desc: 'Controls the Student Projects & Highlights cards on news.html.',
    idKey: 'id',
    fields: [
      { key: 'title', label: 'Project Title *', type: 'text', required: true, full: true },
      { key: 'badgeText', label: 'Lab / Club Badge', type: 'text', placeholder: 'ROBOTICS & DRONE CLUB' },
      { key: 'category', label: 'Category', type: 'text', placeholder: 'Research' },
      { key: 'organizerOrRole', label: 'Team / Department', type: 'text' },
      { key: 'sortOrder', label: 'Order', type: 'number' },
      { key: 'imageURL', label: 'Project Photo', type: 'image', full: true },
      { key: 'description', label: 'Short Summary', type: 'text', full: true },
      { key: 'body', label: 'Full Details', type: 'textarea', full: true }
    ]
  },
  news_highlight: {
    group: 'News & Gazette Sections',
    title: 'News: Campus Highlights',
    desc: 'Controls the Campus Highlights photo cards on news.html.',
    idKey: 'id',
    fields: [
      { key: 'title', label: 'Heading *', type: 'text', required: true },
      { key: 'badgeText', label: 'Eyebrow Tag', type: 'text', placeholder: 'FOUNDED 1997' },
      { key: 'sortOrder', label: 'Order', type: 'number' },
      { key: 'imageURL', label: 'Image', type: 'image', full: true },
      { key: 'description', label: 'Description', type: 'textarea', full: true }
    ]
  },
  news_spotlight: {
    group: 'News & Gazette Sections',
    title: 'News: Alumni Spotlight Feature',
    desc: 'Featured full-width alumni spotlight card on news.html.',
    idKey: 'id',
    fields: [
      { key: 'title', label: 'Alumni Name *', type: 'text', required: true },
      { key: 'subtitle', label: 'Role & Company', type: 'text', placeholder: 'Software Engineer, Amazon' },
      { key: 'badgeText', label: 'Degree Line', type: 'text', placeholder: 'B.Tech CSE · GIET University' },
      { key: 'imageURL', label: 'Portrait Photo', type: 'image' },
      { key: 'description', label: 'Quote', type: 'textarea', full: true },
      { key: 'body', label: 'Full Story Body', type: 'textarea', full: true }
    ]
  },
  placement: {
    group: 'News & Gazette Sections',
    title: 'Placements Directory',
    desc: 'Manage placement highlights & alumni career directory shown on news.html.',
    idKey: 'id',
    fields: [
      { key: 'title', label: 'Student / Alumnus Name *', type: 'text', required: true },
      { key: 'companyOrOrg', label: 'Company Name *', type: 'text', required: true },
      { key: 'subtitle', label: 'Branch / Designation', type: 'text' },
      { key: 'category', label: 'Department Tag', type: 'text', placeholder: 'CSE / Core & Safety' },
      { key: 'batchLabel', label: 'Batch Year Label', type: 'text', placeholder: 'Batch: 2018–2022' },
      { key: 'badgeText', label: 'Highlight Pill', type: 'text', placeholder: 'Cloud & Backend' },
      { key: 'sortOrder', label: 'Display Order', type: 'number' },
      { key: 'imageURL', label: 'Portrait Photo', type: 'image' }
    ]
  },
  key_highlight: {
    group: 'News & Gazette Sections',
    title: 'Key Highlights Strip',
    desc: 'Controls the 6-tile Key Highlights strip on news.html.',
    idKey: 'id',
    fields: [
      { key: 'badgeText', label: 'Icon / Emoji', type: 'text', placeholder: '🎓' },
      { key: 'title', label: 'Stat / Title *', type: 'text', required: true },
      { key: 'description', label: 'Subtitle', type: 'text' },
      { key: 'sortOrder', label: 'Order', type: 'number' }
    ]
  },
  timeline: {
    group: 'News & Gazette Sections',
    title: 'Campus Timeline',
    desc: 'Add or remove chronological milestones on news.html.',
    idKey: 'id',
    fields: [
      { key: 'dateLabel', label: 'Date / Year Label *', type: 'text', required: true, placeholder: 'OCT 2026' },
      { key: 'badgeText', label: 'Icon / Emoji', type: 'text', placeholder: '🎓' },
      { key: 'title', label: 'Milestone Title *', type: 'text', required: true, full: true },
      { key: 'description', label: 'Details', type: 'textarea', full: true },
      { key: 'sortOrder', label: 'Order', type: 'number' }
    ]
  },
  event_upcoming: {
    group: 'Events, Videos & Giving',
    title: 'Upcoming Events',
    desc: 'Add or update upcoming campus gatherings, reunions, or fests shown on events.html.',
    idKey: 'id',
    fields: [
      { key: 'title', label: 'Event Name *', type: 'text', required: true },
      { key: 'dateLabel', label: 'Date (e.g. NOV 20, 2026)', type: 'text' },
      { key: 'timeLabel', label: 'Time Schedule', type: 'text', placeholder: '9:00 AM – 6:00 PM' },
      { key: 'location', label: 'Venue', type: 'text' },
      { key: 'organizerOrRole', label: 'Organizer', type: 'text' },
      { key: 'statusBadge', label: 'Status Pill', type: 'text', placeholder: 'Open to All Alumni & Students' },
      { key: 'imageURL', label: 'Cover Photo', type: 'image', full: true },
      { key: 'description', label: 'Event Description', type: 'textarea', full: true }
    ]
  },
  event_past: {
    group: 'Events, Videos & Giving',
    title: 'Past Events & Media',
    desc: 'Manage past campus celebrations and YouTube/Instagram media highlights on events.html.',
    idKey: 'id',
    fields: [
      { key: 'title', label: 'Event Title *', type: 'text', required: true },
      { key: 'dateLabel', label: 'Date (e.g. MAR 15, 2026)', type: 'text' },
      { key: 'timeLabel', label: 'Time', type: 'text' },
      { key: 'location', label: 'Venue', type: 'text' },
      { key: 'organizerOrRole', label: 'Hosts / Guests', type: 'text' },
      { key: 'mediaUrl', label: 'YouTube or Instagram URL', type: 'url', placeholder: 'https://youtu.be/...' },
      { key: 'imageURL', label: 'Cover Image', type: 'image', full: true },
      { key: 'description', label: 'Description', type: 'textarea', full: true }
    ]
  },
  video: {
    group: 'Events, Videos & Giving',
    title: 'Video Gallery',
    desc: 'Controls videos on videos.html and Home Video Highlights.',
    idKey: 'id',
    fields: [
      { key: 'title', label: 'Video Title *', type: 'text', required: true },
      { key: 'category', label: 'Category', type: 'text', placeholder: 'Events / Campus Life / Reunions' },
      { key: 'embedId', label: 'YouTube Video URL or ID *', type: 'text', required: true, placeholder: 'https://youtu.be/... or kbz_m7rsxtg' },
      { key: 'dateLabel', label: 'Date (YYYY-MM-DD)', type: 'text', placeholder: '2026-03-15' },
      { key: 'imageURL', label: 'Thumbnail Image', type: 'image', full: true },
      { key: 'description', label: 'Description', type: 'textarea', full: true }
    ]
  },
  donor: {
    group: 'Events, Videos & Giving',
    title: 'Verified Donors Honor Roll',
    desc: 'Controls donor cards and totals shown on donate.html.',
    idKey: 'id',
    fields: [
      { key: 'title', label: 'Donor / Association Name *', type: 'text', required: true },
      { key: 'amountInr', label: 'Amount (INR ₹) *', type: 'number', required: true },
      { key: 'subtitle', label: 'Purpose / Item Supported', type: 'text', placeholder: 'Student Scholarship Fund' },
      { key: 'batchLabel', label: 'Batch Year', type: 'text', placeholder: '2021-22' },
      { key: 'companyOrOrg', label: 'Organization', type: 'text' },
      { key: 'location', label: 'Location', type: 'text' },
      { key: 'badgeText', label: 'Type (Alumni Contribution / Equipment)', type: 'text' },
      { key: 'imageURL', label: 'Donor Photo', type: 'image' }
    ]
  },
  donations: {
    group: 'Events, Videos & Giving',
    title: 'Live Pledges Ledger',
    desc: 'Review or delete online pledges submitted through the donate.html confirmation modal.',
    idKey: 'id',
    allowCreate: false,
    fields: []
  },
  home_ticker: {
    group: 'Homepage Dynamic Areas',
    title: 'Home Hero Marquee Ticker',
    desc: 'Manage scrolling highlights below the hero on index.html.',
    idKey: 'id',
    fields: [
      { key: 'title', label: 'Ticker Text *', type: 'text', required: true, full: true, placeholder: "Shakti Prasad Pattnaik ('18) • Amazon" },
      { key: 'sortOrder', label: 'Order', type: 'number' }
    ]
  },
  home_voice: {
    group: 'Homepage Dynamic Areas',
    title: 'Home Alumni Voices Carousel',
    desc: 'Manage quotes and portraits displayed in Forever Connected, Forever Proud.',
    idKey: 'id',
    fields: [
      { key: 'title', label: 'Alumni Name *', type: 'text', required: true },
      { key: 'subtitle', label: 'Batch & Role Line', type: 'text', placeholder: "Class of '18 • Engineer, Amazon" },
      { key: 'location', label: 'Hub Pill Label', type: 'text', placeholder: 'Bengaluru, India' },
      { key: 'externalUrl', label: 'Profile Link (optional)', type: 'text', placeholder: 'profile.html?id=...' },
      { key: 'imageURL', label: 'Portrait Photo', type: 'image', full: true },
      { key: 'body', label: 'Quote Text *', type: 'textarea', required: true, full: true }
    ]
  },
  home_hub: {
    group: 'Homepage Dynamic Areas',
    title: 'Home Regional Hubs',
    desc: 'Manage regional hub cards shown on the India network map.',
    idKey: 'id',
    fields: [
      { key: 'title', label: 'Hub City Names *', type: 'text', required: true },
      { key: 'subtitle', label: 'Region Label', type: 'text', placeholder: 'Odisha Hub' },
      { key: 'externalUrl', label: 'Directory Filter URL', type: 'text', placeholder: 'directory.html?q=Bengaluru' },
      { key: 'sortOrder', label: 'Order', type: 'number' }
    ]
  },
  home_stat: {
    group: 'Homepage Dynamic Areas',
    title: 'Home Counter Overrides',
    desc: 'Optional numeric overrides (use ID: stat-alumni, stat-cities, stat-donors, stat-years).',
    idKey: 'id',
    fields: [
      { key: 'id', label: 'Stat Key (stat-alumni / stat-cities / stat-donors / stat-years) *', type: 'text', required: true },
      { key: 'title', label: 'Label Note', type: 'text' },
      { key: 'amountInr', label: 'Number Override (0 = automatic)', type: 'number', required: true }
    ]
  },
  home_giving: {
    group: 'Homepage Dynamic Areas',
    title: 'Home Giving Callout Banner',
    desc: 'Edit bottom dark banner heading, description, and CTA on index.html.',
    idKey: 'id',
    fields: [
      { key: 'title', label: 'Heading *', type: 'text', required: true, full: true },
      { key: 'badgeText', label: 'Button Label', type: 'text', placeholder: 'Support GIET Students →' },
      { key: 'externalUrl', label: 'Button URL', type: 'text', placeholder: 'donate.html' },
      { key: 'description', label: 'Subtitle Text', type: 'textarea', full: true }
    ]
  },
  subscribers: {
    group: 'Homepage Dynamic Areas',
    title: 'Newsletter Subscribers',
    desc: 'Emails collected via the footer subscription box across all pages.',
    idKey: 'id',
    allowCreate: false,
    fields: []
  }
};

let currentSection = 'alumni';
let currentItems = [];
let currentTotalItems = 0;
let currentPage = 1;
let currentTotalPages = 1;
let adminSearchTimer = null;
let editingItemId = null;

document.addEventListener('DOMContentLoaded', () => {
  initSectionPicker();
  initSheetSync();
  initBulkImporter();
  switchSection('alumni');
  refreshOverview();
});

function initSectionPicker() {
  const selectEl = document.getElementById('admin-section-select');
  const sidebarEl = document.getElementById('admin-quick-sidebar');

  // Build grouped quick sidebar links
  if (sidebarEl) {
    const groups = {};
    Object.entries(SECTION_SCHEMAS).forEach(([key, cfg]) => {
      if (!groups[cfg.group]) groups[cfg.group] = [];
      groups[cfg.group].push([key, cfg]);
    });

    sidebarEl.innerHTML = Object.entries(groups).map(([groupName, entries]) => `
      <div class="admin-sidebar-group-title">${escapeHTML(groupName)}</div>
      ${entries.map(([key, cfg]) => `
        <button type="button" class="admin-nav-item" data-section="${escapeHTML(key)}">
          <span>${escapeHTML(cfg.title)}</span>
        </button>
      `).join('')}
    `).join('');

    sidebarEl.addEventListener('click', (e) => {
      const btn = e.target.closest('.admin-nav-item');
      if (!btn) return;
      switchSection(btn.dataset.section);
    });
  }

  selectEl?.addEventListener('change', (e) => {
    switchSection(e.target.value);
  });

  document.getElementById('admin-cancel-edit-btn')?.addEventListener('click', () => {
    editingItemId = null;
    renderSectionForm(null);
  });

  document.getElementById('admin-list-search')?.addEventListener('input', () => {
    if (currentSection === 'alumni') {
      clearTimeout(adminSearchTimer);
      adminSearchTimer = setTimeout(() => {
        currentPage = 1;
        loadSectionItems();
      }, 220);
      return;
    }
    renderItemsList();
  });
}

async function refreshOverview() {
  const strip = document.getElementById('admin-overview-strip');
  if (!strip) return;
  try {
    const data = await adminGetOverview();
    const c = data.counts || {};
    const statusPill = document.getElementById('admin-lock-status');
    if (statusPill) {
      statusPill.textContent = data.unlockedMode
        ? 'Live Turso Studio • Direct Setup Access (Unlocked)'
        : 'Live Turso Studio • Admin Authenticated';
    }

    const totalCms = Object.values(c.sections || {}).reduce((a, b) => a + b, 0);
    const tiles = [
      ['alumni', c.alumni ?? 0, 'Real Alumni Profiles'],
      ['submissions', c.pendingSubmissions ?? 0, 'Pending Stories'],
      ['event_upcoming', (c.sections?.event_upcoming || 0) + (c.sections?.event_past || 0), 'Campus Events'],
      ['video', c.sections?.video ?? 0, 'Videos'],
      ['donor', c.sections?.donor ?? 0, 'Verified Donors'],
      ['placement', c.sections?.placement ?? 0, 'Placements'],
      ['donations', c.donations ?? 0, 'Online Pledges'],
      ['news_featured', totalCms, 'All CMS Sections']
    ];

    strip.innerHTML = tiles.map(([sec, val, lbl]) => `
      <button type="button" class="admin-stat-tile" data-jump="${escapeHTML(sec)}">
        <div class="admin-stat-val">${Number(val).toLocaleString()}</div>
        <div class="admin-stat-lbl">${escapeHTML(lbl)}</div>
      </button>
    `).join('');

    strip.querySelectorAll('.admin-stat-tile').forEach(btn => {
      btn.addEventListener('click', () => switchSection(btn.dataset.jump));
    });
  } catch (err) {
    console.warn('Overview fetch warning:', err);
  }
}

async function switchSection(sectionKey) {
  if (!SECTION_SCHEMAS[sectionKey]) return;
  currentSection = sectionKey;
  currentPage = 1;
  editingItemId = null;

  const selectEl = document.getElementById('admin-section-select');
  if (selectEl) selectEl.value = sectionKey;

  document.querySelectorAll('.admin-nav-item').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.section === sectionKey);
  });

  const cfg = SECTION_SCHEMAS[sectionKey];
  document.getElementById('admin-section-heading').textContent = cfg.title;
  document.getElementById('admin-section-desc').textContent = cfg.desc;

  const bulkCard = document.getElementById('admin-bulk-import-card');
  if (bulkCard) bulkCard.style.display = cfg.showBulkImport ? 'block' : 'none';

  renderSectionForm(null);
  await loadSectionItems();
}

function renderSectionForm(editItem = null) {
  const cfg = SECTION_SCHEMAS[currentSection];
  const editorBox = document.getElementById('admin-editor-box');
  const form = document.getElementById('admin-item-form');
  const badge = document.getElementById('admin-form-badge');
  const cancelBtn = document.getElementById('admin-cancel-edit-btn');

  if (!cfg.fields.length || (cfg.allowCreate === false && !editItem)) {
    editorBox.style.display = 'none';
    return;
  }
  editorBox.style.display = 'block';

  const isEditing = Boolean(editItem);
  badge.textContent = isEditing ? 'Editing Existing Item' : `Add New to ${cfg.title}`;
  cancelBtn.style.display = isEditing ? 'inline-flex' : 'none';

  form.innerHTML = cfg.fields.map(f => {
    const val = editItem ? (editItem[f.key] ?? '') : (f.default ?? '');
    const fullCls = f.full ? 'admin-field-full' : '';
    const req = f.required ? 'required' : '';

    if (f.type === 'checkbox') {
      return `
        <div class="form-group ${fullCls}" style="margin-bottom:0; display:flex; align-items:center;">
          <label style="display:flex; align-items:center; gap:8px; font-size: var(--text-sm); font-weight: var(--font-semibold); cursor:pointer;">
            <input type="checkbox" name="${escapeHTML(f.key)}" ${val ? 'checked' : ''} />
            <span>${escapeHTML(f.label)}</span>
          </label>
        </div>
      `;
    }

    if (f.type === 'textarea') {
      return `
        <div class="form-group ${fullCls}" style="margin-bottom:0;">
          <label class="form-label">${escapeHTML(f.label)}</label>
          <textarea name="${escapeHTML(f.key)}" class="form-control" rows="3" placeholder="${escapeHTML(f.placeholder || '')}" ${req}>${escapeHTML(val)}</textarea>
        </div>
      `;
    }

    if (f.type === 'select') {
      return `
        <div class="form-group ${fullCls}" style="margin-bottom:0;">
          <label class="form-label">${escapeHTML(f.label)}</label>
          <select name="${escapeHTML(f.key)}" class="form-control" ${req}>
            ${(f.options || []).map(opt => `<option value="${escapeHTML(opt)}" ${val === opt ? 'selected' : ''}>${escapeHTML(opt)}</option>`).join('')}
          </select>
        </div>
      `;
    }

    if (f.type === 'image') {
      return `
        <div class="form-group ${fullCls}" style="margin-bottom:0;">
          <label class="form-label">${escapeHTML(f.label)}</label>
          <div class="admin-upload-inline">
            <input type="text" name="${escapeHTML(f.key)}" id="admin-img-url-${escapeHTML(f.key)}" class="form-control" value="${escapeHTML(val)}" placeholder="images/... or https://... or upload photo" />
            <label class="btn btn-outline btn-sm" style="cursor:pointer; flex-shrink:0;">
              Upload Image
              <input type="file" accept="image/*" class="admin-inline-file" data-target="admin-img-url-${escapeHTML(f.key)}" style="display:none;" />
            </label>
          </div>
        </div>
      `;
    }

    return `
      <div class="form-group ${fullCls}" style="margin-bottom:0;">
        <label class="form-label">${escapeHTML(f.label)}</label>
        <input type="${escapeHTML(f.type || 'text')}" name="${escapeHTML(f.key)}" class="form-control" value="${escapeHTML(val)}" placeholder="${escapeHTML(f.placeholder || '')}" ${req} />
      </div>
    `;
  }).join('') + `
    <div class="admin-field-full" style="display:flex; justify-content:flex-end; gap:var(--space-3); margin-top:var(--space-2);">
      <button type="submit" id="admin-save-submit-btn" class="btn btn-primary">
        ${isEditing ? 'Save Changes to Database' : 'Add & Publish to Website'}
      </button>
    </div>
  `;

  form.querySelectorAll('.admin-inline-file').forEach(inp => {
    inp.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const targetInput = document.getElementById(inp.dataset.target);
      try {
        showToast('Uploading image...', 'info');
        const url = await uploadProfilePhoto(editingItemId || currentSection, file, 'cms');
        if (targetInput) targetInput.value = url;
        showToast('Image uploaded! Click Save/Publish to apply.', 'success');
      } catch (err) {
        showToast(err.message || 'Image upload failed.', 'danger');
      }
      inp.value = '';
    });
  });

  form.onsubmit = async (e) => {
    e.preventDefault();
    const saveBtn = document.getElementById('admin-save-submit-btn');
    const payload = {};
    cfg.fields.forEach(f => {
      const el = form.elements[f.key];
      if (!el) return;
      payload[f.key] = f.type === 'checkbox' ? Boolean(el.checked) : el.value.trim();
    });

    if (editingItemId) {
      payload[cfg.idKey] = editingItemId;
    }

    try {
      if (saveBtn) saveBtn.disabled = true;
      await adminSaveItem(currentSection, payload);
      showToast(editingItemId ? 'Updated in Turso DB!' : 'Added and published live!', 'success');
      editingItemId = null;
      renderSectionForm(null);
      await loadSectionItems();
      refreshOverview();
    } catch (err) {
      showToast(err.message || 'Save failed.', 'danger');
    } finally {
      if (saveBtn) saveBtn.disabled = false;
    }
  };
}

async function loadSectionItems() {
  const listEl = document.getElementById('admin-items-list');
  if (listEl) listEl.innerHTML = '<div class="empty-state" style="padding:var(--space-6);"><p class="empty-text">Loading...</p></div>';
  try {
    const query = currentSection === 'alumni'
      ? {
          q: (document.getElementById('admin-list-search')?.value || '').trim(),
          page: currentPage,
          limit: 40
        }
      : {};
    const data = await adminGetSection(currentSection, query);
    currentItems = data.items || [];
    currentTotalItems = Number(data.total ?? currentItems.length);
    currentTotalPages = Number(data.totalPages ?? 1);
    renderItemsList();
  } catch (err) {
    if (listEl) listEl.innerHTML = `<div class="empty-state"><p>${escapeHTML(err.message || 'Unable to load records.')}</p></div>`;
  }
}

function renderItemsList() {
  const listEl = document.getElementById('admin-items-list');
  const titleEl = document.getElementById('admin-list-title');
  const q = (document.getElementById('admin-list-search')?.value || '').trim().toLowerCase();
  const cfg = SECTION_SCHEMAS[currentSection];

  const filtered = (currentSection === 'alumni' || !q)
    ? currentItems
    : currentItems.filter(it => JSON.stringify(it).toLowerCase().includes(q));

  if (titleEl) {
    titleEl.textContent = currentSection === 'alumni'
      ? `Existing Records (${currentTotalItems.toLocaleString()} total • Page ${currentPage}/${currentTotalPages})`
      : `Existing Records (${filtered.length})`;
  }
  if (!listEl) return;

  if (!filtered.length) {
    listEl.innerHTML = '<div class="empty-state" style="padding:var(--space-8);"><p class="empty-text">No entries found in this section.</p></div>';
    return;
  }

  const pagerHtml = (currentSection === 'alumni' && currentTotalPages > 1) ? `
    <div style="display:flex; justify-content:space-between; align-items:center; gap:12px; padding-top:var(--space-4); border-top:1px solid var(--color-border-light); margin-top:var(--space-3);">
      <button type="button" id="admin-page-prev" class="btn btn-outline btn-sm" ${currentPage <= 1 ? 'disabled' : ''}>&larr; Prev</button>
      <span style="font-size:var(--text-xs); color:var(--color-text-secondary);">Page ${currentPage} of ${currentTotalPages}</span>
      <button type="button" id="admin-page-next" class="btn btn-outline btn-sm" ${currentPage >= currentTotalPages ? 'disabled' : ''}>Next &rarr;</button>
    </div>
  ` : '';

  listEl.innerHTML = filtered.map(item => {
    const id = item[cfg.idKey] || item.id || item.uid;
    const heading = item.title || item.name || item.email || id;
    const sub = [
      item.status ? `[${item.status.toUpperCase()}]` : '',
      item.category || item.degree || '',
      item.companyOrOrg || item.company || item.location || '',
      item.rollNo || item.batchLabel || item.dateLabel || '',
      item.amountInr || item.amount ? `₹${Number(item.amountInr || item.amount).toLocaleString('en-IN')}` : ''
    ].filter(Boolean).join(' • ');
    const thumb = safeImageURL(item.imageURL || item.photoURL, '');

    return `
      <div class="moderation-card" data-id="${escapeHTML(id)}">
        <div class="moderation-card-main">
          ${thumb ? `<img src="${escapeHTML(thumb)}" alt="" class="moderation-card-thumb" />` : ''}
          <div style="min-width:0;">
            <div style="font-weight:700; color:var(--color-primary); font-size:0.95rem;">${escapeHTML(heading)}</div>
            ${sub ? `<div style="font-size:0.78rem; color:var(--color-text-secondary); margin-top:2px;">${escapeHTML(sub)}</div>` : ''}
            ${item.excerpt || item.description ? `<div style="font-size:0.78rem; color:var(--color-text-muted); margin-top:3px;">${escapeHTML((item.excerpt || item.description).slice(0, 120))}</div>` : ''}
          </div>
        </div>

        <div class="moderation-actions">
          ${currentSection === 'submissions' && item.status !== 'approved'
            ? `<button type="button" class="btn btn-primary btn-sm admin-approve-btn" data-id="${escapeHTML(id)}">Approve</button>` : ''}
          ${currentSection === 'submissions' && item.status === 'pending'
            ? `<button type="button" class="btn btn-outline btn-sm admin-reject-btn" data-id="${escapeHTML(id)}">Reject</button>` : ''}
          ${cfg.fields.length ? `<button type="button" class="btn btn-outline btn-sm admin-edit-btn" data-id="${escapeHTML(id)}">Edit</button>` : ''}
          <button type="button" class="btn btn-outline btn-sm admin-delete-btn" data-id="${escapeHTML(id)}" style="color:var(--color-danger-ink); border-color:var(--color-danger-ink);">Delete</button>
        </div>
      </div>
    `;
  }).join('') + pagerHtml;

  document.getElementById('admin-page-prev')?.addEventListener('click', () => {
    if (currentPage > 1) {
      currentPage--;
      loadSectionItems();
    }
  });
  document.getElementById('admin-page-next')?.addEventListener('click', () => {
    if (currentPage < currentTotalPages) {
      currentPage++;
      loadSectionItems();
    }
  });

  listEl.querySelectorAll('.admin-edit-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const target = currentItems.find(x => String(x[cfg.idKey] || x.id || x.uid) === btn.dataset.id);
      if (!target) return;
      editingItemId = btn.dataset.id;
      renderSectionForm(target);
      document.getElementById('admin-editor-box')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });

  listEl.querySelectorAll('.admin-approve-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      await adminSaveItem('submissions', { id: btn.dataset.id, status: 'approved' });
      showToast('Story approved and published!', 'success');
      await loadSectionItems();
      refreshOverview();
    });
  });

  listEl.querySelectorAll('.admin-reject-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      await adminSaveItem('submissions', { id: btn.dataset.id, status: 'rejected' });
      showToast('Story rejected.', 'info');
      await loadSectionItems();
      refreshOverview();
    });
  });

  listEl.querySelectorAll('.admin-delete-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      if (!confirm('Delete this item permanently from the live website database?')) return;
      try {
        await adminDeleteItem(currentSection, btn.dataset.id);
        showToast('Deleted from database and live website.', 'info');
        await loadSectionItems();
        refreshOverview();
      } catch (err) {
        showToast(err.message || 'Delete failed.', 'danger');
      }
    });
  });
}

/* ==========================================================================
   BUILT-IN READ-ONLY CSV / XLSX BULK IMPORTER IN ADMIN
   ========================================================================== */
function parseSimpleCsv(text) {
  const rows = [];
  let row = [];
  let val = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') { val += '"'; i++; }
      else if (ch === '"') inQuotes = false;
      else val += ch;
    } else {
      if (ch === '"') inQuotes = true;
      else if (ch === ',') { row.push(val); val = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(val);
        if (row.some(c => c.trim())) rows.push(row);
        row = [];
        val = '';
      } else val += ch;
    }
  }
  row.push(val);
  if (row.some(c => c.trim())) rows.push(row);
  if (rows.length < 2) return [];
  const headers = rows[0].map(h => h.trim());
  return rows.slice(1).map(cols => {
    const obj = {};
    headers.forEach((h, idx) => { if (h) obj[h] = (cols[idx] || '').trim(); });
    return obj;
  });
}

function initSheetSync() {
  const syncBtn = document.getElementById('sync-gsheet-btn');
  const statusEl = document.getElementById('gsheet-sync-status');
  if (!syncBtn || !statusEl) return;

  const setStatus = (msg, tone = 'neutral') => {
    if (!msg) {
      statusEl.style.display = 'none';
      statusEl.textContent = '';
      return;
    }
    statusEl.style.display = 'block';
    statusEl.className = `admin-sync-status is-${tone}`;
    statusEl.textContent = msg;
  };

  adminGetSheetSyncStatus()
    .then((info) => {
      if (!info?.configured) {
        setStatus('Google Sheet auto-sync is not configured yet (set ALUMNI_GSHEET_URL & CRON_SECRET in .env / Vercel env vars).', 'muted');
        return;
      }
      if (info.lastSync && info.lastSync.syncedAt) {
        const dt = new Date(info.lastSync.syncedAt).toLocaleString();
        if (info.lastSync.success) {
          setStatus(
            `Last read-only sync (${dt}): +${Number(info.lastSync.inserted || 0)} new, ${Number(info.lastSync.updated || 0)} updated, ${Number(info.lastSync.skippedUnchanged || 0).toLocaleString()} unchanged.`,
            'success'
          );
        } else {
          setStatus(`Last sync (${dt}) failed: ${info.lastSync.error || 'Unknown error'}`, 'error');
        }
      } else {
        setStatus('Google Sheet auto-sync connected (strictly read-only daily Cron at 02:00 UTC). Click "Sync Google Sheet Now" anytime.', 'neutral');
      }
    })
    .catch(() => {});

  syncBtn.addEventListener('click', async () => {
    try {
      syncBtn.disabled = true;
      syncBtn.textContent = 'Syncing Sheet...';
      setStatus('Fetching read-only snapshot from Google Sheets and checking for new or updated alumni...', 'neutral');

      const res = await adminSyncGoogleSheetNow();
      const summaryMsg = `Sync complete: +${Number(res.inserted || 0)} new, ${Number(res.updated || 0)} updated, ${Number(res.skippedUnchanged || 0).toLocaleString()} unchanged (${Number(res.totalInDb || 0).toLocaleString()} total alumni in DB).`;
      setStatus(summaryMsg, 'success');
      showToast(`Google Sheet synced: +${Number(res.inserted || 0)} new, ${Number(res.updated || 0)} updated`, 'success');
      await loadSectionItems();
      refreshOverview();
    } catch (err) {
      const errMsg = err.message || 'Google Sheet sync failed.';
      setStatus(errMsg, 'error');
      showToast(errMsg, 'danger');
    } finally {
      syncBtn.disabled = false;
      syncBtn.textContent = 'Sync Google Sheet Now';
    }
  });
}

function initBulkImporter() {
  const fileInput = document.getElementById('bulk-sheet-input');
  const previewBox = document.getElementById('bulk-import-preview');
  if (!fileInput || !previewBox) return;

  fileInput.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      showToast('Parsing spreadsheet read-only...', 'info');
      let rawRows = [];
      if (file.name.toLowerCase().endsWith('.csv')) {
        rawRows = parseSimpleCsv(await file.text());
      } else {
        const XLSX = await import('https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs');
        const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
        const ws = wb.Sheets[wb.SheetNames[0]];
        rawRows = XLSX.utils.sheet_to_json(ws, { defval: '' });
      }

      const { normalizeSpreadsheetRows } = await import('/lib/spreadsheet-mapper.mjs');
      const { mapping, rows } = normalizeSpreadsheetRows(rawRows);

      if (!rows.length) {
        showToast('No alumni rows with a Name column were detected.', 'warning');
        return;
      }

      previewBox.style.display = 'block';
      previewBox.innerHTML = `
        <div class="bulk-preview-box">
          <div style="font-size:var(--text-sm); font-weight:700; color:var(--color-primary); margin-bottom:6px;">
            Ready to Import: ${rows.length} Alumni Records
          </div>
          <div style="font-size:var(--text-xs); color:var(--color-text-secondary); margin-bottom:10px;">
            Detected columns: ${escapeHTML(Object.entries(mapping).map(([k, v]) => `${k} → ${v}`).join(' | '))}
          </div>
          <label style="display:flex; align-items:center; gap:8px; font-size:var(--text-xs); margin-bottom:12px; cursor:pointer;">
            <input type="checkbox" id="bulk-replace-all" />
            <span>Replace existing alumni records cleanly before importing (leave unchecked to safely merge)</span>
          </label>
          <div style="display:flex; gap:8px;">
            <button type="button" id="confirm-bulk-import-btn" class="btn btn-accent btn-sm">Import ${rows.length} Alumni into Turso DB</button>
            <button type="button" id="cancel-bulk-import-btn" class="btn btn-outline btn-sm">Cancel</button>
          </div>
        </div>
      `;

      document.getElementById('cancel-bulk-import-btn')?.addEventListener('click', () => {
        previewBox.style.display = 'none';
        previewBox.innerHTML = '';
        fileInput.value = '';
      });

      document.getElementById('confirm-bulk-import-btn')?.addEventListener('click', async (ev) => {
        const btn = ev.currentTarget;
        const replaceAll = Boolean(document.getElementById('bulk-replace-all')?.checked);
        try {
          btn.disabled = true;
          let importedTotal = 0;
          const chunkSize = 400;
          for (let i = 0; i < rows.length; i += chunkSize) {
            const slice = rows.slice(i, i + chunkSize);
            btn.textContent = `Importing ${Math.min(i + slice.length, rows.length)} / ${rows.length}...`;
            const result = await adminBulkImportAlumni(slice, { replaceAll: replaceAll && i === 0 });
            importedTotal += Number(result.imported || 0);
          }
          showToast(`Successfully imported ${importedTotal} alumni into Turso DB!`, 'success');
          previewBox.style.display = 'none';
          previewBox.innerHTML = '';
          fileInput.value = '';
          await loadSectionItems();
          refreshOverview();
        } catch (err) {
          showToast(err.message || 'Bulk import failed.', 'danger');
          btn.disabled = false;
          btn.textContent = `Import ${rows.length} Alumni into Turso DB`;
        }
      });
    } catch (err) {
      showToast(err.message || 'Could not parse spreadsheet.', 'danger');
    }
  });
}
