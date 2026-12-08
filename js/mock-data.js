/**
 * ==========================================================================
 * GIET UNIVERSITY ALUMNI NETWORK — VERIFIED SEED DATASET
 * Official fallback records aligned with university news, events, and donors
 * ==========================================================================
 */

export const INITIAL_STATS = {
  totalAlumni: 9,
  countriesRepresented: 6,
  activeChapters: 11,
  yearsOfExcellence: 29
};

export const INITIAL_ALUMNI = [
  {
    uid: "alumni-001",
    email: "pramod.bag@alumni.giet.edu",
    name: "Mr. Pramod Kumar Bag",
    gradYear: 2019,
    degree: "B.Tech",
    jobTitle: "Manager - Process Safety Coordinator",
    company: "ArcelorMittal Nippon Steel India Pvt. Ltd.",
    city: "Angul, Odisha",
    country: "India",
    industry: "Core & Manufacturing",
    linkedinURL: "https://linkedin.com",
    photoURL: "images/news/pramod-kumar-bag-placement.webp",
    bio: "Manages industrial process safety operations at ArcelorMittal Nippon Steel India after graduating in the 2015-2019 GIET batch.",
    verified: true,
    featured: true,
    isAdmin: false
  },
  {
    uid: "alumni-002",
    email: "shakti.pattnaik@alumni.giet.edu",
    name: "Shakti Prasad Pattnaik",
    gradYear: 2018,
    degree: "B.Tech Computer Science & Engineering",
    jobTitle: "Software Engineer",
    company: "Amazon",
    city: "Bengaluru, India",
    country: "India",
    industry: "Software & IT",
    linkedinURL: "https://linkedin.com",
    photoURL: "images/news/shakti-prasad-pattnaik-amazon.webp",
    bio: "Software Engineer at Amazon with prior backend and cloud experience at Persistent Systems and Deloitte.",
    verified: true,
    featured: true,
    isAdmin: false
  },
  {
    uid: "alumni-003",
    email: "nagendra.subudhi@alumni.giet.edu",
    name: "Nagendra Kumar Subudhi",
    gradYear: 2022,
    degree: "B.Tech",
    jobTitle: "Lead Specialist",
    company: "ZTE Telecom India Pvt. Ltd.",
    city: "Hyderabad, India",
    country: "India",
    industry: "Telecom & Infrastructure",
    linkedinURL: "https://linkedin.com",
    photoURL: "donateImages/nagendra-subudhi.webp",
    bio: "Leads telecom network deployments at ZTE Telecom India and supports the GIET Alumni Endowment Fund.",
    verified: true,
    featured: true,
    isAdmin: false
  },
  {
    uid: "alumni-004",
    email: "rajesh.pattnaik@alumni.giet.edu",
    name: "Rajesh Pattnaik",
    gradYear: 2016,
    degree: "B.Tech Computer Science & Engineering",
    jobTitle: "Senior Systems Engineer",
    company: "Tata Consultancy Services",
    city: "Bhubaneswar, India",
    country: "India",
    industry: "Software & IT",
    linkedinURL: "https://linkedin.com",
    photoURL: "donateImages/donor-6.webp",
    bio: "Builds enterprise software systems at Tata Consultancy Services and contributes to student scholarship funds at GIET.",
    verified: true,
    featured: true,
    isAdmin: false
  },
  {
    uid: "alumni-005",
    email: "soumya.tripathy@alumni.giet.edu",
    name: "Soumya Ranjan Tripathy",
    gradYear: 2014,
    degree: "B.Tech Information Technology",
    jobTitle: "Cloud Solutions Architect",
    company: "Infosys Ltd.",
    city: "Bengaluru, India",
    country: "India",
    industry: "Software & IT",
    linkedinURL: "https://linkedin.com",
    photoURL: "",
    bio: "Designs cloud platforms at Infosys Ltd. and supports GIET laboratory grant initiatives.",
    verified: true,
    featured: true,
    isAdmin: false
  },
  {
    uid: "alumni-006",
    email: "amit.panda@alumni.giet.edu",
    name: "Amit Kumar Panda",
    gradYear: 2017,
    degree: "B.Tech Electronics & Communication",
    jobTitle: "Lead Embedded Engineer",
    company: "Wipro Technologies",
    city: "Hyderabad, India",
    country: "India",
    industry: "Core & Manufacturing",
    linkedinURL: "https://linkedin.com",
    photoURL: "",
    bio: "Works on embedded hardware and firmware systems at Wipro Technologies in Hyderabad.",
    verified: true,
    featured: false,
    isAdmin: false
  },
  {
    uid: "alumni-007",
    email: "subham.mohanty@alumni.giet.edu",
    name: "Subham Mohanty",
    gradYear: 2012,
    degree: "B.Tech Mechanical Engineering",
    jobTitle: "Project Manager",
    company: "Cognizant Technology Solutions",
    city: "Chennai, India",
    country: "India",
    industry: "Consulting & Management",
    linkedinURL: "https://linkedin.com",
    photoURL: "",
    bio: "Leads engineering and delivery projects at Cognizant Technology Solutions in Chennai.",
    verified: true,
    featured: false,
    isAdmin: false
  },
  {
    uid: "alumni-008",
    email: "deepak.rath@alumni.giet.edu",
    name: "Deepak Rath",
    gradYear: 2010,
    degree: "B.Tech Electrical & Electronics",
    jobTitle: "Principal Consultant",
    company: "Accenture India",
    city: "Pune, India",
    country: "India",
    industry: "Consulting & Management",
    linkedinURL: "https://linkedin.com",
    photoURL: "",
    bio: "Advises enterprise clients at Accenture India in Pune and supports student robotics work.",
    verified: true,
    featured: false,
    isAdmin: false
  },
  {
    uid: "alumni-009",
    email: "ananya.senapati@alumni.giet.edu",
    name: "Ananya Senapati",
    gradYear: 2018,
    degree: "B.Tech Civil Engineering",
    jobTitle: "Infrastructure Specialist",
    company: "Tech Mahindra",
    city: "Bhubaneswar, India",
    country: "India",
    industry: "Telecom & Infrastructure",
    linkedinURL: "https://linkedin.com",
    photoURL: "",
    bio: "Works on infrastructure engineering programs at Tech Mahindra in Bhubaneswar.",
    verified: true,
    featured: false,
    isAdmin: false
  }
];

