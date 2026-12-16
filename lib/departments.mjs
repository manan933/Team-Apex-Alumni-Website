/**
 * ==========================================================================
 * SHARED ACADEMIC DEPARTMENT MAPPING & RBAC SCOPE DEFINITIONS
 * Used identically by Turso API endpoints, provisioning scripts, and UI.
 * Every distinct (degree, branch) group in the Turso alumni DB maps cleanly
 * to its owning Academic Department without overlap.
 * ==========================================================================
 */

import { normalizeAcademicProgram } from './academic.mjs';

export const ROLE_SUPER_ADMIN = 'super_admin';
export const ROLE_DEPT_ADMIN = 'dept_admin';
export const ROLE_ALUMNI = 'alumni';

export const ADMIN_REMOVE_ONLY_SECTIONS = new Set([
  'home_voice',
  'submissions',
  'news_spotlight'
]);

export const DEPT_ADMIN_SECTIONS = new Set([
  'alumni',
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

export const SUPER_ADMIN_ONLY_SECTIONS = new Set([
  'news_highlight',
  'news_yearbook',
  'key_highlight',
  'timeline',
  'donor',
  'donations',
  'home_ticker',
  'home_hub',
  'home_stat',
  'home_giving',
  'subscribers',
  'admin_accounts',
  'audit_logs'
]);

export const DEPARTMENT_SPECS = [
  {
    key: 'CSE',
    name: 'Computer Science & Engineering',
    shortLabel: 'CSE & AI/DS/CST',
    loginId: 'ADMIN-CSE',
    email: 'admin.cse@giet.edu',
    branches: ['BTECH CSE', 'BTECH CSE AIML', 'BTECH CSE DS', 'BTECH CST', 'MTECH CSE'],
    matchesNormalized(programme, course) {
      return (programme === 'BTECH' || programme === 'MTECH')
        && (course === 'CSE' || course === 'CSE AIML' || course === 'CSE DS' || course === 'CST');
    },
    sqlPredicate: "(UPPER(TRIM(COALESCE(degree,''))) IN ('BTECH','MTECH') AND UPPER(TRIM(COALESCE(branch,''))) IN ('CSE','CSE AIML','CSE DS','CST'))"
  },
  {
    key: 'IT',
    name: 'Information Technology',
    shortLabel: 'IT',
    loginId: 'ADMIN-IT',
    email: 'admin.it@giet.edu',
    branches: ['BTECH IT'],
    matchesNormalized(_programme, course) {
      return course === 'IT';
    },
    sqlPredicate: "(UPPER(TRIM(COALESCE(branch,''))) = 'IT')"
  },
  {
    key: 'ECE',
    name: 'Electronics, Communication & Instrumentation',
    shortLabel: 'ECE / AE&I / EIE / ETCE',
    loginId: 'ADMIN-ECE',
    email: 'admin.ece@giet.edu',
    branches: ['BTECH ECE', 'BTECH AE&I', 'BTECH EIE', 'BTECH ETCE', 'BTECH ECE VLSI', 'MTECH ECE', 'MTECH VLSI', 'MTECH AE&I'],
    matchesNormalized(_programme, course) {
      return course === 'ECE' || course === 'AE&I' || course === 'EIE' || course === 'ETCE' || course === 'VLSI' || course === 'ECE VLSI';
    },
    sqlPredicate: "(UPPER(TRIM(COALESCE(branch,''))) IN ('ECE','AE&I','EIE','ETCE','VLSI','ECE VLSI'))"
  },
  {
    key: 'EE',
    name: 'Electrical & Electronics Engineering',
    shortLabel: 'EE / EEE / Power Electronics',
    loginId: 'ADMIN-EE',
    email: 'admin.ee@giet.edu',
    branches: ['BTECH EEE', 'BTECH EE', 'MTECH PE'],
    matchesNormalized(_programme, course) {
      return course === 'EE' || course === 'EEE' || course === 'PE';
    },
    sqlPredicate: "(UPPER(TRIM(COALESCE(branch,''))) IN ('EE','EEE','PE'))"
  },
  {
    key: 'MECH',
    name: 'Mechanical Engineering',
    shortLabel: 'MECH & MTech Mech',
    loginId: 'ADMIN-MECH',
    email: 'admin.mech@giet.edu',
    branches: ['BTECH MECH', 'MTECH MECH', 'MTECH MANUFACTURING', 'MTECH MD', 'MTECH THERMAL'],
    matchesNormalized(_programme, course) {
      return course === 'MECH' || course === 'MANUFACTURING' || course === 'MD' || course === 'THERMAL';
    },
    sqlPredicate: "(UPPER(TRIM(COALESCE(branch,''))) IN ('MECH','MANUFACTURING','MD','THERMAL'))"
  },
  {
    key: 'CIVIL',
    name: 'Civil Engineering',
    shortLabel: 'CIVIL / CTM / SE',
    loginId: 'ADMIN-CIVIL',
    email: 'admin.civil@giet.edu',
    branches: ['BTECH CIVIL', 'MTECH CTM', 'MTECH SE'],
    matchesNormalized(_programme, course) {
      return course === 'CIVIL' || course === 'CTM' || course === 'SE';
    },
    sqlPredicate: "(UPPER(TRIM(COALESCE(branch,''))) IN ('CIVIL','CTM','SE'))"
  },
  {
    key: 'CHEM',
    name: 'Chemical Engineering & PCPR',
    shortLabel: 'CHEM & PCPR',
    loginId: 'ADMIN-CHEM',
    email: 'admin.chem@giet.edu',
    branches: ['BTECH CHEM', 'MTECH CHEM', 'BTECH PCPR'],
    matchesNormalized(programme, course) {
      return (programme === 'BTECH' || programme === 'MTECH') && (course === 'CHEM' || course === 'PCPR');
    },
    sqlPredicate: "(UPPER(TRIM(COALESCE(degree,''))) IN ('BTECH','MTECH') AND UPPER(TRIM(COALESCE(branch,''))) IN ('CHEM','PCPR'))"
  },
  {
    key: 'BIOTECH',
    name: 'Biotechnology & Life Sciences',
    shortLabel: 'BIOTECH & LIFE SCI',
    loginId: 'ADMIN-BIOTECH',
    email: 'admin.biotech@giet.edu',
    branches: ['BTECH BIOTECH', 'MTECH BIOTECH', 'MSC BIOTECH', 'MSC LIFE SCI'],
    matchesNormalized(_programme, course) {
      return course === 'BIOTECH' || course === 'LIFE SCI';
    },
    sqlPredicate: "(UPPER(TRIM(COALESCE(branch,''))) IN ('BIOTECH','LIFE SCI'))"
  },
  {
    key: 'AGRI',
    name: 'Agriculture & Agricultural Engineering',
    shortLabel: 'AGRI & AGE',
    loginId: 'ADMIN-AGRI',
    email: 'admin.agri@giet.edu',
    branches: ['BSC AGRI', 'BTECH AGE', 'MSC AGRONOMY', 'MSC HORTICULTURE'],
    matchesNormalized(_programme, course) {
      return course === 'AGRI' || course === 'AGE' || course === 'AGRONOMY' || course === 'HORTICULTURE';
    },
    sqlPredicate: "(UPPER(TRIM(COALESCE(branch,''))) IN ('AGRI','AGE','AGRONOMY','HORTICULTURE'))"
  },
  {
    key: 'META',
    name: 'Metallurgical & Materials Engineering',
    shortLabel: 'META',
    loginId: 'ADMIN-META',
    email: 'admin.meta@giet.edu',
    branches: ['BTECH META'],
    matchesNormalized(_programme, course) {
      return course === 'META';
    },
    sqlPredicate: "(UPPER(TRIM(COALESCE(branch,''))) = 'META')"
  },
  {
    key: 'MGMT',
    name: 'Management Studies',
    shortLabel: 'MBA / BBA',
    loginId: 'ADMIN-MGMT',
    email: 'admin.mgmt@giet.edu',
    branches: ['MBA', 'BBA', 'MBA HR & MARKETING', 'MBA MARKETING & FINANCE', 'MBA FINANCE', 'MBA HR', 'BBA & MBA'],
    matchesNormalized(programme) {
      return programme === 'MBA' || programme === 'BBA' || programme === 'BBA & MBA';
    },
    sqlPredicate: "(UPPER(TRIM(COALESCE(degree,''))) IN ('MBA','BBA','BBA & MBA'))"
  },
  {
    key: 'MCA',
    name: 'Computer Applications',
    shortLabel: 'MCA / BCA',
    loginId: 'ADMIN-MCA',
    email: 'admin.mca@giet.edu',
    branches: ['MCA', 'BCA'],
    matchesNormalized(programme) {
      return programme === 'MCA' || programme === 'BCA';
    },
    sqlPredicate: "(UPPER(TRIM(COALESCE(degree,''))) IN ('MCA','BCA'))"
  },
  {
    key: 'BSH',
    name: 'Basic Sciences & Humanities',
    shortLabel: 'Physics / Chem / Math / English',
    loginId: 'ADMIN-BSH',
    email: 'admin.bsh@giet.edu',
    branches: ['MSC CHEM', 'MSC PHY', 'MSC MATH', 'MA ENGLISH', 'MSC'],
    matchesNormalized(programme, course) {
      if (programme === 'MA' && course === 'ENGLISH') return true;
      if (programme === 'MSC' && (course === 'CHEM' || course === 'PHY' || course === 'MATH' || !course)) return true;
      return false;
    },
    sqlPredicate: "((UPPER(TRIM(COALESCE(degree,''))) = 'MSC' AND UPPER(TRIM(COALESCE(branch,''))) IN ('CHEM','PHY','MATH','')) OR (UPPER(TRIM(COALESCE(degree,''))) = 'MA' AND UPPER(TRIM(COALESCE(branch,''))) = 'ENGLISH'))"
  }
];

export const DEPARTMENT_BY_KEY = new Map(
  DEPARTMENT_SPECS.map(d => [d.key, d])
);

export function normalizeDepartmentKey(raw) {
  const clean = String(raw || '').trim().toUpperCase().replace(/[^A-Z0-9_]/g, '');
  return DEPARTMENT_BY_KEY.has(clean) ? clean : '';
}

export function getDepartmentInfo(key) {
  const normalized = normalizeDepartmentKey(key);
  return normalized ? DEPARTMENT_BY_KEY.get(normalized) : null;
}

export function resolveDepartmentForAlumnus(degree = '', branch = '', rollNo = '') {
  const acad = normalizeAcademicProgram(degree, branch, rollNo);
  const programme = (acad.programme || String(degree || '').trim().toUpperCase());
  const course = (acad.programme ? acad.course : String(branch || '').trim().toUpperCase());

  for (const spec of DEPARTMENT_SPECS) {
    if (spec.matchesNormalized(programme, course)) {
      return spec.key;
    }
  }
  return '';
}

export function doesAlumnusMatchDepartment(deptKey, degree = '', branch = '', rollNo = '') {
  const normalizedDept = normalizeDepartmentKey(deptKey);
  if (!normalizedDept) return false;
  return resolveDepartmentForAlumnus(degree, branch, rollNo) === normalizedDept;
}

export function buildDepartmentAlumniSqlFilter(deptKey) {
  const spec = getDepartmentInfo(deptKey);
  if (!spec) return '1 = 0';
  return spec.sqlPredicate;
}

export function isSectionAllowedForRole(sectionKey, role) {
  if (role === ROLE_SUPER_ADMIN) {
    return DEPT_ADMIN_SECTIONS.has(sectionKey) || SUPER_ADMIN_ONLY_SECTIONS.has(sectionKey) || sectionKey === 'overview';
  }
  if (role === ROLE_DEPT_ADMIN) {
    return DEPT_ADMIN_SECTIONS.has(sectionKey) || sectionKey === 'overview';
  }
  return false;
}
