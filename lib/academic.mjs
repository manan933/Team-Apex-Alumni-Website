/**
 * ==========================================================================
 * SHARED ACADEMIC PROGRAMME & COURSE NORMALIZER
 * Canonicalizes diverse college spreadsheet Degree/Branch entries into clean
 * "PROGRAMME COURSE" badges (e.g. "BTECH CSE", "BTECH EE", "MTECH SE").
 * ==========================================================================
 */

const INVALID_TOKENS = /^(n\/?a|na|none|nil|null|undefined|not available|not applicable|-+|_+|\.+)$/i;

const BTECH_COURSES = new Set([
  'CSE', 'CSE AIML', 'CSE DS', 'CST', 'IT', 'ECE', 'ECE VLSI', 'ETCE',
  'EE', 'EEE', 'AE&I', 'EIE', 'MECH', 'CIVIL', 'CHEM', 'BIOTECH',
  'META', 'AGE', 'PCPR'
]);

const MTECH_COURSES = new Set([
  'CTM', 'SE', 'PE', 'MD', 'VLSI', 'THERMAL', 'MANUFACTURING', 'HP&TE'
]);

const MSC_COURSES = new Set([
  'PHY', 'MATH', 'LIFE SCI', 'AGRONOMY', 'HORTICULTURE'
]);

const STANDALONE_PROGRAMMES = new Set(['MBA', 'MCA', 'BBA', 'BCA', 'PHD']);

function cleanRaw(val) {
  const s = String(val ?? '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
  return INVALID_TOKENS.test(s) ? '' : s;
}

function normalizeProgrammeToken(raw) {
  const compact = String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!compact) return '';
  if (/^(BTECH|BE|BACHELOROFTECH|BACHELOROFE)/.test(compact)) return 'BTECH';
  if (/^(MTECH|MASTEROFT)/.test(compact)) return 'MTECH';
  if (/^(MSC|MSCIENCE)/.test(compact)) return 'MSC';
  if (/^(BSCAG|BSA|SOA|AGRICULTURE|AGRI|BSC)$/.test(compact)) return 'BSC';
  if (/^MBA/.test(compact)) return 'MBA';
  if (/^MCA/.test(compact)) return 'MCA';
  if (/^BBA/.test(compact)) return 'BBA';
  if (/^BCA/.test(compact)) return 'BCA';
  if (/^(MA|MASTEROFARTS)$/.test(compact)) return 'MA';
  if (/^PHD/.test(compact)) return 'PHD';
  return '';
}

function stripLeadingProgrammePrefix(raw) {
  let s = cleanRaw(raw);
  // Remove honor annotations like "(GOLD MEDALIST)"
  s = s.replace(/\(\s*gold\s*medalist\s*\)/gi, '').trim();
  // Remove trailing " - BTECH" or ", B.Tech"
  s = s.replace(/[\s,-]+(?:B\.?\s*TECH\.?|M\.?\s*TECH\.?)$/i, '').trim();

  // Strip leading programme prefixes cleanly only before delimiters or whitespace:
  // "M.TECH-CSE", "M.SC(CHEM.)", "B-Tech in CSE", "BE (IT)", "B.Tech.", "M A ENGLISH"
  const leading = /^(?:B\.?\s*TECH\.?|B-?TECH|B\.?\s*E\.?|M\.?\s*TECH\.?|M-?TECH|M\.?\s*SC\.?|MSC|B\.?\s*SC\.?|BSC|M\.?\s*A\.?|BE)(?=\s*[-:(/.\s]|(?:\s+in\b)|$)/i;
  if (leading.test(s)) {
    const after = s.replace(leading, '').replace(/^[\s\-:/.)]+/, '').replace(/^in\s+/i, '');
    s = after.replace(/^\(([^)]+)\)$/, '$1').replace(/\)$/, '').trim();
  }
  return s;
}

