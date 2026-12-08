/**
 * ==========================================================================
 * INITIALIZE TURSO SCHEMA & SEED VERIFIED GIET INSTITUTIONAL CONTENT
 * Usage: node scripts/init-db.mjs
 * NOTE: Intentionally seeds ONLY real campus content (events, news, videos,
 * donors, placements, timeline, homepage elements) and leaves the `alumni`
 * table clean so real spreadsheet records can be imported with zero fake alumni.
 * ==========================================================================
 */

import { getDb, ensureSchema } from '../lib/db.mjs';

const NOW = new Date().toISOString();

export const SEED_SUBMISSIONS = [
  {
    id: 'story-giet-tejas',
    title: 'GIET Hosts DPIIT & Startup Odisha "TEJAS" Summit',
    category: 'Startups',
    excerpt: 'AIC-GIETU Foundation partnered with STPI, IIT Bhubaneswar, and PhonePe leaders to mentor regional founders.',
    body: 'GIET University hosted the TEJAS entrepreneurship summit under DPIIT and Startup Odisha at its Gunupur campus. Through the AIC-GIETU Foundation incubator, founders and students discussed product development and early-stage mentoring with guests from STPI, IIT Bhubaneswar, and PhonePe.',
    image_url: 'images/news/giet-tejas-startup-odisha.webp',
    author_name: 'AIC-GIETU Foundation',
    author_uid: 'staff-alumni-cell',
    author_role: 'Innovation & Incubation Cell',
    status: 'approved',
    created_at: '2026-08-12T09:15:00Z'
  },
  {
    id: 'story-giet-learnathon',
    title: 'GIET Concludes National Hackathon LEARNATHON 5.0',
    category: 'Achievement',
    excerpt: 'Students spent four days building AI, cloud, and IoT prototypes under faculty and alumni review.',
    body: 'LEARNATHON 5.0 concluded at GIET University Gunupur with student teams presenting software and hardware prototypes built alongside Incubatee Innovation Foundation and Quality Thought Future Skill Foundation.',
    image_url: 'images/news/giet-learnathon-hackathon.webp',
    author_name: 'Student Innovation Council',
    author_uid: 'staff-alumni-cell',
    author_role: 'GIET Learnathon Committee',
    status: 'approved',
    created_at: '2026-08-25T11:00:00Z'
  },
  {
    id: 'story-giet-pharmacist',
    title: 'School of Pharmacy Marks World Pharmacist Day 2026',
    category: 'Research',
    excerpt: 'Students and faculty held a seminar on antimicrobial resistance (AMR) and medicine safety.',
    body: "In association with the International Pharmaceutical Federation (FIP), GIET University's School of Pharmacy observed World Pharmacist Day 2026 with talks on rational medicine use and combating antimicrobial resistance.",
    image_url: 'images/news/giet-world-pharmacist-day.webp',
    author_name: 'School of Pharmacy',
    author_uid: 'staff-alumni-cell',
    author_role: 'Department of Pharmaceutical Sciences',
    status: 'approved',
    created_at: '2026-09-25T10:00:00Z'
  },
  {
    id: 'story-giet-nss',
    title: 'GIET NSS Unit Organizes Campus Blood Donation Camp',
    category: 'Campus',
    excerpt: 'Students, staff, and volunteers collected 300+ units of blood at the MBA Auditorium on NSS Day.',
    body: "On September 24, the GIET University NSS unit organized a campus blood donation drive at the MBA Auditorium under 'Share Life, Donate Blood', with 300+ units collected for local healthcare needs.",
    image_url: 'images/news/giet-nss-blood-donation-camp.webp',
    author_name: 'GIET NSS Unit',
    author_uid: 'staff-alumni-cell',
    author_role: 'Office of Student Affairs',
    status: 'approved',
    created_at: '2026-09-24T16:00:00Z'
  },
  {
    id: 'story-giet-sports',
    title: 'GIET Celebrates National Sports Day Across Campus Grounds',
    category: 'Events',
    excerpt: 'Student teams competed in cricket, basketball, badminton, and track events to honor Major Dhyan Chand.',
    body: 'GIET University celebrated National Sports Day across its campus fields with inter-department tournaments in basketball, cricket, badminton, and athletics in memory of Major Dhyan Chand.',
    image_url: 'images/news/giet-national-sports-day.webp',
    author_name: 'GIET Sports Council',
    author_uid: 'staff-alumni-cell',
    author_role: 'Department of Physical Education',
    status: 'approved',
    created_at: '2026-08-29T15:00:00Z'
  },
  {
    id: 'story-giet-001',
    title: 'GIET University Receives National Education Excellence Award',
    category: 'Achievement',
    excerpt: 'Union Minister Shri Ramdas Athawale honored GIET University for academic and engineering standards.',
    body: "GIET University received the National Education Excellence Award presented by Union Minister of State Shri Ramdas Athawale. The award recognizes the university's engineering teaching, campus labs, and graduate outcomes.",
    image_url: 'images/news/education-excellence-award.webp',
    author_name: 'GIET Editorial Board',
    author_uid: 'staff-alumni-cell',
    author_role: 'University Media Office',
    status: 'approved',
    created_at: '2026-08-22T10:00:00Z'
  },
  {
    id: 'story-giet-002',
    title: 'Shakti Prasad Pattnaik Joins Amazon as Software Engineer',
    category: 'Career',
    excerpt: 'B.Tech CSE graduate shares lessons from Persistent Systems, Deloitte, and GIET campus mentorship.',
    body: 'After completing B.Tech CSE at GIET University, Shakti Prasad Pattnaik worked on backend systems at Persistent Systems and cloud delivery at Deloitte before joining Amazon. He credits strong fundamentals and peer code reviews on campus.',
    image_url: 'images/news/shakti-prasad-pattnaik-amazon.webp',
    author_name: "Shakti Prasad Pattnaik ('18)",
    author_uid: '',
    author_role: 'Software Engineer, Amazon',
    status: 'approved',
    created_at: '2026-08-18T14:30:00Z'
  },
  {
    id: 'story-giet-004',
    title: '3rd Annual Convocation Scheduled for October 16, 2026',
    category: 'Campus',
    excerpt: 'Graduating batches will gather at the Gunupur campus for the 3rd Annual Convocation ceremony.',
    body: 'GIET University will host its 3rd Annual Convocation on October 16, 2026 at the Gunupur campus to confer undergraduate and postgraduate degrees alongside visiting alumni guests.',
    image_url: 'images/news/annual-convocation-2026.webp',
    author_name: 'Office of Academic Affairs',
    author_uid: 'staff-alumni-cell',
    author_role: 'Academic Affairs',
    status: 'pending',
    created_at: '2026-09-01T12:00:00Z'
  }
];