export const INITIAL_SUBMISSIONS = [
  {
    id: "story-giet-001",
    title: "GIET University Receives National Education Excellence Award",
    authorName: "GIET Editorial Board",
    authorUid: "staff-alumni-cell",
    category: "Achievement",
    excerpt: "Union Minister Shri Ramdas Athawale honored GIET University for academic and engineering standards.",
    body: "GIET University received the National Education Excellence Award presented by Union Minister of State Shri Ramdas Athawale. The award recognizes the university's engineering teaching, campus labs, and graduate outcomes.",
    imageURL: "images/news/education-excellence-award.webp",
    status: "approved",
    createdAt: "2026-08-22T10:00:00Z"
  },
  {
    id: "story-giet-002",
    title: "Shakti Prasad Pattnaik Joins Amazon as Software Engineer",
    authorName: "Shakti Prasad Pattnaik ('18)",
    authorUid: "alumni-002",
    category: "Career",
    excerpt: "B.Tech CSE graduate shares lessons from Persistent Systems, Deloitte, and GIET campus mentorship.",
    body: "After completing B.Tech CSE at GIET University, Shakti Prasad Pattnaik worked on backend systems at Persistent Systems and cloud delivery at Deloitte before joining Amazon. He credits strong fundamentals and peer code reviews on campus.",
    imageURL: "images/news/shakti-prasad-pattnaik-amazon.webp",
    status: "approved",
    createdAt: "2026-08-18T14:30:00Z"
  },
  {
    id: "story-giet-003",
    title: "GIET Hosts TEJAS Entrepreneurship Summit with Startup Odisha",
    authorName: "AIC-GIETU Foundation",
    authorUid: "staff-alumni-cell",
    category: "Startups",
    excerpt: "Founders, mentors, STPI, IIT Bhubaneswar, and PhonePe leaders met students on campus in Gunupur.",
    body: "Organized under DPIIT and Startup Odisha, the TEJAS summit at GIET University connected student teams with regional founders, incubation mentors, and industry partners through AIC-GIETU Foundation.",
    imageURL: "images/news/giet-tejas-startup-odisha.webp",
    status: "approved",
    createdAt: "2026-08-12T09:15:00Z"
  },
  {
    id: "story-giet-004",
    title: "3rd Annual Convocation Scheduled for October 16, 2026",
    authorName: "Office of Academic Affairs",
    authorUid: "staff-alumni-cell",
    category: "Campus",
    excerpt: "Graduating batches will gather at the Gunupur campus for the 3rd Annual Convocation ceremony.",
    body: "GIET University will host its 3rd Annual Convocation on October 16, 2026 at the Gunupur campus to confer undergraduate and postgraduate degrees alongside visiting alumni guests.",
    imageURL: "images/news/annual-convocation-2026.webp",
    status: "pending",
    createdAt: "2026-09-01T12:00:00Z"
  }
];

export const INITIAL_VIDEOS = [
  {
    id: "video-001",
    title: "GIET University Convocation Ceremony",
    category: "Reunion Highlights",
    youtubeId: "kbz_m7rsxtg",
    thumb: "eventImages/convocation.webp",
    duration: "5:40",
    description: "Convocation highlights with graduating students, faculty, and alumni at the Gunupur campus.",
    date: "Mar 2026"
  },
  {
    id: "video-002",
    title: "Avyakta Cultural Fest Highlights",
    category: "Campus Tours",
    youtubeId: "DLVOemFDeX4",
    thumb: "eventImages/avyakt.webp",
    duration: "4:15",
    description: "Stage performances and campus celebrations from GIET University's Avyakta fest.",
    date: "Feb 2026"
  },
  {
    id: "video-003",
    title: "LEARNATHON 5.0 Campus Hackathon",
    category: "Innovation Lab",
    youtubeId: "GHpgeeI9b2A",
    thumb: "eventImages/LEARNATHON 5.0.webp",
    duration: "6:10",
    description: "Student teams building and presenting software and IoT prototypes during Learnathon 5.0.",
    date: "Jan 2026"
  },
  {
    id: "video-004",
    title: "Shurjan 4.0 Alumni & Campus Gathering",
    category: "Reunion Highlights",
    youtubeId: "qBfPCK69Q3A",
    thumb: "eventImages/shurjan1.webp",
    duration: "4:50",
    description: "Evening highlights from Shurjan 4.0 celebrating student clubs and visiting GIET alumni.",
    date: "Nov 2025"
  }
];