function normalizeCourseToken(rawCourse, inferredProg = '', hadRawChemWord = false) {
  let c = cleanRaw(rawCourse);
  if (!c) return '';

  // Remove stray punctuation & standardize separators
  c = c.replace(/^[\s\-:()]+|[\s\-:()]+$/g, '').replace(/\s+/g, ' ').trim();
  const compact = c.toUpperCase().replace(/[^A-Z0-9&]/g, '');

  // M.Sc / B.Sc Agriculture checks
  if (/^(B\.?\s*SC\.?\s*\(?AG(?:RI(?:CULTURE)?)?\)?|B\s*SC\s*AGRI(?:CULTURE)?|AGRI(?:CULTURE)?|AGRICULTURE)$/i.test(c) || /^(BSCAG|BSA|AGRI|AGRICULTURE)$/.test(compact)) {
    if (inferredProg === 'BTECH') return 'AGE';
    return 'AGRI';
  }
  if (compact === 'AG') {
    return inferredProg === 'BSC' ? 'AGRI' : 'AGE';
  }

  // Exact MBA specialization cleanup: "MBA ( HR & Marketing )", "MBA - Finance"
  if (/^MBA\b/i.test(c)) {
    const spec = c.replace(/^MBA\b[\s\-:(]*/i, '').replace(/\)$/, '').trim();
    if (!spec) return '';
    const cleanedSpec = spec.toUpperCase().replace(/\s+AND\s+/g, ' & ').replace(/\s+/g, ' ');
    return cleanedSpec === 'HR MARKETING' ? 'HR & MARKETING' : cleanedSpec;
  }

  // Exact Engineering & PG course canonicalization
  if (compact === 'CSE' || compact === 'CS' || compact === 'COMPUTERSCIENCE' || compact === 'COMPUTERSCIENCEANDENGINEERING' || compact === 'CSEPIO') return 'CSE';
  if (compact === 'CSEAIML' || compact === 'AIML') return 'CSE AIML';
  if (compact === 'CSEDS') return 'CSE DS';
  if (compact === 'CST') return 'CST';
  if (compact === 'IT' || compact === 'INFORMATIONTECHNOLOGY') return 'IT';
  if (compact === 'ECE' || compact === 'ELECTRONICS' || compact === 'ELECTRONICSENGINEERING') return 'ECE';
  if (compact === 'ECEVLSI') return 'ECE VLSI';
  if (compact === 'ETCE' || compact === 'ETC') return 'ETCE';
  if (compact === 'EE' || compact === 'ELECTRICAL' || compact === 'ELECTRICALENGINEERING' || compact === 'BTECHELECTRICAL') return 'EE';
  if (compact === 'EEE') return 'EEE';
  if (compact === 'AEI' || compact === 'AE&I' || compact === 'AEIE' || compact === 'APPLIEDELECTRONICSANDINSTRUMENTATION') return 'AE&I';
  if (compact === 'EIE' || compact === 'E&I' || compact === 'ELECTRONICS&INSTRUMENTATION' || compact === 'ELECTRONICSANDINSTRUMENTATION' || compact === 'ELECTRONICSANDINSTRUMENTATIONENGG' || compact === 'ELECTRONICSANDINSTRUMENTATIONENGINEERING' || compact === 'ELECTRONIC&INSTRUMENTATION') return 'EIE';
  if (compact === 'MECH' || compact === 'MECHANICAL' || compact === 'MECHANICALENGINEERING' || compact === 'MECHANICALENGINEER' || compact === 'BACHELOROFMECHANICALENGG') return 'MECH';
  if (compact === 'CIVIL' || compact === 'CIVILENGINEERING') return 'CIVIL';
  if (compact === 'CHEM' || compact === 'CHE' || compact === 'CHEMICAL' || compact === 'CHEMICALENGG' || compact === 'CHEMICALENGINEERING' || compact === 'CHEMICALENGINEER') return 'CHEM';
  if (compact === 'CHEMISTRY' || hadRawChemWord) return 'CHEM';
  if (compact === 'PHY' || compact === 'PHYSICS') return 'PHY';
  if (compact === 'MATH' || compact === 'MATHEMATICS') return 'MATH';
  if (compact === 'BIOTECH' || compact === 'BT' || compact === 'BIO' || compact === 'BIOTECHNOLOGY') return 'BIOTECH';
  if (compact === 'LIFESCI' || compact === 'LIFESCIENCE' || compact === 'LIFESCIENCES' || compact === 'LS' || compact === 'LIFESC') return 'LIFE SCI';
  if (compact === 'META') return 'META';
  if (compact === 'AGE') return 'AGE';
  if (compact === 'PCPR') return 'PCPR';
  if (compact === 'CTM' || compact === 'CTMO' || compact === 'CTMPIO') return 'CTM';
  if (compact === 'SE' || compact === 'SEPIO' || compact === 'STRUCTURALENGG') return 'SE';
  if (compact === 'PE') return 'PE';
  if (compact === 'MD' || compact === 'MDPIO' || compact === 'MACHINEDESIGN') return 'MD';
  if (compact === 'VLSI') return 'VLSI';
  if (compact === 'TE' || compact === 'HPTE' || compact === 'HP&TE' || compact === 'HEATPOWERTHEMALENGG' || compact === 'HEATPOWER&THERMALENGG' || compact === 'THERMAL') return 'THERMAL';
  if (compact === 'MFT' || compact === 'MT' || compact === 'MANUFACTURING') return 'MANUFACTURING';
  if (compact === 'AGRONOMY') return 'AGRONOMY';
  if (compact === 'HORTICULTURE') return 'HORTICULTURE';
  if (compact === 'ENGLISH') return 'ENGLISH';

  // Single standalone degree tokens handled at programme level
  if (STANDALONE_PROGRAMMES.has(compact) || compact === 'MTECH' || compact === 'BTECH' || compact === 'MSC') {
    return '';
  }

  return c.toUpperCase();
}