function cItem(id, section, sortOrder, fields = {}) {
  return {
    id,
    section,
    sort_order: sortOrder,
    title: fields.title || '',
    subtitle: fields.subtitle || '',
    category: fields.category || '',
    badge_text: fields.badge_text || '',
    date_label: fields.date_label || '',
    time_label: fields.time_label || '',
    location: fields.location || '',
    organizer_or_role: fields.organizer_or_role || '',
    company_or_org: fields.company_or_org || '',
    batch_label: fields.batch_label || '',
    amount_inr: Number(fields.amount_inr || 0),
    description: fields.description || '',
    body: fields.body || '',
    image_url: fields.image_url || '',
    media_url: fields.media_url || '',
    embed_id: fields.embed_id || '',
    external_url: fields.external_url || '',
    status_badge: fields.status_badge || '',
    verified: fields.verified === undefined ? 1 : Number(Boolean(fields.verified)),
    metadata_json: JSON.stringify(fields.metadata || {}),
    created_at: fields.created_at || NOW,
    updated_at: NOW
  };
}

export const SEED_CONTENT_ITEMS = [
  // Featured Stories (News page hero cards)
  cItem('lead-editorial', 'news_featured', 1, {
    title: 'GIET University Receives National Education Excellence Award',
    category: 'Achievement',
    badge_text: 'ACADEMIC RECOGNITION',
    organizer_or_role: 'By Editorial Board · Campus Dispatch',
    description: "Hon'ble Union Minister Shri Ramdas Athawale recognized GIET University for engineering education and campus facilities.",
    body: "GIET University received the National Education Excellence Award presented by Union Minister of State Shri Ramdas Athawale. The award recognizes the university's focus on engineering instruction, laboratory infrastructure, and graduate outcomes.",
    image_url: 'images/news/education-excellence-award.webp',
    metadata: { slot: 'lead' }
  }),
  cItem('story-101', 'news_featured', 2, {
    title: 'Smart Bin IoT Project Built at GIET Campus Hackathon',
    category: 'Achievement',
    organizer_or_role: 'Student Innovation Team',
    batch_label: 'Class of 2025 Engineering Cohort',
    description: 'Students built a sensor-enabled waste bin alert prototype during the campus hackathon.',
    body: 'Developed during the GIET Campus Hackathon, this student IoT project pairs ultrasonic fill-level sensors with a basic route dashboard so campus maintenance teams can empty bins on schedule.',
    image_url: 'images/news/smart-bin-hackathon.webp',
    metadata: { slot: 'side' }
  }),
  cItem('story-103', 'news_featured', 3, {
    title: 'GIET University 3rd Annual Convocation Set for October 2026',
    category: 'Campus',
    organizer_or_role: 'Office of Academic Affairs',
    description: 'Scheduled for October 16, 2026 at the Gunupur campus.',
    body: 'GIET University will hold its 3rd Annual Convocation on October 16, 2026 at the Gunupur campus. Undergraduate and postgraduate degrees will be conferred in the presence of university leaders, faculty, and alumni speakers.',
    image_url: 'images/news/annual-convocation-2026.webp',
    metadata: { slot: 'side' }
  }),

  // Stories & Essays
  cItem('essay-isro-space', 'news_essay', 1, {
    title: 'ISRO Space Science & Satellite Exhibition on Campus',
    category: 'Research',
    badge_text: 'AEROSPACE & PHYSICS',
    organizer_or_role: 'School of Engineering & Technology',
    description: 'Faculty and students displayed scale models of PSLV, SSLV, and Chandrayaan-3 modules on campus in Gunupur.',
    body: 'GIET University hosted an educational ISRO exhibition displaying scale models of PSLV, SSLV, and Chandrayaan-3 modules. Faculty talks introduced engineering students to satellite telemetry, propulsion basics, and space systems.',
    image_url: 'images/news/giet-isro-space-exhibition.webp'
  }),
  cItem('essay-van-mahotsav', 'news_essay', 2, {
    title: 'Van Mahotsav 2026 Tree Plantation Drive at GIET Campus',
    category: 'Campus',
    badge_text: 'GREEN CAMPUS · GUNUPUR',
    organizer_or_role: 'GIET NSS Unit',
    description: 'Students, NSS volunteers, and visiting officials planted 500+ saplings across the Gunupur campus.',
    body: 'During Van Mahotsav 2026, GIET University NSS volunteers joined local officials and students to plant over 500 native fruit and shade trees across the Gunupur campus.',
    image_url: 'images/news/giet-van-mahotsav-plantation.webp'
  }),
  cItem('essay-yoga-day', 'news_essay', 3, {
    title: 'International Yoga Day 2026 at GIET Basketball Arena',
    category: 'Events',
    badge_text: 'WELLNESS & SPORTS',
    organizer_or_role: 'GIET Sports & Wellness Council',
    description: 'Students, faculty, and staff joined a morning yoga and meditation session on campus in Gunupur.',
    body: 'Students, faculty members, and campus staff gathered at the GIET University Basketball Arena for International Yoga Day 2026, practicing guided asanas and breathing exercises focused on daily health.',
    image_url: 'images/news/giet-international-yoga-day.webp'
  }),

  // Student Projects & Highlights
  cItem('bt-tricolor-drone', 'news_project', 1, {
    title: 'Student Drone Flight Demo at GIET Campus Event',
    category: 'Research',
    badge_text: 'ROBOTICS & DRONE CLUB',
    organizer_or_role: 'GIET Robotics & Drone Club',
    description: 'GIET engineering students built and flew a custom tri-color quadcopter during a campus celebration.',
    body: "Students from GIET University's engineering clubs built and demonstrated a custom tri-color drone flight on campus, showcasing flight stability and hardware assembly.",
    image_url: 'images/news/giet-tricolor-drone-flight.webp'
  }),
  cItem('bt-learnathon', 'news_project', 2, {
    title: 'LEARNATHON 5.0 Four-Day Campus Coding & IoT Sprint',
    category: 'Awards',
    badge_text: 'HACKATHON · LEARNATHON 5.0',
    organizer_or_role: 'Student Innovation Council',
    description: 'Student teams built working AI and IoT prototypes over four days with feedback from alumni and faculty.',
    body: 'LEARNATHON 5.0 brought undergraduate engineering teams together at GIET Gunupur to design software, cloud, and embedded prototypes with feedback from visiting technical mentors.',
    image_url: 'eventImages/LEARNATHON 5.0.webp'
  }),
  cItem('bt-civil-site', 'news_project', 3, {
    title: 'Civil Engineering Field Study on Campus Construction',
    category: 'Research',
    badge_text: 'CIVIL ENGINEERING',
    organizer_or_role: 'Department of Civil Engineering',
    description: 'Civil engineering faculty and students reviewed concrete testing and site engineering methods in Gunupur.',
    body: 'Department of Civil Engineering faculty and students carried out material strength and sustainable concrete testing during field lab sessions on campus.',
    image_url: 'images/news/giet-civil-engineering-site.webp'
  }),

  // Campus Highlights
  cItem('camp-hl-1', 'news_highlight', 1, {
    title: 'Gunupur Academic & Engineering Campus',
    badge_text: 'FOUNDED 1997',
    description: 'Serving undergraduate and postgraduate students across engineering, pharmacy, and management programs in Odisha.',
    image_url: 'videos images/campus1.webp'
  }),
  cItem('camp-hl-2', 'news_highlight', 2, {
    title: 'Shurjan & Avyakta Annual Campus Gatherings',
    badge_text: 'ALUMNI EVENTS',
    description: 'Annual campus fests bringing students and returning graduates together for talks, stage events, and reunions.',
    image_url: 'videos images/reunioun1.webp'
  }),
  cItem('camp-hl-3', 'news_highlight', 3, {
    title: '₹28.5L+ in Verified Alumni & Campus Contributions',
    badge_text: 'STUDENT SUPPORT',
    description: 'Contributions supporting student scholarships, digital projectors, water coolers, and campus safety equipment.',
    image_url: 'eventImages/convocation.webp'
  }),

  // News Alumni Spotlight
  cItem('spotlight-shakti-pattnaik', 'news_spotlight', 1, {
    title: 'Shakti Prasad Pattnaik',
    subtitle: 'Software Engineer, Amazon',
    badge_text: 'B.Tech Computer Science & Engineering · GIET University',
    description: 'A journey of growth, perseverance and continuous learning. From Persistent Systems to Deloitte, and now to Amazon — truly inspiring!',
    body: 'After graduating in Computer Science & Engineering from GIET University, Shakti Prasad Pattnaik worked at Persistent Systems and Deloitte before joining Amazon as a Software Engineer. He emphasizes strong CS fundamentals, code reviews, and helping junior students prepare for interviews.',
    image_url: 'images/news/shakti-prasad-pattnaik-amazon.webp',
    metadata: {
      metrics: [
        { strong: 'Persistent & Deloitte', span: 'Prior Experience' },
        { strong: 'Amazon', span: 'Software Engineer' },
        { strong: 'B.Tech CSE', span: 'GIET Alumnus' }
      ]
    }
  }),

  // Placement Directory & Highlight
  cItem('place-1', 'placement', 1, {
    title: 'Mr. Pramod Kumar Bag',
    category: 'Core & Safety',
    subtitle: 'B.Tech • Manager - Process Safety',
    batch_label: 'Batch: 2015–2019',
    company_or_org: 'ArcelorMittal Nippon Steel India',
    badge_text: 'Process Safety',
    image_url: 'images/news/pramod-kumar-bag-placement.webp',
    metadata: { spotlight: true, pill: 'Manager' }
  }),
  cItem('place-2', 'placement', 2, {
    title: 'Shakti Prasad Pattnaik',
    category: 'CSE',
    subtitle: 'Computer Science & Engineering',
    batch_label: 'Software Engineer',
    company_or_org: 'Amazon',
    badge_text: 'Cloud & Backend',
    image_url: 'images/news/shakti-prasad-pattnaik-amazon.webp'
  }),
  cItem('place-3', 'placement', 3, {
    title: 'Nagendra Kumar Subudhi',
    category: 'Engineering',
    subtitle: 'Lead Specialist',
    batch_label: 'Batch: 2021–2022',
    company_or_org: 'ZTE Telecom India Pvt. Ltd.',
    badge_text: 'Telecom Lead',
    image_url: 'donateImages/nagendra-subudhi.webp'
  }),
  cItem('place-4', 'placement', 4, {
    title: 'Rajesh Pattnaik',
    category: 'CSE',
    subtitle: 'Computer Science & Engineering',
    batch_label: 'Batch: 2015–2016',
    company_or_org: 'Tata Consultancy Services',
    badge_text: 'Senior Systems Eng.',
    image_url: 'donateImages/donor-6.webp'
  }),
  cItem('place-5', 'placement', 5, {
    title: 'Soumya Ranjan Tripathy',
    category: 'IT',
    subtitle: 'Information Technology',
    batch_label: 'Batch: 2013–2014',
    company_or_org: 'Infosys Ltd.',
    badge_text: 'Cloud Architect'
  }),
  cItem('place-6', 'placement', 6, {
    title: 'Amit Kumar Panda',
    category: 'ECE',
    subtitle: 'Electronics & Communication',
    batch_label: 'Batch: 2016–2017',
    company_or_org: 'Wipro Technologies',
    badge_text: 'Embedded Lead'
  }),
  cItem('place-7', 'placement', 7, {
    title: 'Deepak Rath',
    category: 'EEE',
    subtitle: 'Electrical & Electronics',
    batch_label: 'Batch: 2009–2010',
    company_or_org: 'Accenture India',
    badge_text: 'Principal Consultant'
  }),
  cItem('place-8', 'placement', 8, {
    title: 'Subham Mohanty',
    category: 'Mechanical',
    subtitle: 'Mechanical Engineering',
    batch_label: 'Batch: 2011–2012',
    company_or_org: 'Cognizant Technology Solutions',
    badge_text: 'Project Manager'
  }),

  // Key Highlights (6 tiles)
  cItem('kh-1', 'key_highlight', 1, { badge_text: '🏆', title: 'National Award', description: 'Education Excellence Recognition' }),
  cItem('kh-2', 'key_highlight', 2, { badge_text: '🌱', title: '500+ Saplings', description: 'Planted During Van Mahotsav' }),
  cItem('kh-3', 'key_highlight', 3, { badge_text: '🩸', title: '300+ Units', description: 'Collected at NSS Blood Camp' }),
  cItem('kh-4', 'key_highlight', 4, { badge_text: '🚀', title: 'TEJAS Summit', description: 'Startup Odisha & DPIIT Event' }),
  cItem('kh-5', 'key_highlight', 5, { badge_text: '🎓', title: 'Oct 16, 2026', description: '3rd Annual Convocation Date' }),
  cItem('kh-6', 'key_highlight', 6, { badge_text: '🤝', title: '11 Donors', description: 'Verified Campus Contributors' }),

  // Recent Campus Timeline
  cItem('tl-1', 'timeline', 1, { date_label: 'OCT 16', badge_text: '🎓', title: '3rd Annual Convocation Ceremony', description: 'Scheduled at GIET University, Gunupur for graduating batches.' }),
  cItem('tl-2', 'timeline', 2, { date_label: 'SEP 24', badge_text: '🩸', title: 'NSS Day Blood Donation Camp', description: 'Over 300 units collected at the campus MBA Auditorium.' }),
  cItem('tl-3', 'timeline', 3, { date_label: 'SEP 2026', badge_text: '💻', title: 'LEARNATHON 5.0 Concludes', description: 'Student teams presented software and IoT prototypes after a four-day campus sprint.' }),
  cItem('tl-4', 'timeline', 4, { date_label: 'AUG 2026', badge_text: '🚀', title: 'TEJAS Startup Odisha Summit Held at AIC-GIETU', description: 'Founders, STPI, IIT Bhubaneswar, and PhonePe representatives joined campus sessions.' }),
  cItem('tl-5', 'timeline', 5, { date_label: '2026', badge_text: '🏆', title: 'National Education Excellence Award', description: 'Presented to GIET University by Union Minister of State Shri Ramdas Athawale.' }),

  // Events (Past + Upcoming)
  cItem('past-event-1', 'event_past', 1, {
    title: 'Convocation',
    date_label: 'MAR 15, 2026',
    time_label: '6:00 PM – 9:30 PM',
    location: 'University Mega Auditorium',
    organizer_or_role: 'University Leadership & Faculty',
    description: 'Annual degree conferral ceremony celebrating graduating students alongside faculty and returning alumni.',
    image_url: 'eventImages/convocation.webp',
    media_url: 'https://www.youtube.com/live/kbz_m7rsxtg?si=nW83l1oNnK6KRcpw',
    embed_id: 'kbz_m7rsxtg',
    category: 'YouTube',
    metadata: { month: 'MAR', day: '15', year: '2026', dateDisplay: 'Sunday, March 15, 2026' }
  }),
  cItem('past-event-2', 'event_past', 2, {
    title: 'Avyakta Cultural Fest',
    date_label: 'FEB 20, 2026',
    time_label: '10:00 AM – 4:00 PM',
    location: 'Mechanical Auditorium',
    organizer_or_role: 'Chancellor & Alumni Panel',
    description: 'Campus fest featuring student cultural programs, technical sessions, and alumni interactions.',
    image_url: 'eventImages/avyakt.webp',
    media_url: 'https://youtube.com/shorts/DLVOemFDeX4?si=o2GzIdJ5ImCDWT2a',
    embed_id: 'DLVOemFDeX4',
    category: 'YouTube',
    metadata: { month: 'FEB', day: '20', year: '2026', dateDisplay: 'Friday, February 20, 2026' }
  }),
  cItem('past-event-3', 'event_past', 3, {
    title: 'Ramp Walk',
    date_label: 'JAN 18, 2026',
    time_label: '11:00 AM – 3:30 PM',
    location: 'University Ground',
    organizer_or_role: 'Class Coordinators & Student Clubs',
    description: 'Annual student cultural showcase and campus gathering on the university main ground.',
    image_url: 'eventImages/shurjan.webp',
    media_url: 'https://youtu.be/GHpgeeI9b2A?si=Kxt3-Tc586XRedLa',
    embed_id: 'GHpgeeI9b2A',
    category: 'YouTube',
    metadata: { month: 'JAN', day: '18', year: '2026', dateDisplay: 'Sunday, January 18, 2026' }
  }),
  cItem('past-event-4', 'event_past', 4, {
    title: 'Annual Fest 2022',
    date_label: 'DEC 10, 2025',
    time_label: '4:00 PM – 6:30 PM',
    location: 'Science & Technology Lecture Hall',
    organizer_or_role: 'Guest Speakers & Student Panels',
    description: 'Recorded highlights from the GIET Annual Fest with student talks and cultural showcases.',
    image_url: 'videos images/event1.webp',
    media_url: 'https://youtu.be/kxIuh21ZP6o?si=1ah2fa5D9MZqHylJ',
    embed_id: 'kxIuh21ZP6o',
    category: 'YouTube',
    metadata: { month: 'DEC', day: '10', year: '2025', dateDisplay: 'Wednesday, December 10, 2025' }
  }),
  cItem('past-event-5', 'event_past', 5, {
    title: 'Day 1 Shurjan 4.0',
    date_label: 'NOV 15, 2025',
    time_label: '7:00 PM – 10:30 PM',
    location: 'GIET University Campus',
    organizer_or_role: 'Student Council & Alumni Guests',
    description: 'Opening evening of Shurjan 4.0 with stage performances and alumni meetups on campus.',
    image_url: 'eventImages/shurjan1.webp',
    media_url: 'https://www.youtube.com/live/qBfPCK69Q3A?si=AF8K98herAXEtjRi',
    embed_id: 'qBfPCK69Q3A',
    category: 'YouTube',
    metadata: { month: 'NOV', day: '15', year: '2025', dateDisplay: 'Saturday, November 15, 2025' }
  }),
  cItem('past-event-6', 'event_past', 6, {
    title: 'Open Stage Show',
    date_label: 'OCT 28, 2025',
    time_label: '2:00 PM – 5:00 PM',
    location: 'In Front of CSE Building',
    organizer_or_role: 'Student Mentorship Circle',
    description: 'Informal open-air performances and student interactions in front of the CSE building.',
    image_url: 'videos images/campus1.webp',
    media_url: 'https://youtube.com/shorts/HPYQtSiylQk?si=adheOadD2iKB0vj6',
    embed_id: 'HPYQtSiylQk',
    category: 'YouTube',
    metadata: { month: 'OCT', day: '28', year: '2025', dateDisplay: 'Tuesday, October 28, 2025' }
  }),
  cItem('upcoming-event-1', 'event_upcoming', 1, {
    title: 'Shurjan 5.0',
    date_label: 'NOV 20, 2026',
    time_label: '9:00 AM – 9:00 PM Daily (Nov 20–22, 2026)',
    location: 'GIET University Main Campus & Stadium',
    organizer_or_role: 'Organizer: Student Council',
    description: 'Annual cultural and technical fest with hackathons, stage concerts, and batch reunions.',
    image_url: 'eventImages/shurjan1.webp',
    status_badge: 'Open to All Alumni & Students',
    metadata: { month: 'NOV', day: '20', year: '2026', dateDisplay: 'November 20–22, 2026' }
  }),
  cItem('upcoming-event-2', 'event_upcoming', 2, {
    title: 'Avyakta 6.0',
    date_label: 'JAN 15, 2027',
    time_label: '10:00 AM – 6:00 PM (Jan 15–17, 2027)',
    location: 'GIET Convention Center',
    organizer_or_role: 'Organizer: GIET Alumni Cell & Innovation Cell',
    description: 'Annual technical and leadership summit bringing alumni, founders, and students together for talks and workshops.',
    image_url: 'eventImages/avyakt.webp',
    status_badge: 'Program Schedule Announced',
    metadata: { month: 'JAN', day: '15', year: '2027', dateDisplay: 'January 15–17, 2027' }
  }),

  // Videos (Unified for videos.html & homepage highlights)
  cItem('v-001', 'video', 1, {
    title: 'GIET University Convocation Ceremony',
    category: 'Events',
    embed_id: 'kbz_m7rsxtg',
    image_url: 'eventImages/convocation.webp',
    description: 'Degree conferral ceremony and convocation address at GIET University, Gunupur.',
    date_label: '2026-03-15'
  }),
  cItem('v-002', 'video', 2, {
    title: 'Avyakta Cultural Fest Highlights',
    category: 'Events',
    embed_id: 'DLVOemFDeX4',
    image_url: 'eventImages/avyakt.webp',
    description: 'Student performances and campus highlights from the Avyakta cultural fest.',
    date_label: '2026-02-20'
  }),
  cItem('v-003', 'video', 3, {
    title: 'LEARNATHON 5.0 & Ramp Walk Showcase',
    category: 'Campus Life',
    embed_id: 'GHpgeeI9b2A',
    image_url: 'eventImages/LEARNATHON 5.0.webp',
    description: 'Highlights from GIET University student events, prototype demos, and campus showcases.',
    date_label: '2026-01-18'
  }),
  cItem('v-004', 'video', 4, {
    title: 'Annual Fest Campus Highlights',
    category: 'Reunions',
    embed_id: 'kxIuh21ZP6o',
    image_url: 'videos images/event1.webp',
    description: 'Recorded highlights from annual campus celebrations with students and returning alumni.',
    date_label: '2025-12-10'
  }),
  cItem('v-005', 'video', 5, {
    title: 'Shurjan 4.0 — Day 1 Live Stream',
    category: 'Reunions',
    embed_id: 'qBfPCK69Q3A',
    image_url: 'eventImages/shurjan1.webp',
    description: 'Day 1 stage events and alumni gathering highlights from Shurjan 4.0 at GIET Gunupur.',
    date_label: '2025-11-15'
  }),
  cItem('v-006', 'video', 6, {
    title: 'Open Stage Campus Show',
    category: 'Campus Life',
    embed_id: 'HPYQtSiylQk',
    image_url: 'videos images/campus1.webp',
    description: 'Short highlight clip from the student open stage event outside the CSE building.',
    date_label: '2025-10-28'
  }),

  // Verified Donors (donate.html)
  cItem('donor-1', 'donor', 1, {
    title: 'Nagendra Kumar Subudhi',
    amount_inr: 100000,
    batch_label: '2021-22',
    category: 'Engineering',
    organizer_or_role: 'Lead Specialist',
    company_or_org: 'ZTE Telecom India Pvt. Ltd.',
    location: 'Hyderabad, India',
    image_url: 'donateImages/nagendra-subudhi.webp',
    badge_text: 'Alumni Contribution',
    subtitle: 'Alumni Endowment Fund',
    verified: 1
  }),
  cItem('donor-2', 'donor', 2, {
    title: 'GIET Alumni Association',
    amount_inr: 1150000,
    batch_label: '2018-19',
    category: 'Alumni Relations',
    organizer_or_role: 'Alumni Benefactor',
    company_or_org: 'GIET University, Gunupur',
    location: 'Gunupur, Odisha, India',
    image_url: 'donateImages/alumni-rep-1.webp',
    badge_text: 'Alumni Contribution',
    subtitle: 'Alumni Student Contributions',
    verified: 1
  }),
  cItem('donor-3', 'donor', 3, {
    title: 'GIET Alumni Association',
    amount_inr: 962200,
    batch_label: '2019-20',
    category: 'Campus Infrastructure',
    organizer_or_role: 'Alumni Benefactor',
    company_or_org: 'GIET University, Gunupur',
    location: 'Gunupur, Odisha, India',
    image_url: 'donateImages/alumni-rep-2.webp',
    badge_text: 'Equipment',
    subtitle: 'CCTV Cameras & Surveillance',
    verified: 1
  }),
  cItem('donor-4', 'donor', 4, {
    title: 'GIET Alumni Association',
    amount_inr: 138200,
    batch_label: '2020-21',
    category: 'Campus Amenities',
    organizer_or_role: 'Alumni Benefactor',
    company_or_org: 'GIET University, Gunupur',
    location: 'Gunupur, Odisha, India',
    image_url: 'donateImages/alumni-rep-3.webp',
    badge_text: 'Equipment',
    subtitle: 'Water Purifier & Cooler',
    verified: 1
  }),
  cItem('donor-5', 'donor', 5, {
    title: 'GIET Alumni Association',
    amount_inr: 288266,
    batch_label: '2022-23',
    category: 'Smart Classroom Tech',
    organizer_or_role: 'Alumni Benefactor',
    company_or_org: 'GIET University, Gunupur',
    location: 'Gunupur, Odisha, India',
    image_url: 'donateImages/alumni-rep-4.webp',
    badge_text: 'Equipment',
    subtitle: 'Digital Classroom Projector',
    verified: 1
  }),
  cItem('donor-6', 'donor', 6, {
    title: 'Rajesh Pattnaik',
    amount_inr: 25000,
    batch_label: '2015-16',
    category: 'Computer Science & Engineering',
    organizer_or_role: 'Senior Systems Engineer',
    company_or_org: 'Tata Consultancy Services',
    location: 'Bhubaneswar, India',
    image_url: 'donateImages/donor-6.webp',
    badge_text: 'Alumni Contribution',
    subtitle: 'Student Scholarship Fund',
    verified: 1
  }),
  cItem('donor-7', 'donor', 7, {
    title: 'Soumya Ranjan Tripathy',
    amount_inr: 50000,
    batch_label: '2013-14',
    category: 'Information Technology',
    organizer_or_role: 'Cloud Solutions Architect',
    company_or_org: 'Infosys Ltd.',
    location: 'Bengaluru, India',
    badge_text: 'Alumni Contribution',
    subtitle: 'Laboratory Innovation Grant',
    verified: 1
  }),
  cItem('donor-8', 'donor', 8, {
    title: 'Amit Kumar Panda',
    amount_inr: 15000,
    batch_label: '2016-17',
    category: 'Electronics & Communication',
    organizer_or_role: 'Lead Embedded Engineer',
    company_or_org: 'Wipro Technologies',
    location: 'Hyderabad, India',
    badge_text: 'Alumni Contribution',
    subtitle: 'Campus Library Resource Fund',
    verified: 1
  }),
  cItem('donor-9', 'donor', 9, {
    title: 'Subham Mohanty',
    amount_inr: 35000,
    batch_label: '2011-12',
    category: 'Mechanical Engineering',
    organizer_or_role: 'Project Manager',
    company_or_org: 'Cognizant Technology Solutions',
    location: 'Chennai, India',
    badge_text: 'Alumni Contribution',
    subtitle: 'Merit & Innovation Scholarship',
    verified: 1
  }),
  cItem('donor-10', 'donor', 10, {
    title: 'Deepak Rath',
    amount_inr: 75000,
    batch_label: '2009-10',
    category: 'Electrical & Electronics',
    organizer_or_role: 'Principal Consultant',
    company_or_org: 'Accenture India',
    location: 'Pune, India',
    badge_text: 'Alumni Contribution',
    subtitle: 'Robotics & AI Research Grant',
    verified: 1
  }),
  cItem('donor-11', 'donor', 11, {
    title: 'Ananya Senapati',
    amount_inr: 18000,
    batch_label: '2017-18',
    category: 'Civil Engineering',
    organizer_or_role: 'Infrastructure Specialist',
    company_or_org: 'Tech Mahindra',
    location: 'Bhubaneswar, India',
    badge_text: 'Alumni Contribution',
    subtitle: 'Student Welfare & Medical Aid',
    verified: 1
  }),

  // Homepage Ticker Items
  cItem('tick-1', 'home_ticker', 1, { title: "Mr. Pramod Kumar Bag ('19) • ArcelorMittal Nippon Steel India" }),
  cItem('tick-2', 'home_ticker', 2, { title: "Shakti Prasad Pattnaik ('18) • Amazon" }),
  cItem('tick-3', 'home_ticker', 3, { title: "Nagendra Kumar Subudhi ('22) • ZTE Telecom India" }),
  cItem('tick-4', 'home_ticker', 4, { title: "Rajesh Pattnaik ('16) • Tata Consultancy Services" }),
  cItem('tick-5', 'home_ticker', 5, { title: "Soumya Ranjan Tripathy ('14) • Infosys Ltd." }),
  cItem('tick-6', 'home_ticker', 6, { title: "Amit Kumar Panda ('17) • Wipro Technologies" }),
  cItem('tick-7', 'home_ticker', 7, { title: "Subham Mohanty ('12) • Cognizant" }),
  cItem('tick-8', 'home_ticker', 8, { title: "Deepak Rath ('10) • Accenture India" }),
  cItem('tick-9', 'home_ticker', 9, { title: "Ananya Senapati ('18) • Tech Mahindra" }),

  // Homepage Voices Testimonials
  cItem('voice-1', 'home_voice', 1, {
    title: 'Shakti Prasad Pattnaik',
    subtitle: "Class of '18 • Software Engineer, Amazon",
    location: 'Bengaluru, India',
    body: '“A journey of growth, perseverance and continuous learning. From Persistent Systems to Deloitte, and now to Amazon.”',
    image_url: 'images/news/shakti-prasad-pattnaik-amazon.webp'
  }),
  cItem('voice-2', 'home_voice', 2, {
    title: 'Mr. Pramod Kumar Bag',
    subtitle: "Class of '19 • Manager (Process Safety), ArcelorMittal Nippon Steel India",
    location: 'Angul, Odisha',
    body: '“Manages industrial process safety operations at ArcelorMittal Nippon Steel India after graduating in the 2015–2019 GIET batch.”',
    image_url: 'images/news/pramod-kumar-bag-placement.webp'
  }),
  cItem('voice-3', 'home_voice', 3, {
    title: 'Nagendra Kumar Subudhi',
    subtitle: "Class of '22 • Lead Specialist, ZTE Telecom India Pvt. Ltd.",
    location: 'Hyderabad, India',
    body: '“Leads telecom network deployments at ZTE Telecom India and supports the GIET Alumni Endowment Fund.”',
    image_url: 'donateImages/nagendra-subudhi.webp'
  }),

  // Homepage Regional Hubs
  cItem('hub-1', 'home_hub', 1, { title: 'Gunupur · Angul', subtitle: 'Home Campus', external_url: 'directory.html', badge_text: '#D4AF37', description: '#FCD34D' }),
  cItem('hub-2', 'home_hub', 2, { title: 'Bhubaneswar', subtitle: 'Odisha Hub', external_url: 'directory.html?q=Bhubaneswar', badge_text: '#F59E0B', description: '#FDE68A' }),
  cItem('hub-3', 'home_hub', 3, { title: 'Hyderabad', subtitle: 'Telangana Hub', external_url: 'directory.html?q=Hyderabad', badge_text: '#10B981', description: '#6EE7B7' }),
  cItem('hub-4', 'home_hub', 4, { title: 'Bengaluru', subtitle: 'Karnataka Hub', external_url: 'directory.html?q=Bengaluru', badge_text: '#3B82F6', description: '#93C5FD' }),
  cItem('hub-5', 'home_hub', 5, { title: 'Pune · Chennai', subtitle: 'West & South', external_url: 'directory.html?q=Pune', badge_text: '#8B5CF6', description: '#C4B5FD' }),

  // Homepage Giving Statement
  cItem('giving-banner', 'home_giving', 1, {
    title: 'Help GIET students go further.',
    description: 'Alumni contributions fund scholarships, classroom equipment, and campus student facilities.',
    badge_text: 'Support GIET Students →',
    external_url: 'donate.html'
  })
];

