/**
 * ==========================================================================
 * UNIFIED WEBSITE MANAGEMENT STUDIO (admin.html)
 * Role-Based Admin Console:
 *   - super_admin: Full access across all sections, departments, bulk import,
 *     Google Sheet sync, donations, subscribers, admin accounts & audit logs.
 *   - dept_admin: Scoped to their assigned academic department for News,
 *     Events, Videos, Placements, Story Submissions, and department alumni.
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
  adminToggleAccountActive,
  uploadProfilePhoto
} from '../storage-service.js';
import {
  refreshSession,
  changePassword,
  evaluatePasswordPolicy,
  bindPasswordToggles,
  bindPasswordStrengthWidget
} from '../auth.js';
import {
  DEPARTMENT_SPECS,
  ROLE_SUPER_ADMIN,
  isSectionAllowedForRole,
  getDepartmentInfo
} from '../../lib/departments.mjs';
import {
  showToast,
  escapeHTML,
  safeImageURL,
  openAccessibleModal,
  closeAccessibleModal
} from '../nav.js';

const DEPT_TAGGABLE_SECTIONS = new Set([
  'submissions',
  'project_submissions',
  'home_voice',
  'news_featured',
  'news_latest',
  'news_essay',
  'news_project',
  'news_spotlight',
  'placement',
  'event_upcoming',
  'event_past',
  'video'
]);

const SECTION_SCHEMAS = {
  alumni: {
    group: 'People & Moderation',
    title: 'Alumni Directory',
    desc: 'Add, edit, or verify alumni records within your permitted scope.',
    idKey: 'uid',
    allowCreate: true,
    showBulkImport: true,
    fields: [
      { key: 'name', label: 'Full Name *', type: 'text', required: true },
      { key: 'rollNo', label: 'Alumni ID *', type: 'text', required: true, placeholder: 'Used for alumnus login' },
      { key: 'email', label: 'Email ID (Optional)', type: 'email' },
      { key: 'password', label: 'Login Password (set/reset)', type: 'text', placeholder: 'Leave blank to keep existing', superOnly: true },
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
    title: 'Student Diaries Stories (Remove-Only)',
    desc: 'Only alumni can submit stories to Student Diaries on news.html. Super Admin and Department Admins have remove-only moderation access here.',
    idKey: 'id',
    allowCreate: false,
    removeOnly: true,
    fields: []
  },
  project_submissions: {
    group: 'People & Moderation',
    title: 'Student Projects Approval Queue',
    desc: 'Any website visitor can submit a Student Project & Highlight on news.html. Approve submissions here so they appear on the live page.',
    idKey: 'id',
    allowCreate: false,
    fields: [
      { key: 'title', label: 'Project Title *', type: 'text', required: true, full: true },
      { key: 'category', label: 'Category', type: 'text', placeholder: 'Innovation / Robotics / Research' },
      { key: 'organizerOrRole', label: 'Contributor Name & Affiliation', type: 'text' },
      { key: 'status', label: 'Approval Status', type: 'select', options: ['pending', 'approved', 'rejected'] },
      { key: 'imageURL', label: 'Project Photo', type: 'image', full: true },
      { key: 'description', label: 'Short Summary', type: 'text', full: true },
      { key: 'body', label: 'Full Details', type: 'textarea', full: true }
    ]
  },
  home_voice: {
    group: 'People & Moderation',
    title: 'Forever Connected Voices (Remove-Only)',
    desc: 'Only alumni can add highlights to Forever Connected. Super Admin and Department Admins have remove-only moderation access here.',
    idKey: 'id',
    allowCreate: false,
    removeOnly: true,
    fields: []
  },
  news_featured: {
    group: 'News & Gazette Sections',
    title: 'News: Featured Stories',
    desc: 'Controls hero bento lead & side featured stories at the top of news.html and Latest News & Stories on index.html.',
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
  news_latest: {
    group: 'News & Gazette Sections',
    title: 'News: Latest from GIET',
    desc: 'Controls the paginated Latest from GIET dispatches on news.html and Latest News & Stories on index.html.',
    idKey: 'id',
    fields: [
      { key: 'title', label: 'Headline *', type: 'text', required: true, full: true },
      { key: 'category', label: 'Category', type: 'select', options: ['Achievement', 'Career', 'Campus', 'Events', 'Startups', 'Awards', 'Research', 'Announcements'] },
      { key: 'badgeText', label: 'Badge Label', type: 'text', placeholder: 'CAMPUS DISPATCH' },
      { key: 'organizerOrRole', label: 'Byline / Department', type: 'text', placeholder: 'By Editorial Board' },
      { key: 'sortOrder', label: 'Display Order', type: 'number', placeholder: '1' },
      { key: 'imageURL', label: 'Cover Image', type: 'image', full: true },
      { key: 'description', label: 'Short Summary', type: 'text', full: true },
      { key: 'body', label: 'Full Dispatch Text', type: 'textarea', full: true }
    ]
  },
  news_essay: {
    group: 'News & Gazette Sections',
    title: 'News: Articles',
    desc: 'Controls the paginated Articles section on news.html (Admin & Super Admin add/remove).',
    idKey: 'id',
    fields: [
      { key: 'title', label: 'Article Title *', type: 'text', required: true, full: true },
      { key: 'badgeText', label: 'Kicker Label', type: 'text', placeholder: 'RESEARCH & INNOVATION' },
      { key: 'category', label: 'Category', type: 'text', placeholder: 'Research' },
      { key: 'organizerOrRole', label: 'Author / Dept', type: 'text' },
      { key: 'sortOrder', label: 'Order', type: 'number' },
      { key: 'imageURL', label: 'Cover Image', type: 'image', full: true },
      { key: 'description', label: 'Summary', type: 'text', full: true },
      { key: 'body', label: 'Full Article', type: 'textarea', full: true }
    ]
  },
  news_project: {
    group: 'News & Yearbook Sections',
    title: 'News: Curated Student Projects',
    desc: 'Direct curated items in Student Projects & Highlights on news.html.',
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
  news_spotlight: {
    group: 'News & Yearbook Sections',
    title: 'Student Diaries Spotlight (Remove-Only)',
    desc: 'Featured Student Diaries story at the top of Student Diaries on news.html. Admins have remove-only moderation access.',
    idKey: 'id',
    allowCreate: false,
    removeOnly: true,
    fields: []
  },
  news_yearbook: {
    group: 'News & Yearbook Sections',
    title: 'News: GIET Annual Yearbook PDF',
    desc: 'Controls the PDF destination of the "Read the GIET Annual Yearbook" button on news.html (Super Admin only).',
    idKey: 'id',
    fields: [
      { key: 'title', label: 'Yearbook Edition Title *', type: 'text', required: true, placeholder: 'GIET Annual Yearbook 2026' },
      { key: 'externalUrl', label: 'PDF URL *', type: 'text', required: true, full: true, placeholder: 'assets/docs/giet-annual-yearbook.pdf or https://...' },
      { key: 'sortOrder', label: 'Order', type: 'number', placeholder: '1' }
    ]
  },
  placement: {
    group: 'News & Yearbook Sections',
    title: 'Career Spotlight Highlight',
    desc: 'Controls the featured alumni career spotlight on news.html.',
    idKey: 'id',
    fields: [
      { key: 'title', label: 'Student / Alumnus Name *', type: 'text', required: true },
      { key: 'companyOrOrg', label: 'Company Name *', type: 'text', required: true },
      { key: 'subtitle', label: 'Branch / Designation', type: 'text' },
      { key: 'category', label: 'Department Tag', type: 'text', placeholder: 'CSE / Core & Safety' },
      { key: 'batchLabel', label: 'Batch Year Label', type: 'text', placeholder: 'Batch: 2018-2022' },
      { key: 'badgeText', label: 'Highlight Pill', type: 'text', placeholder: 'Cloud & Backend' },
      { key: 'sortOrder', label: 'Display Order', type: 'number' },
      { key: 'imageURL', label: 'Portrait Photo', type: 'image' }
    ]
  },
  event_upcoming: {
    group: 'Events, Videos & Giving',
    title: 'Upcoming Events',
    desc: 'Add or update upcoming campus gatherings and alumni events shown on events.html.',
    idKey: 'id',
    fields: [
      { key: 'title', label: 'Event Name *', type: 'text', required: true },
      { key: 'dateLabel', label: 'Date (e.g. NOV 20, 2026)', type: 'text' },
      { key: 'timeLabel', label: 'Time Schedule', type: 'text', placeholder: '9:00 AM - 6:00 PM' },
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
    desc: 'Manage past campus celebrations and YouTube/Instagram highlights on events.html.',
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
      { key: 'category', label: 'Category', type: 'text', placeholder: 'Events / Campus Life / Convocation' },
      { key: 'embedId', label: 'YouTube Video URL or ID *', type: 'text', required: true, placeholder: 'https://youtu.be/... or kbz_m7rsxtg' },
      { key: 'dateLabel', label: 'Date (YYYY-MM-DD)', type: 'text', placeholder: '2026-03-15' },
      { key: 'imageURL', label: 'Thumbnail Image', type: 'image', full: true },
      { key: 'description', label: 'Description', type: 'textarea', full: true }
    ]
  },
  donor: {
    group: 'Events, Videos & Giving',
    title: 'Verified Donors Honor Roll',
    desc: 'Controls donor cards and totals shown on donate.html (Super Admin only).',
    idKey: 'id',
    fields: [
      { key: 'title', label: 'Donor / Association Name *', type: 'text', required: true },
      { key: 'amountInr', label: 'Amount (INR) *', type: 'number', required: true },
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
    desc: 'Review or delete online pledges submitted through the donate.html modal (Super Admin only).',
    idKey: 'id',
    allowCreate: false,
    fields: []
  },
  home_ticker: {
    group: 'Homepage Dynamic Areas',
    title: 'Home Hero Marquee Ticker',
    desc: 'Manage fallback highlights below the hero on index.html (Super Admin only).',
    idKey: 'id',
    fields: [
      { key: 'title', label: 'Ticker Text *', type: 'text', required: true, full: true, placeholder: "Shakti Prasad Pattnaik ('18) • Amazon" },
      { key: 'sortOrder', label: 'Order', type: 'number' }
    ]
  },
  home_hub: {
    group: 'Homepage Dynamic Areas',
    title: 'Home Regional Hubs',
    desc: 'Manage regional hub cards shown on the India network map (Super Admin only).',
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
    desc: 'Edit bottom dark banner heading, description, and CTA on index.html (Super Admin only).',
    idKey: 'id',
    fields: [
      { key: 'title', label: 'Heading *', type: 'text', required: true, full: true },
      { key: 'badgeText', label: 'Button Label', type: 'text', placeholder: 'Support GIET Students' },
      { key: 'externalUrl', label: 'Button URL', type: 'text', placeholder: 'donate.html' },
      { key: 'description', label: 'Subtitle Text', type: 'textarea', full: true }
    ]
  },
  subscribers: {
    group: 'Homepage Dynamic Areas',
    title: 'Newsletter Subscribers',
    desc: 'Emails collected via the footer subscription box across all pages (Super Admin only).',
    idKey: 'id',
    allowCreate: false,
    fields: []
  },
  admin_accounts: {
    group: 'Governance & Security',
    title: 'Department Admins & Roles',
    desc: 'Create department admin logins, rotate or reset passwords, or deactivate accounts (Super Admin only).',
    idKey: 'uid',
    allowCreate: true,
    fields: [
      { key: 'loginId', label: 'Login ID *', type: 'text', required: true, placeholder: 'e.g. ADMIN-CSE' },
      { key: 'name', label: 'Display Name *', type: 'text', required: true, placeholder: 'e.g. CSE Department Admin' },
      {
        key: 'adminDept',
        label: 'Assigned Department *',
        type: 'select',
        options: DEPARTMENT_SPECS.map(d => ({ value: d.key, label: `${d.key} — ${d.name} (${d.shortLabel})` }))
      },
      { key: 'email', label: 'Official Email (Optional)', type: 'email', placeholder: 'admin.cse@giet.edu' },
      { key: 'password', label: 'Password (min 8 chars; blank keeps existing)', type: 'password', placeholder: 'Required on create; leave blank to keep existing' },
      { key: 'isActive', label: 'Account Active (uncheck to suspend login)', type: 'checkbox', default: true }
    ]
  },
  audit_logs: {
    group: 'Governance & Security',
    title: 'Security Audit Logs',
    desc: 'Recent logins, password changes, admin account modifications, and automated sheet syncs.',
    idKey: 'id',
    allowCreate: false,
    readOnly: true,
    fields: []
  }
};

let currentActor = {
  uid: '',
  role: ROLE_SUPER_ADMIN,
  adminDept: '',
  deptName: '',
  deptShortLabel: '',
  deptBranches: [],
  isSuperAdmin: true
};
let currentSection = 'alumni';
let currentItems = [];
let currentTotalItems = 0;
let currentPage = 1;
let currentTotalPages = 1;
let adminSearchTimer = null;
let editingItemId = null;

document.addEventListener('DOMContentLoaded', async () => {
  await bootAdminStudio();
});

function renderAccessGate(mode, user = null, detailMsg = '') {
  const gateEl = document.getElementById('admin-access-gate');
  const shellEl = document.getElementById('admin-studio-shell');
  if (shellEl) shellEl.hidden = true;
  if (!gateEl) return;

  gateEl.hidden = false;
  gateEl.style.display = 'flex';

  if (mode === 'forbidden') {
    const idLabel = user?.rollNo ? `Signed in as ${user.name || 'Alumnus'} (${user.rollNo}).` : 'Signed in with a standard alumni account.';
    gateEl.innerHTML = `
      <div class="admin-access-card is-forbidden">
        <div class="admin-access-icon" aria-hidden="true">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="12" r="10"></circle>
            <line x1="4.93" y1="4.93" x2="19.07" y2="19.07"></line>
          </svg>
        </div>
        <h1 class="admin-access-title">Restricted Area — Admin Access Only</h1>
        <p class="admin-access-desc">
          ${escapeHTML(idLabel)} Regular alumni accounts do not have permission to access Website Management Console. Sign in with your Super Admin or Department Admin credentials.
        </p>
        <div class="admin-access-actions">
          <a href="login.html?next=admin.html&redirect=false" class="btn btn-primary">Sign In with Admin Account</a>
          <a href="profile.html" class="btn btn-outline">My Alumni Profile</a>
          <a href="index.html" class="btn btn-outline">Return Home</a>
        </div>
      </div>
    `;
    return;
  }

  gateEl.innerHTML = `
    <div class="admin-access-card">
      <div class="admin-access-icon" aria-hidden="true">
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
          <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
        </svg>
      </div>
      <h1 class="admin-access-title">Administrator Sign-In Required</h1>
      <p class="admin-access-desc">
        ${escapeHTML(detailMsg || 'Please sign in with an authorized Super Admin or Department Admin account to manage university events, news, videos, placements, and department records.')}
      </p>
      <div class="admin-access-actions">
        <a href="login.html?next=admin.html" class="btn btn-primary">Sign In at Login Portal</a>
        <a href="index.html" class="btn btn-outline">Back to Alumni Home</a>
      </div>
    </div>
  `;
}

async function bootAdminStudio() {
  const verifiedUser = await refreshSession().catch(() => null);

  let overviewData;
  try {
    overviewData = await adminGetOverview();
  } catch (err) {
    if (err?.status === 403 || (verifiedUser && !verifiedUser.isAdmin)) {
      renderAccessGate('forbidden', verifiedUser, err.message);
    } else {
      renderAccessGate('unauthenticated', verifiedUser, err?.message);
    }
    return;
  }

  if (overviewData?.actor) {
    currentActor = overviewData.actor;
  } else if (verifiedUser) {
    currentActor = {
      uid: verifiedUser.uid,
      role: verifiedUser.role || ROLE_SUPER_ADMIN,
      adminDept: verifiedUser.adminDept || '',
      deptName: verifiedUser.adminDept ? (getDepartmentInfo(verifiedUser.adminDept)?.name || verifiedUser.adminDept) : 'Full Portal Access',
      deptShortLabel: verifiedUser.adminDept ? (getDepartmentInfo(verifiedUser.adminDept)?.shortLabel || verifiedUser.adminDept) : 'All Departments',
      deptBranches: verifiedUser.adminDept ? (getDepartmentInfo(verifiedUser.adminDept)?.branches || []) : [],
      isSuperAdmin: verifiedUser.role === ROLE_SUPER_ADMIN
    };
  }

  const gateEl = document.getElementById('admin-access-gate');
  const shellEl = document.getElementById('admin-studio-shell');
  if (gateEl) gateEl.style.display = 'none';
  if (shellEl) shellEl.hidden = false;

  updateHeaderRoleBanner();
  initSectionPicker();
  initPasswordModal();

  if (currentActor.isSuperAdmin) {
    initSheetSync();
    initBulkImporter();
  }

  const requestedSection = new URLSearchParams(window.location.search).get('section') || 'alumni';
  const startSection = isSectionAllowedForRole(requestedSection, currentActor.role) ? requestedSection : 'alumni';
  renderOverviewTiles(overviewData);
  await switchSection(startSection);
}

function updateHeaderRoleBanner() {
  const statusPill = document.getElementById('admin-lock-status');
  const scopeNote = document.getElementById('admin-scope-note');

  if (statusPill) {
    if (currentActor.isSuperAdmin) {
      statusPill.className = 'admin-mode-pill is-super';
      statusPill.textContent = `Super Admin • Full Portal Access${currentActor.rollNo ? ` (${currentActor.rollNo})` : ''}`;
    } else {
      const deptCode = currentActor.adminDept || 'DEPT';
      statusPill.className = 'admin-mode-pill is-dept';
      statusPill.textContent = `Department Admin • ${deptCode} (${currentActor.deptShortLabel || deptCode})`;
    }
  }

  if (scopeNote) {
    if (!currentActor.isSuperAdmin && currentActor.deptBranches?.length) {
      scopeNote.hidden = false;
      scopeNote.textContent = `Department Scope (${currentActor.deptName}): Manages News, Events, Videos, Placements, Story Queue & Alumni for ${currentActor.deptBranches.join(', ')}.`;
    } else {
      scopeNote.hidden = true;
      scopeNote.textContent = '';
    }
  }
}

function initSectionPicker() {
  const selectEl = document.getElementById('admin-section-select');
  const sidebarEl = document.getElementById('admin-quick-sidebar');

  // Remove unauthorized options and empty optgroups for dept_admin
  if (selectEl) {
    Array.from(selectEl.querySelectorAll('option')).forEach(opt => {
      if (!isSectionAllowedForRole(opt.value, currentActor.role)) {
        opt.remove();
      } else if (opt.value === 'alumni' && !currentActor.isSuperAdmin) {
        opt.textContent = `Alumni Directory (${currentActor.adminDept || 'Department'} Records)`;
      }
    });
    Array.from(selectEl.querySelectorAll('optgroup')).forEach(grp => {
      if (!grp.querySelector('option')) grp.remove();
    });
  }

  // Build role-scoped quick sidebar links
  if (sidebarEl) {
    const groups = {};
    Object.entries(SECTION_SCHEMAS).forEach(([key, cfg]) => {
      if (!isSectionAllowedForRole(key, currentActor.role)) return;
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

function renderOverviewTiles(data) {
  const strip = document.getElementById('admin-overview-strip');
  if (!strip || !data) return;
  const c = data.counts || {};

  let tiles;
  if (currentActor.isSuperAdmin) {
    tiles = [
      ['alumni', c.alumni ?? 0, 'Real Alumni Profiles'],
      ['project_submissions', c.pendingProjects ?? 0, 'Pending Projects'],
      ['submissions', c.approvedSubmissions ?? 0, 'Student Diaries'],
      ['event_upcoming', (c.sections?.event_upcoming || 0) + (c.sections?.event_past || 0), 'Campus Events'],
      ['video', c.sections?.video ?? 0, 'Videos'],
      ['donor', c.sections?.donor ?? 0, 'Verified Donors'],
      ['placement', c.sections?.placement ?? 0, 'Placements'],
      ['admin_accounts', c.adminAccounts ?? 0, 'Admin Logins']
    ];
  } else {
    const deptCode = currentActor.adminDept || 'Dept';
    tiles = [
      ['alumni', c.alumni ?? 0, `${deptCode} Alumni`],
      ['project_submissions', c.pendingProjects ?? 0, `${deptCode} Pending Projects`],
      ['submissions', c.approvedSubmissions ?? 0, `${deptCode} Student Diaries`],
      ['event_upcoming', (c.sections?.event_upcoming || 0) + (c.sections?.event_past || 0), `${deptCode} Events`],
      ['video', c.sections?.video ?? 0, `${deptCode} Videos`],
      ['placement', c.sections?.placement ?? 0, `${deptCode} Placements`]
    ];
  }

  strip.innerHTML = tiles.map(([sec, val, lbl]) => `
    <button type="button" class="admin-stat-tile" data-jump="${escapeHTML(sec)}">
      <div class="admin-stat-val">${Number(val).toLocaleString()}</div>
      <div class="admin-stat-lbl">${escapeHTML(lbl)}</div>
    </button>
  `).join('');

  strip.querySelectorAll('.admin-stat-tile').forEach(btn => {
    btn.addEventListener('click', () => switchSection(btn.dataset.jump));
  });
}

async function refreshOverview() {
  try {
    const data = await adminGetOverview();
    if (data?.actor) currentActor = data.actor;
    renderOverviewTiles(data);
  } catch (err) {
    console.warn('Overview fetch warning:', err);
  }
}

async function switchSection(sectionKey) {
  if (!SECTION_SCHEMAS[sectionKey] || !isSectionAllowedForRole(sectionKey, currentActor.role)) return;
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
  if (bulkCard) {
    bulkCard.style.display = (cfg.showBulkImport && currentActor.isSuperAdmin) ? 'block' : 'none';
  }

  renderSectionForm(null);
  await loadSectionItems();
}

function getEffectiveFields(sectionKey, editItem = null) {
  const cfg = SECTION_SCHEMAS[sectionKey];
  if (!cfg) return [];
  const fields = [];

  for (const rawField of cfg.fields) {
    if (rawField.superOnly && !currentActor.isSuperAdmin) continue;
    const field = { ...rawField };

    if (sectionKey === 'alumni' && !currentActor.isSuperAdmin && field.key === 'branch' && currentActor.deptBranches?.length) {
      field.placeholder = `Scoped: ${currentActor.deptBranches.join(', ')}`;
    }
    if (sectionKey === 'admin_accounts' && editItem && editItem.role === ROLE_SUPER_ADMIN) {
      if (field.key === 'adminDept' || field.key === 'isActive') continue;
    }
    fields.push(field);
  }

  if (DEPT_TAGGABLE_SECTIONS.has(sectionKey) && currentActor.isSuperAdmin) {
    fields.push({
      key: 'department',
      label: 'Department Tag (Optional)',
      type: 'select',
      options: [
        { value: '', label: 'University-wide / Global' },
        ...DEPARTMENT_SPECS.map(d => ({ value: d.key, label: `${d.key} — ${d.name}` }))
      ]
    });
  }

  return fields;
}

function renderSectionForm(editItem = null) {
  const cfg = SECTION_SCHEMAS[currentSection];
  const editorBox = document.getElementById('admin-editor-box');
  const form = document.getElementById('admin-item-form');
  const badge = document.getElementById('admin-form-badge');
  const cancelBtn = document.getElementById('admin-cancel-edit-btn');
  const formScopeNote = document.getElementById('admin-form-scope-note');

  const fields = getEffectiveFields(currentSection, editItem);
  if (!fields.length || (cfg.allowCreate === false && !editItem)) {
    editorBox.style.display = 'none';
    return;
  }
  editorBox.style.display = 'block';

  const isEditing = Boolean(editItem);
  badge.textContent = isEditing ? 'Editing Existing Item' : `Add New to ${cfg.title}`;
  cancelBtn.style.display = isEditing ? 'inline-flex' : 'none';

  if (formScopeNote) {
    if (!currentActor.isSuperAdmin && DEPT_TAGGABLE_SECTIONS.has(currentSection)) {
      formScopeNote.hidden = false;
      formScopeNote.textContent = `Department Tagging Active: Entries saved here are automatically scoped and tagged to ${currentActor.adminDept} (${currentActor.deptName}).`;
    } else if (!currentActor.isSuperAdmin && currentSection === 'alumni') {
      formScopeNote.hidden = false;
      formScopeNote.textContent = `Department Alumni Scope: Allowed branches are ${currentActor.deptBranches.join(', ')}.`;
    } else {
      formScopeNote.hidden = true;
      formScopeNote.textContent = '';
    }
  }

  form.innerHTML = fields.map(f => {
    const val = editItem ? (editItem[f.key] ?? '') : (f.default ?? '');
    const fullCls = f.full ? 'admin-field-full' : '';
    const isReq = f.required && !(currentSection === 'admin_accounts' && f.key === 'password' && isEditing);
    const req = isReq ? 'required' : '';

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
            ${(f.options || []).map(opt => {
              const optVal = (opt && typeof opt === 'object') ? String(opt.value ?? '') : String(opt);
              const optLbl = (opt && typeof opt === 'object') ? String(opt.label ?? optVal) : String(opt);
              return `<option value="${escapeHTML(optVal)}" ${String(val) === optVal ? 'selected' : ''}>${escapeHTML(optLbl)}</option>`;
            }).join('')}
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

    const safeVal = f.type === 'password' ? '' : val;
    return `
      <div class="form-group ${fullCls}" style="margin-bottom:0;">
        <label class="form-label">${escapeHTML(f.label)}</label>
        <input type="${escapeHTML(f.type || 'text')}" name="${escapeHTML(f.key)}" class="form-control" value="${escapeHTML(safeVal)}" placeholder="${escapeHTML(f.placeholder || '')}" ${req} ${f.type === 'password' ? 'autocomplete="new-password"' : ''} />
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
    fields.forEach(f => {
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

function renderAdminAccountCard(item) {
  const id = item.uid;
  const isSuper = item.role === ROLE_SUPER_ADMIN;
  const isSelf = Boolean(currentActor.uid && item.uid === currentActor.uid);
  const statusChip = item.isActive
    ? '<span class="admin-status-chip is-active">Active</span>'
    : '<span class="admin-status-chip is-inactive">Deactivated</span>';
  const roleChip = isSuper
    ? '<span class="admin-dept-chip">SUPER ADMIN</span>'
    : `<span class="admin-dept-chip">DEPT: ${escapeHTML(item.adminDept || '')}</span>`;
  const branchesText = Array.isArray(item.deptBranches) && item.deptBranches.length
    ? `Branches: ${item.deptBranches.join(', ')}`
    : 'All branches & portal governance';

  return `
    <div class="moderation-card" data-id="${escapeHTML(id)}">
      <div class="moderation-card-main">
        <div style="min-width:0;">
          <div style="font-weight:700; color:var(--color-primary); font-size:0.95rem; display:flex; align-items:center; flex-wrap:wrap; gap:6px;">
            <span>${escapeHTML(item.name || item.loginId)}</span>
            ${roleChip}
            ${statusChip}
          </div>
          <div style="font-size:0.78rem; color:var(--color-text-secondary); margin-top:3px;">
            Login ID: <strong>${escapeHTML(item.loginId)}</strong>${item.email ? ` &bull; ${escapeHTML(item.email)}` : ''} &bull; ${escapeHTML(item.deptName)}
          </div>
          <div style="font-size:0.75rem; color:var(--color-text-muted); margin-top:2px;">${escapeHTML(branchesText)}</div>
        </div>
      </div>

      <div class="moderation-actions">
        <button type="button" class="btn btn-outline btn-sm admin-edit-btn" data-id="${escapeHTML(id)}">Edit / Reset Password</button>
        ${!isSuper && !isSelf ? `
          <button type="button" class="btn btn-outline btn-sm admin-toggle-active-btn" data-id="${escapeHTML(id)}" data-active="${item.isActive ? '1' : '0'}">
            ${item.isActive ? 'Deactivate' : 'Activate'}
          </button>
          <button type="button" class="btn btn-outline btn-sm admin-delete-btn" data-id="${escapeHTML(id)}" style="color:var(--color-danger-ink); border-color:var(--color-danger-ink);">Delete</button>
        ` : ''}
      </div>
    </div>
  `;
}

function renderAuditLogCard(item) {
  const statusChip = item.success
    ? '<span class="admin-status-chip is-active">OK</span>'
    : '<span class="admin-status-chip is-inactive">FAIL / BLOCK</span>';
  const dt = item.createdAt ? new Date(item.createdAt).toLocaleString() : '';
  const actorTag = item.actorRole
    ? `${item.actorId} (${item.actorRole}${item.actorDept ? `:${item.actorDept}` : ''})`
    : item.actorId;

  return `
    <div class="moderation-card" data-id="${escapeHTML(item.id)}">
      <div class="moderation-card-main">
        <div style="min-width:0;">
          <div style="font-weight:700; color:var(--color-primary); font-size:0.9rem; display:flex; align-items:center; flex-wrap:wrap; gap:6px;">
            <span>${escapeHTML(item.eventType)}</span>
            ${statusChip}
            ${item.actorDept ? `<span class="admin-dept-chip">${escapeHTML(item.actorDept)}</span>` : ''}
          </div>
          <div style="font-size:0.78rem; color:var(--color-text-secondary); margin-top:2px;">
            Actor: ${escapeHTML(actorTag)} &bull; ${escapeHTML(dt)}
          </div>
          ${item.details ? `<div style="font-size:0.75rem; color:var(--color-text-muted); margin-top:2px; word-break:break-word;">${escapeHTML(item.details)}</div>` : ''}
        </div>
      </div>
    </div>
  `;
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

  const allowDelete = !cfg.readOnly && !(currentSection === 'alumni' && !currentActor.isSuperAdmin);
  const allowEdit = Boolean(cfg.fields.length && !cfg.removeOnly && !cfg.readOnly);

  listEl.innerHTML = filtered.map(item => {
    if (currentSection === 'admin_accounts') return renderAdminAccountCard(item);
    if (currentSection === 'audit_logs') return renderAuditLogCard(item);

    const id = item[cfg.idKey] || item.id || item.uid;
    const heading = item.title || item.name || item.email || id;
    const sub = [
      item.status ? `[${item.status.toUpperCase()}]` : '',
      currentSection === 'alumni' && item.featured ? '[SPOTLIGHT]' : '',
      item.academicBadge || item.category || item.degree || '',
      item.companyOrOrg || item.company || item.location || '',
      item.rollNo || item.batchLabel || item.dateLabel || '',
      item.amountInr || item.amount ? `₹${Number(item.amountInr || item.amount).toLocaleString('en-IN')}` : ''
    ].filter(Boolean).join(' • ');
    const thumb = safeImageURL(item.imageURL || item.photoURL, '');
    const deptBadge = item.department
      ? `<span class="admin-dept-chip">${escapeHTML(item.department)}</span>`
      : '';

    return `
      <div class="moderation-card" data-id="${escapeHTML(id)}">
        <div class="moderation-card-main">
          ${thumb ? `<img src="${escapeHTML(thumb)}" alt="" class="moderation-card-thumb" />` : ''}
          <div style="min-width:0;">
            <div style="font-weight:700; color:var(--color-primary); font-size:0.95rem; display:flex; align-items:center; flex-wrap:wrap; gap:6px;">
              <span>${escapeHTML(heading)}</span>
              ${deptBadge}
            </div>
            ${sub ? `<div style="font-size:0.78rem; color:var(--color-text-secondary); margin-top:2px;">${escapeHTML(sub)}</div>` : ''}
            ${item.excerpt || item.description ? `<div style="font-size:0.78rem; color:var(--color-text-muted); margin-top:3px;">${escapeHTML((item.excerpt || item.description).slice(0, 120))}</div>` : ''}
          </div>
        </div>

        <div class="moderation-actions">
          ${currentSection === 'alumni'
            ? `<button type="button" class="btn btn-outline btn-sm admin-spotlight-btn" data-id="${escapeHTML(id)}" data-featured="${item.featured ? '1' : '0'}">${item.featured ? 'Remove Spotlight' : 'Add to Spotlight'}</button>` : ''}
          ${currentSection === 'project_submissions' && item.status !== 'approved'
            ? `<button type="button" class="btn btn-primary btn-sm admin-approve-btn" data-id="${escapeHTML(id)}">Approve</button>` : ''}
          ${currentSection === 'project_submissions' && item.status !== 'rejected'
            ? `<button type="button" class="btn btn-outline btn-sm admin-reject-btn" data-id="${escapeHTML(id)}">Reject</button>` : ''}
          ${allowEdit ? `<button type="button" class="btn btn-outline btn-sm admin-edit-btn" data-id="${escapeHTML(id)}">Edit</button>` : ''}
          ${allowDelete
            ? `<button type="button" class="btn btn-outline btn-sm admin-delete-btn" data-id="${escapeHTML(id)}" style="color:var(--color-danger-ink); border-color:var(--color-danger-ink);">${cfg.removeOnly ? 'Remove' : 'Delete'}</button>` : ''}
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

  listEl.querySelectorAll('.admin-spotlight-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      const target = currentItems.find(x => String(x.uid) === btn.dataset.id);
      if (!target) return;
      const nextFeatured = btn.dataset.featured !== '1';
      try {
        btn.disabled = true;
        await adminSaveItem('alumni', { uid: target.uid, featured: nextFeatured });
        showToast(
          nextFeatured ? `${target.name || 'Alumnus'} added to Home Spotlight.` : `${target.name || 'Alumnus'} removed from Home Spotlight.`,
          'success'
        );
        await loadSectionItems();
        refreshOverview();
      } catch (err) {
        showToast(err.message || 'Could not update Spotlight status.', 'danger');
      } finally {
        btn.disabled = false;
      }
    });
  });

  listEl.querySelectorAll('.admin-toggle-active-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      const currentlyActive = btn.dataset.active === '1';
      try {
        btn.disabled = true;
        await adminToggleAccountActive(btn.dataset.id, !currentlyActive);
        showToast(!currentlyActive ? 'Admin account activated.' : 'Admin account deactivated & sessions revoked.', 'info');
        await loadSectionItems();
        refreshOverview();
      } catch (err) {
        showToast(err.message || 'Could not update account status.', 'danger');
      } finally {
        btn.disabled = false;
      }
    });
  });

  listEl.querySelectorAll('.admin-approve-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      const targetSection = currentSection === 'project_submissions' ? 'project_submissions' : 'submissions';
      try {
        await adminSaveItem(targetSection, { id: btn.dataset.id, status: 'approved' });
        showToast(targetSection === 'project_submissions' ? 'Student project approved and published!' : 'Story approved and published!', 'success');
        await loadSectionItems();
        refreshOverview();
      } catch (err) {
        showToast(err.message || 'Approve failed.', 'danger');
      }
    });
  });

  listEl.querySelectorAll('.admin-reject-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      const targetSection = currentSection === 'project_submissions' ? 'project_submissions' : 'submissions';
      try {
        await adminSaveItem(targetSection, { id: btn.dataset.id, status: 'rejected' });
        showToast(targetSection === 'project_submissions' ? 'Student project rejected.' : 'Story rejected.', 'info');
        await loadSectionItems();
        refreshOverview();
      } catch (err) {
        showToast(err.message || 'Reject failed.', 'danger');
      }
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
   ADMIN OWN PASSWORD ROTATION MODAL (/api/auth?action=change-password)
   ========================================================================== */
