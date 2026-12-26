export const EXTRA_FIELD_DEFS = [
  { key: 'careerStatus', label: 'Current Status', category: 'Career' },
  { key: 'workMode', label: 'Work Arrangement', category: 'Career' },
  { key: 'admissionYear', label: 'Admission / Join Year', category: 'Campus' },
  { key: 'campusSchool', label: 'School / Institute', category: 'Campus' },
  { key: 'sectionGroup', label: 'Section / Class Group', category: 'Campus' },
  { key: 'hostel', label: 'Hostel / Residence', category: 'Campus' },
  { key: 'finalYearProject', label: 'Final Year Project / Thesis', category: 'Campus' },
  { key: 'campusMemory', label: 'Favorite Campus Memory', category: 'Campus' },
  { key: 'hometown', label: 'Hometown / Home State', category: 'Personal' },
  { key: 'languages', label: 'Languages Known', category: 'Personal' },
  { key: 'mentorshipTopics', label: 'How I Can Help Students', category: 'Community' }
];

export const EXTRA_FIELD_LABELS = Object.fromEntries(
  EXTRA_FIELD_DEFS.map(item => [item.key, item.label])
);

export const TOGGLEABLE_VISIBILITY_KEYS = [
  'photoURL',
  'headline',
  'careerStatus',
  'gradYear',
  'degree',
  'branch',
  'admissionYear',
  'campusSchool',
  'sectionGroup',
  'hostel',
  'campusClubs',
  'finalYearProject',
  'campusMemory',
  'jobTitle',
  'company',
  'industry',
  'experienceYears',
  'workMode',
  'careerHistory',
  'higherStudies',
  'city',
  'country',
  'hometown',
  'bio',
  'skills',
  'achievements',
  'languages',
  'mentorshipTopics',
  'availability',
  'linkedin',
  'github',
  'website',
  'social',
  'instagram',
  'phone',
  'email'
];

export function isTruthyFlag(val) {
  return val === true || val === 1 || val === '1' || val === 'true';
}

export function isFalsyFlag(val) {
  return val === false || val === 0 || val === '0' || val === 'false';
}

export function normalizeVisibilityMap(rawVisibility = {}, showPhone = false, showEmail = false) {
  const src = (rawVisibility && typeof rawVisibility === 'object' && !Array.isArray(rawVisibility))
    ? rawVisibility
    : {};
  const out = {};

  for (const key of TOGGLEABLE_VISIBILITY_KEYS) {
    if (key === 'phone') {
      out.phone = src.phone !== undefined ? isTruthyFlag(src.phone) : Boolean(showPhone);
    } else if (key === 'email') {
      out.email = src.email !== undefined ? isTruthyFlag(src.email) : Boolean(showEmail);
    } else {
      out[key] = src[key] !== undefined ? !isFalsyFlag(src[key]) : true;
    }
  }

  for (const [k, v] of Object.entries(src)) {
    if (!(k in out)) {
      out[k] = !isFalsyFlag(v);
    }
  }

  return out;
}

export function computeProfileCompletion(alumnus = {}) {
  const extra = (alumnus.extra && typeof alumnus.extra === 'object') ? alumnus.extra : {};
  const checks = [
    { key: 'photoURL', label: 'Profile Photo', done: Boolean(alumnus.photoURL) },
    { key: 'headline', label: 'Headline', done: Boolean(alumnus.headline) },
    { key: 'careerStatus', label: 'Current Status', done: Boolean(extra.careerStatus) },
    { key: 'gradYear', label: 'Graduation Year', done: Boolean(alumnus.gradYear || alumnus.batchLabel) },
    { key: 'degree', label: 'Programme', done: Boolean(alumnus.degree) },
    { key: 'branch', label: 'Course / Branch', done: Boolean(alumnus.branch) },
    { key: 'admissionYear', label: 'Admission Year', done: Boolean(extra.admissionYear) },
    { key: 'campusSchool', label: 'School / Institute', done: Boolean(extra.campusSchool) },
    { key: 'sectionGroup', label: 'Section / Class Group', done: Boolean(extra.sectionGroup) },
    { key: 'hostel', label: 'Hostel / Residence', done: Boolean(extra.hostel) },
    { key: 'campusClubs', label: 'Clubs & Societies', done: Boolean(alumnus.campusClubs) },
    { key: 'finalYearProject', label: 'Final Year Project', done: Boolean(extra.finalYearProject) },
    { key: 'campusMemory', label: 'Campus Memory', done: Boolean(extra.campusMemory) },
    { key: 'jobTitle', label: 'Current Role', done: Boolean(alumnus.jobTitle) },
    { key: 'company', label: 'Company / Org', done: Boolean(alumnus.company) },
    { key: 'industry', label: 'Industry Domain', done: Boolean(alumnus.industry) },
    { key: 'experienceYears', label: 'Experience', done: Boolean(alumnus.experienceYears) },
    { key: 'workMode', label: 'Work Mode', done: Boolean(extra.workMode) },
    { key: 'careerHistory', label: 'Past Career Roles', done: Array.isArray(alumnus.careerHistory) && alumnus.careerHistory.length > 0 },
    { key: 'higherStudies', label: 'Higher Studies / Certs', done: Array.isArray(alumnus.higherStudies) && alumnus.higherStudies.length > 0 },
    { key: 'city', label: 'Current City', done: Boolean(alumnus.city) },
    { key: 'country', label: 'Country', done: Boolean(alumnus.country) },
    { key: 'hometown', label: 'Hometown', done: Boolean(extra.hometown) },
    { key: 'bio', label: 'About / Bio', done: Boolean(alumnus.bio) },
    { key: 'skills', label: 'Skills', done: Array.isArray(alumnus.skills) && alumnus.skills.length > 0 },
    { key: 'achievements', label: 'Achievements', done: Array.isArray(alumnus.achievements) && alumnus.achievements.length > 0 },
    { key: 'languages', label: 'Languages', done: Boolean(extra.languages) },
    { key: 'mentorshipTopics', label: 'How I Can Help', done: Boolean(extra.mentorshipTopics) },
    { key: 'linkedin', label: 'LinkedIn', done: Boolean(alumnus.linkedin) },
    { key: 'github', label: 'GitHub', done: Boolean(alumnus.github) },
    { key: 'website', label: 'Website', done: Boolean(alumnus.website) },
    { key: 'social', label: 'X (Twitter)', done: Boolean(alumnus.twitter) },
    { key: 'instagram', label: 'Instagram', done: Boolean(alumnus.instagram) },
    { key: 'phone', label: 'Phone / WhatsApp', done: Boolean(alumnus.phone) },
    { key: 'personalEmail', label: 'Contact Email', done: Boolean(alumnus.personalEmail || alumnus.email) }
  ];

  const completedCount = checks.filter(c => c.done).length;
  const totalCount = checks.length;
  const percentage = Math.round((completedCount / totalCount) * 100);
  const missingTop = checks.filter(c => !c.done).slice(0, 5);
  return { completedCount, totalCount, percentage, missingTop };
}