export async function runInitDb() {
  const db = getDb();
  await ensureSchema(db);

  const subBatch = SEED_SUBMISSIONS.map(s => ({
    sql: `INSERT OR IGNORE INTO submissions (
      id, title, category, excerpt, body, image_url, author_name, author_uid, author_role, status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [
      s.id, s.title, s.category, s.excerpt, s.body,
      s.image_url, s.author_name, s.author_uid, s.author_role, s.status, s.created_at
    ]
  }));

  const contentBatch = SEED_CONTENT_ITEMS.map(c => ({
    sql: `INSERT OR IGNORE INTO content_items (
      id, section, sort_order, title, subtitle, category, badge_text,
      date_label, time_label, location, organizer_or_role, company_or_org,
      batch_label, amount_inr, description, body, image_url, media_url,
      embed_id, external_url, status_badge, verified, metadata_json,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [
      c.id, c.section, c.sort_order, c.title, c.subtitle, c.category, c.badge_text,
      c.date_label, c.time_label, c.location, c.organizer_or_role, c.company_or_org,
      c.batch_label, c.amount_inr, c.description, c.body, c.image_url, c.media_url,
      c.embed_id, c.external_url, c.status_badge, c.verified, c.metadata_json,
      c.created_at, c.updated_at
    ]
  }));

  await db.batch([...subBatch, ...contentBatch], 'write');

  const counts = await db.batch([
    { sql: 'SELECT COUNT(*) AS cnt FROM alumni', args: [] },
    { sql: 'SELECT COUNT(*) AS cnt FROM submissions', args: [] },
    { sql: 'SELECT COUNT(*) AS cnt FROM content_items', args: [] }
  ], 'read');

  return {
    alumni: Number(counts[0].rows[0].cnt),
    submissions: Number(counts[1].rows[0].cnt),
    contentItems: Number(counts[2].rows[0].cnt)
  };
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}` || process.argv[1]?.endsWith('init-db.mjs')) {
  runInitDb()
    .then(res => {
      console.log('Turso DB initialized successfully:', res);
      process.exit(0);
    })
    .catch(err => {
      console.error('Failed to initialize Turso DB:', err);
      process.exit(1);
    });
}