function inferFromRollNo(rollNo) {
  const r = cleanRaw(rollNo).toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!r) return { programme: '', course: '' };

  const mtechMatch = r.match(/^\d{2,3}MT([A-Z]{2,5})\d+/);
  if (mtechMatch) {
    const code = mtechMatch[1];
    return { programme: 'MTECH', course: normalizeCourseToken(code, 'MTECH') || code };
  }

  const pgMatch = r.match(/^\d{2,3}PG([A-Z]{2,4})\d+/);
  if (pgMatch) {
    const code = pgMatch[1];
    if (code === 'ENG') return { programme: 'MA', course: 'ENGLISH' };
    if (code === 'CH') return { programme: 'MSC', course: 'CHEM' };
    if (code === 'PH') return { programme: 'MSC', course: 'PHY' };
    if (code === 'MT') return { programme: 'MSC', course: 'MATH' };
    if (code === 'LS') return { programme: 'MSC', course: 'LIFE SCI' };
    if (code === 'BT') return { programme: 'MSC', course: 'BIOTECH' };
  }

  if (/^\d{2,3}BAG\d+/.test(r)) {
    return { programme: 'BSC', course: 'AGRI' };
  }

  const stdMatch = r.match(/^\d{2,3}(MBA|MCA|BBA|BCA)\d+/);
  if (stdMatch) {
    return { programme: stdMatch[1], course: '' };
  }

  const btechMatch = r.match(/^\d{2,3}(CSEAIML|CSEDS|CSE|EEE|ECE|EE|MECH|CIVIL|CHEM|IT|AEI|EIE|BT|META|AGE|CST|PCPR)\d+/);
  if (btechMatch) {
    return { programme: 'BTECH', course: normalizeCourseToken(btechMatch[1], 'BTECH') };
  }

  return { programme: '', course: '' };
}

/**
 * Normalizes any (degree, branch, rollNo) tuple into clean canonical fields:
 *   { programme: 'BTECH', course: 'CSE', badge: 'BTECH CSE' }
 */