function initPasswordModal() {
  const triggerBtn = document.getElementById('admin-change-pwd-btn');
  const modal = document.getElementById('admin-pwd-modal');
  const closeBtn = document.getElementById('close-admin-pwd-modal');
  const cancelBtn = document.getElementById('admin-pwd-cancel-btn');
  const form = document.getElementById('admin-pwd-form');
  const alertBox = document.getElementById('admin-pwd-alert');
  const curInput = document.getElementById('admin-cur-pwd');
  const newInput = document.getElementById('admin-new-pwd');
  const confirmInput = document.getElementById('admin-confirm-pwd');
  const saveBtn = document.getElementById('admin-pwd-save-btn');

  if (!triggerBtn || !modal || !form) return;
  bindPasswordToggles(modal);

  const refreshMeter = bindPasswordStrengthWidget({
    input: newInput,
    confirmInput,
    container: document.getElementById('admin-pwd-meter'),
    matchHintEl: document.getElementById('admin-pwd-match'),
    getContext: () => ({ alumniId: currentActor.rollNo || '' })
  });

  const setAlert = (msg, tone = 'error') => {
    if (!alertBox) return;
    if (!msg) {
      alertBox.style.display = 'none';
      alertBox.textContent = '';
      return;
    }
    alertBox.style.display = 'block';
    alertBox.className = `auth-alert ${tone === 'success' ? 'success' : 'error'}`;
    alertBox.textContent = msg;
  };

  triggerBtn.addEventListener('click', () => {
    form.reset();
    setAlert('');
    refreshMeter();
    openAccessibleModal(modal, { initialFocusEl: curInput, triggerEl: triggerBtn });
  });

  [closeBtn, cancelBtn].forEach(b => b?.addEventListener('click', () => closeAccessibleModal(modal)));

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const curPwd = curInput?.value || '';
    const newPwd = newInput?.value || '';
    const confPwd = confirmInput?.value || '';

    if (!curPwd || !newPwd || !confPwd) {
      setAlert('Enter your current password, new password, and confirmation.');
      return;
    }
    const policy = evaluatePasswordPolicy(newPwd, { confirmPassword: confPwd, alumniId: currentActor.rollNo || '' });
    if (!policy.valid) {
      setAlert(policy.error);
      return;
    }

    try {
      if (saveBtn) {
        saveBtn.disabled = true;
        saveBtn.textContent = 'Updating...';
      }
      setAlert('');
      const res = await changePassword(curPwd, newPwd, confPwd);
      showToast(res.message || 'Password updated cleanly.', 'success');
      closeAccessibleModal(modal);
    } catch (err) {
      setAlert(err.message || 'Failed to update password.');
    } finally {
      if (saveBtn) {
        saveBtn.disabled = false;
        saveBtn.textContent = 'Update Password';
      }
    }
  });
}

/* ==========================================================================
   BUILT-IN READ-ONLY CSV / XLSX BULK IMPORTER IN ADMIN (Super Admin Only)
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
            Detected columns: ${escapeHTML(Object.entries(mapping).map(([k, v]) => `${k} -> ${v}`).join(' | '))}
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