export function normalizeAcademicProgram(rawDegree = '', rawBranch = '', rollNo = '') {
  const deg = cleanRaw(rawDegree);
  const br = cleanRaw(rawBranch);
  const roll = cleanRaw(rollNo);

  // Special multi-degree annotations preserved cleanly without mangling
  if (/^B\.?\s*Tech['’]?\d+.*M\.?\s*Tech/i.test(br)) {
    return { programme: 'BTECH & MTECH', course: '', badge: 'BTECH & MTECH' };
  }
  if (/B\.?\s*Tech.*M\.?\s*Tech.*Ph\.?\s*D/i.test(br)) {
    return { programme: 'BTECH, MTECH & PHD', course: '', badge: 'BTECH, MTECH & PHD' };
  }
  if (/^BBA\s*[,/&]\s*MBA$/i.test(br)) {
    return { programme: 'BBA & MBA', course: '', badge: 'BBA & MBA' };
  }

  let programme = normalizeProgrammeToken(deg) || normalizeProgrammeToken(br);
  const rollHint = inferFromRollNo(roll);

  // If degree token came from BSc Ag alias ("SOA", "BScAG", "B.SC.AG"), force Agriculture course
  const isAgriInput =
    /\b(AGRI|AGRICULTURE|BSC\s*AG|B\.?\s*SC\.?\s*\(?AG)\b/i.test(`${deg} ${br}`) ||
    /^(SOA|BScAG|BSCAG|BSA)$/i.test(deg.replace(/\s+/g, ''));

  const strippedBranch = stripLeadingProgrammePrefix(br);
  const rawUpperCompact = `${deg} ${br}`.toUpperCase().replace(/[^A-Z]/g, '');
  const hadRawChemistryWord = /\bCHEMISTRY\b/i.test(br) || /MSCC?HE?M/i.test(rawUpperCompact);

  let course = '';
  if (isAgriInput && rollHint.programme !== 'BTECH' && programme !== 'BTECH') {
    programme = 'BSC';
    course = 'AGRI';
  } else {
    course = normalizeCourseToken(strippedBranch || br, programme, hadRawChemistryWord);
  }

  // Handle MBA specializations embedded in branch ("MBA (Finance)", "Mba HR and Marketing")
  if (!course && /^MBA\b/i.test(br)) {
    course = normalizeCourseToken(br, 'MBA');
  }

  // Prevent wrongly tagged MSc English when roll_no/subject is M.A. English
  if (course === 'ENGLISH') {
    programme = 'MA';
  }

  // Handle "AG" rows like 19AGE001 that should be BTECH AGE (not BSC AGRI)
  if ((course === 'AGE' || /^AG$/i.test(br)) && rollHint.programme === 'BTECH') {
    programme = 'BTECH';
    course = rollHint.course || 'AGE';
  }

  // Handle M.Sc Chemistry when degree was blank and branch was "CHEMISTRY" (roll 19PGCH*)
  if (!programme && course === 'CHEM' && hadRawChemistryWord) {
    programme = 'MSC';
  }

  // Handle M.Sc Bio/Biotech vs B.Tech Biotech cleanly
  if (!programme && course === 'BIOTECH') {
    const explicitMsc = /\b(M\.?\s*SC|MSC|PG)\b/i.test(`${deg} ${br} ${roll}`);
    const explicitMtech = /\b(M\.?\s*TECH|MTECH)\b/i.test(`${deg} ${br} ${roll}`);
    programme = explicitMtech ? 'MTECH' : (explicitMsc ? 'MSC' : 'BTECH');
  }

  // Infer missing programme from canonical course sets
  if (!programme && course) {
    if (MTECH_COURSES.has(course)) programme = 'MTECH';
    else if (MSC_COURSES.has(course)) programme = 'MSC';
    else if (BTECH_COURSES.has(course)) programme = 'BTECH';
  }

  // Infer from roll_no when degree or branch remained empty
  if (!programme && rollHint.programme) {
    programme = rollHint.programme;
  }
  if (!course && rollHint.course && (!programme || programme === rollHint.programme)) {
    course = rollHint.course;
  }

  // Deduplicate single-tier programmes like MBA + MBA -> programme: MBA, course: ''
  if (programme && course && course.toUpperCase() === programme.toUpperCase()) {
    course = '';
  }

  // Clean up standalone courses where course holds MBA/MCA/BBA/BCA/PHD
  if (!programme && STANDALONE_PROGRAMMES.has(course)) {
    programme = course;
    course = '';
  }

  const badge = [programme, course].filter(Boolean).join(' ').trim();
  return { programme, course, badge };
}
