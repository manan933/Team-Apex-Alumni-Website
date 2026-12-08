/* =========================================================
   GIET ALUMNI GAZETTE & NEWS LOGIC (PHASE 2 UPGRADE)
   World-Class Academic Journalism & Interactive Magazine Suite
========================================================= */

/* =========================================================
   INTEGRATION HOOKS (SAFE FOR BOTH file:// AND HTTP HOSTING)
========================================================= */

let getSubmissions = (typeof window !== "undefined" && window.getSubmissions) || null;
let createSubmission = (typeof window !== "undefined" && window.createSubmission) || null;
let getCurrentUser = (typeof window !== "undefined" && window.getCurrentUser) || null;
let onAuthStateChange = (typeof window !== "undefined" && window.onAuthStateChange) || null;
let showToast = (typeof window !== "undefined" && window.showToast) || null;

// Dynamically connect to services if hosted over HTTP/HTTPS
let storiesBooted = false;
if (typeof window !== "undefined" && window.location && window.location.protocol.startsWith("http")) {
  import("../storage-service.js").then(module => {
    if (module) {
      if (typeof module.getSubmissions === "function") getSubmissions = module.getSubmissions;
      if (typeof module.createSubmission === "function") createSubmission = module.createSubmission;
      if (storiesBooted && typeof loadStories === "function") loadStories();
    }
  }).catch(() => {});

  import("../auth.js").then(module => {
    if (module) {
      if (typeof module.getCurrentUser === "function") getCurrentUser = module.getCurrentUser;
      if (typeof module.onAuthStateChange === "function") {
        onAuthStateChange = module.onAuthStateChange;
        if (typeof setupAuthListener === "function") setupAuthListener();
      }
    }
  }).catch(() => {});

  import("../nav.js").then(module => {
    if (module && typeof module.showToast === "function") {
      showToast = module.showToast;
    }
  }).catch(() => {});
}


/* =========================================================
   FEATURED STORIES ARCHIVE (FOR HERO & FEATURED BANNER)
========================================================= */

const featuredEditorialArchive = [
  {
    id: "lead-editorial",
    title: "GIET University Receives National Education Excellence Award",
    category: "Achievement",
    excerpt: "Hon'ble Union Minister Shri Ramdas Athawale recognized GIET University for engineering education and campus facilities.",
    body: "GIET University received the National Education Excellence Award presented by Union Minister of State Shri Ramdas Athawale. The award recognizes the university's focus on engineering instruction, laboratory infrastructure, and graduate outcomes.",
    authorName: "GIET Editorial Board",
    authorUid: "usr-editorial",
    authorRole: "University Media Office",
    image: "images/news/education-excellence-award.webp"
  },
  {
    id: "story-101",
    title: "Smart Bin IoT Project Built at GIET Campus Hackathon",
    category: "Achievement",
    excerpt: "GIET engineering students developed a sensor-based Smart Bin prototype and route alert tool for campus waste collection.",
    body: "Developed during the GIET Campus Hackathon, this student IoT project pairs ultrasonic fill-level sensors with a basic route dashboard so campus maintenance teams can empty bins on schedule.",
    authorName: "Student Innovation Team",
    authorUid: "usr-101",
    authorRole: "Class of 2025 Engineering Cohort",
    image: "images/news/smart-bin-hackathon.webp"
  },
  {
    id: "story-103",
    title: "GIET University 3rd Annual Convocation Set for October 2026",
    category: "Campus",
    excerpt: "Graduating students, faculty, and alumni guests will gather in Gunupur for the 3rd Annual Convocation on October 16, 2026.",
    body: "GIET University will hold its 3rd Annual Convocation on October 16, 2026 at the Gunupur campus. Undergraduate and postgraduate degrees will be conferred in the presence of university leaders, faculty, and alumni speakers.",
    authorName: "Office of Academic Affairs",
    authorUid: "admin",
    authorRole: "Convocation Committee",
    image: "images/news/annual-convocation-2026.webp"
  },
  {
    id: "essay-isro-space",
    title: "ISRO Space Science & Satellite Exhibition on Campus",
    category: "Research",
    excerpt: "Students and faculty hosted an ISRO exhibition featuring PSLV, SSLV, and Chandrayaan-3 mission models at GIET Gunupur.",
    body: "GIET University hosted an educational ISRO exhibition displaying scale models of PSLV, SSLV, and Chandrayaan-3 modules. Faculty talks introduced engineering students to satellite telemetry, propulsion basics, and space systems.",
    authorName: "School of Engineering & Technology",
    authorUid: "usr-space-research",
    authorRole: "GIET Gunupur",
    image: "images/news/giet-isro-space-exhibition.webp"
  },
  {
    id: "essay-van-mahotsav",
    title: "Van Mahotsav 2026 Tree Plantation Drive at GIET Campus",
    category: "Campus",
    excerpt: "Students, NSS volunteers, and visiting officials planted 500+ saplings across the Gunupur campus.",
    body: "During Van Mahotsav 2026, GIET University NSS volunteers joined local officials and students to plant over 500 native fruit and shade trees across the Gunupur campus.",
    authorName: "GIET NSS Unit",
    authorUid: "usr-green-campus",
    authorRole: "Green Campus Initiative",
    image: "images/news/giet-van-mahotsav-plantation.webp"
  },
  {
    id: "essay-yoga-day",
    title: "International Yoga Day 2026 at GIET Basketball Arena",
    category: "Events",
    excerpt: "Students, faculty, and staff joined a morning yoga and meditation session on campus in Gunupur.",
    body: "Students, faculty members, and campus staff gathered at the GIET University Basketball Arena for International Yoga Day 2026, practicing guided asanas and breathing exercises focused on daily health.",
    authorName: "GIET Sports & Wellness Council",
    authorUid: "usr-wellness",
    authorRole: "Student Wellbeing",
    image: "images/news/giet-international-yoga-day.webp"
  },
  {
    id: "bt-tricolor-drone",
    title: "Student Drone Flight Demo at GIET Campus Event",
    category: "Research",
    excerpt: "GIET engineering students built and flew a custom tri-color quadcopter during a campus celebration.",
    body: "Students from GIET University's engineering clubs built and demonstrated a custom tri-color drone flight on campus, showcasing flight stability and hardware assembly.",
    authorName: "GIET Robotics & Drone Club",
    authorUid: "usr-research",
    authorRole: "Dept. of ECE & Mechanical",
    image: "images/news/giet-tricolor-drone-flight.webp"
  },
  {
    id: "bt-learnathon",
    title: "LEARNATHON 5.0 Four-Day Campus Coding & IoT Sprint",
    category: "Awards",
    excerpt: "Student teams built working AI and IoT prototypes over four days with mentorship from alumni and industry guests.",
    body: "LEARNATHON 5.0 brought undergraduate engineering teams together at GIET Gunupur to design software, cloud, and embedded prototypes with feedback from visiting technical mentors.",
    authorName: "Student Innovation Council",
    authorUid: "usr-learnathon",
    authorRole: "School of Engineering & Technology",
    image: "images/news/giet-learnathon-hackathon.webp"
  },
  {
    id: "bt-civil-site",
    title: "Civil Engineering Field Study on Campus Construction",
    category: "Research",
    excerpt: "Civil engineering faculty and students reviewed concrete testing and site engineering methods in Gunupur.",
    body: "Department of Civil Engineering faculty and students carried out material strength and sustainable concrete testing during field lab sessions on campus.",
    authorName: "Department of Civil Engineering",
    authorUid: "usr-civil",
    authorRole: "GIET University",
    image: "images/news/giet-civil-engineering-site.webp"
  },
  {
    id: "spotlight-shakti-pattnaik",
    title: "Shakti Prasad Pattnaik — B.Tech CSE Graduate to Amazon",
    category: "Career",
    excerpt: "GIET CSE alumnus Shakti Prasad Pattnaik shares his path from Persistent Systems and Deloitte to Amazon.",
    body: "After graduating in Computer Science & Engineering from GIET University, Shakti Prasad Pattnaik worked at Persistent Systems and Deloitte before joining Amazon as a Software Engineer. He emphasizes strong CS fundamentals, code reviews, and helping junior students prepare for interviews.",
    authorName: "Shakti Prasad Pattnaik",
    authorUid: "",
    authorRole: "Software Engineer, Amazon • B.Tech CSE",
    image: "images/news/shakti-prasad-pattnaik-amazon.webp"
  }
];

/* =========================================================
   VERIFIED CAMPUS & ALUMNI STORIES
========================================================= */

const defaultEditorialStories = [
  {
    id: "story-giet-tejas",
    title: 'GIET Hosts DPIIT & Startup Odisha "TEJAS" Summit',
    category: "Startups",
    excerpt: "AIC-GIETU Foundation partnered with STPI, IIT Bhubaneswar, and PhonePe leaders to mentor regional founders.",
    body: "GIET University hosted the TEJAS entrepreneurship summit under DPIIT and Startup Odisha at its Gunupur campus. Through the AIC-GIETU Foundation incubator, founders and students discussed product development and early-stage mentoring with guests from STPI, IIT Bhubaneswar, and PhonePe.",
    authorName: "AIC-GIETU Foundation",
    authorUid: "usr-tejas",
    authorRole: "Innovation & Incubation Cell",
    image: "images/news/giet-tejas-startup-odisha.webp"
  },
  {
    id: "story-giet-learnathon",
    title: "GIET Concludes National Hackathon LEARNATHON 5.0",
    category: "Achievement",
    excerpt: "Students spent four days building AI, cloud, and IoT prototypes under faculty and alumni review.",
    body: "LEARNATHON 5.0 concluded at GIET University Gunupur with student teams presenting software and hardware prototypes built alongside Incubatee Innovation Foundation and Quality Thought Future Skill Foundation.",
    authorName: "Student Innovation Council",
    authorUid: "usr-learnathon",
    authorRole: "GIET Learnathon Committee",
    image: "images/news/giet-learnathon-hackathon.webp"
  },
  {
    id: "story-giet-pharmacist",
    title: "School of Pharmacy Marks World Pharmacist Day 2026",
    category: "Research",
    excerpt: "Students and faculty held a seminar on antimicrobial resistance (AMR) and medicine safety.",
    body: "In association with the International Pharmaceutical Federation (FIP), GIET University's School of Pharmacy observed World Pharmacist Day 2026 with talks on rational medicine use and combating antimicrobial resistance.",
    authorName: "School of Pharmacy",
    authorUid: "usr-pharmacist",
    authorRole: "Department of Pharmaceutical Sciences",
    image: "images/news/giet-world-pharmacist-day.webp"
  },
  {
    id: "story-giet-nss",
    title: "GIET NSS Unit Organizes Campus Blood Donation Camp",
    category: "Campus",
    excerpt: "Students, staff, and volunteers collected 300+ units of blood at the MBA Auditorium on NSS Day.",
    body: "On September 24, the GIET University NSS unit organized a campus blood donation drive at the MBA Auditorium under 'Share Life, Donate Blood', with 300+ units collected for local healthcare needs.",
    authorName: "GIET NSS Unit",
    authorUid: "usr-nss",
    authorRole: "Office of Student Affairs",
    image: "images/news/giet-nss-blood-donation-camp.webp"
  },
  {
    id: "story-giet-sports",
    title: "GIET Celebrates National Sports Day Across Campus Grounds",
    category: "Events",
    excerpt: "Student teams competed in cricket, basketball, badminton, and track events to honor Major Dhyan Chand.",
    body: "GIET University celebrated National Sports Day across its campus fields with inter-department tournaments in basketball, cricket, badminton, and athletics in memory of Major Dhyan Chand.",
    authorName: "GIET Sports Council",
    authorUid: "usr-sports",
    authorRole: "Department of Physical Education",
    image: "images/news/giet-national-sports-day.webp"
  }
];

/* =========================================================
   VERIFIED ALUMNI CAREER & PLACEMENT HIGHLIGHTS
========================================================= */

function makePlacementAvatar(name, bgHex = "#0B192C") {
  const parts = String(name || "GIET").trim().split(/\s+/);
  const initials = ((parts[0]?.[0] || "G") + (parts[parts.length - 1]?.[0] || "")).toUpperCase();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="220" viewBox="0 0 320 220"><rect width="320" height="220" fill="${bgHex}"/><circle cx="160" cy="110" r="52" fill="#D4AF37" fill-opacity="0.16" stroke="#D4AF37" stroke-width="2"/><text x="160" y="122" text-anchor="middle" fill="#D4AF37" font-family="Georgia, serif" font-size="38" font-weight="bold">${initials}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

const placementData = [
  {
    name: "Mr. Pramod Kumar Bag",
    department: "Core & Safety",
    branch: "B.Tech • Manager - Process Safety",
    year: "Batch: 2015–2019",
    company: "ArcelorMittal Nippon Steel India",
    package: "Process Safety",
    image: "images/news/pramod-kumar-bag-placement.webp"
  },
  {
    name: "Shakti Prasad Pattnaik",
    department: "CSE",
    branch: "Computer Science & Engineering",
    year: "Software Engineer",
    company: "Amazon",
    package: "Cloud & Backend",
    image: "images/news/shakti-prasad-pattnaik-amazon.webp"
  },
  {
    name: "Nagendra Kumar Subudhi",
    department: "Engineering",
    branch: "Lead Specialist",
    year: "Batch: 2021–2022",
    company: "ZTE Telecom India Pvt. Ltd.",
    package: "Telecom Lead",
    image: "donateImages/nagendra-subudhi.webp"
  },
  {
    name: "Rajesh Pattnaik",
    department: "CSE",
    branch: "Computer Science & Engineering",
    year: "Batch: 2015–2016",
    company: "Tata Consultancy Services",
    package: "Senior Systems Eng.",
    image: "donateImages/donor-6.webp"
  },
  {
    name: "Soumya Ranjan Tripathy",
    department: "IT",
    branch: "Information Technology",
    year: "Batch: 2013–2014",
    company: "Infosys Ltd.",
    package: "Cloud Architect",
    image: makePlacementAvatar("Soumya Ranjan Tripathy", "#13294B")
  },
  {
    name: "Amit Kumar Panda",
    department: "ECE",
    branch: "Electronics & Communication",
    year: "Batch: 2016–2017",
    company: "Wipro Technologies",
    package: "Embedded Lead",
    image: makePlacementAvatar("Amit Kumar Panda", "#0B192C")
  },
  {
    name: "Deepak Rath",
    department: "EEE",
    branch: "Electrical & Electronics",
    year: "Batch: 2009–2010",
    company: "Accenture India",
    package: "Principal Consultant",
    image: makePlacementAvatar("Deepak Rath", "#0F223D")
  },
  {
    name: "Subham Mohanty",
    department: "Mechanical",
    branch: "Mechanical Engineering",
    year: "Batch: 2011–2012",
    company: "Cognizant Technology Solutions",
    package: "Project Manager",
    image: makePlacementAvatar("Subham Mohanty", "#152C4E")
  }
];

/* =========================================================
   HELPERS & TOAST NOTIFICATION
========================================================= */

function notify(message) {
  if (typeof showToast === "function") {
    try {
      showToast(message);
      return;
    } catch {
      // Fallback below
    }
  }

  // Standalone toast fallback
  const existing = document.querySelector(".news-toast");
  if (existing) existing.remove();

  const toast = document.createElement("div");
  toast.className = "news-toast";
  toast.innerHTML = `<span>✨</span> <span>${escapeHtml(message)}</span>`;
  document.body.appendChild(toast);

  setTimeout(() => {
    toast.style.transition = "opacity 0.4s ease, transform 0.4s ease";
    toast.style.opacity = "0";
    toast.style.transform = "translateY(10px)";
    setTimeout(() => toast.remove(), 400);
  }, 3400);
}

function escapeHtml(value = "") {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function readingTime(text = "") {
  const words = String(text)
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .length;
  return Math.max(1, Math.ceil(words / 220));
}

function scrollToId(id) {
  const element = document.getElementById(id);
  if (!element) return;
  element.scrollIntoView({
    behavior: "smooth",
    block: "start"
  });
}

/* =========================================================
   SCROLL REVEAL ANIMATIONS (INTERSECTION OBSERVER)
========================================================= */

let scrollObserver = null;

function isElementInViewport(el) {
  const rect = el.getBoundingClientRect();
  return (
    rect.top < (window.innerHeight || document.documentElement.clientHeight) &&
    rect.bottom > 0
  );
}

function initScrollAnimations() {
  const targets = document.querySelectorAll(
    ".featured-main, .featured-small, .placement-spotlight-copy, .placement-highlight-card, " +
    ".news-card, .trending-panel, .image-story-card, .spotlight-image, .spotlight-content, " +
    ".milestone-card, .weekly-item, .gazette-cover, .video-news-card, " +
    ".timeline-item, .placement-card"
  );

  if ("IntersectionObserver" in window) {
    if (!scrollObserver) {
      scrollObserver = new IntersectionObserver(
        (entries, observer) => {
          entries.forEach(entry => {
            if (entry.isIntersecting) {
              entry.target.classList.add("revealed");
              observer.unobserve(entry.target);
            }
          });
        },
        {
          threshold: 0.08,
          rootMargin: "0px 0px -20px 0px"
        }
      );
    }

    targets.forEach(el => {
      el.classList.add("js-scroll-reveal");
      el.classList.add("scroll-reveal");
      if (isElementInViewport(el)) {
        el.classList.add("revealed");
      } else {
        scrollObserver.observe(el);
      }
    });
  } else {
    targets.forEach(el => el.classList.add("revealed"));
  }
}

/* =========================================================
   STORY RENDERING & FILTERING
========================================================= */

let allStories = [...defaultEditorialStories];
let activeCategory = "all";
let searchTerm = "";
const STORIES_PER_PAGE = 4;
let currentStoriesPage = 1;

function findStoryById(id) {
  return (
    allStories.find(s => String(s.id) === String(id)) ||
    featuredEditorialArchive.find(s => String(s.id) === String(id)) ||
    null
  );
}

function normalizeCategory(category) {
  const value = String(category || "").toLowerCase();
  if (value.includes("achievement")) return "Achievement";
  if (value.includes("career")) return "Career";
  if (value.includes("campus")) return "Campus";
  if (value.includes("startup")) return "Startups";
  if (value.includes("award")) return "Awards";
  if (value.includes("research")) return "Research";
  if (value.includes("event")) return "Events";
  if (value.includes("story") || value.includes("essay")) return "Story";
  return category || "News";
}

function categoryMatches(story, category) {
  if (category === "all") return true;

  const normalized = normalizeCategory(story.category);

  const categoryMap = {
    Achievement: ["Achievement", "Awards", "Startups", "Research"],
    Career: ["Career", "Achievement"],
    Campus: ["Campus", "Announcements", "Events"],
    Events: ["Events", "Campus"],
    Startups: ["Startups", "Achievement"],
    Awards: ["Awards", "Achievement"],
    Research: ["Research", "Achievement"],
    Announcements: ["Announcements", "Campus"],
    Story: ["Story", "Achievement", "Career"]
  };

  if (!categoryMap[category]) {
    return normalized === category;
  }

  return categoryMap[category].includes(normalized);
}

function matchesSearch(story) {
  if (!searchTerm) return true;

  const content = [
    story.title,
    story.excerpt,
    story.body,
    story.category,
    story.authorName,
    story.authorRole
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  return content.includes(searchTerm.toLowerCase());
}

function renderStories() {
  const grid = document.getElementById("news-grid");
  if (!grid) return;

  const paginationNav = document.getElementById("news-pagination");

  const filtered = allStories.filter(
    story => categoryMatches(story, activeCategory) && matchesSearch(story)
  );

  if (!filtered.length) {
    grid.innerHTML = `
      <div class="news-empty">
        <h3>No Stories Found</h3>
        <p>No published dispatches match "${escapeHtml(searchTerm || activeCategory)}". Try choosing another category or clearing your search.</p>
      </div>
    `;
    if (paginationNav) {
      paginationNav.innerHTML = "";
      paginationNav.style.display = "none";
    }
    return;
  }

  // Calculate pagination boundaries (4 stories max per page)
  const totalPages = Math.ceil(filtered.length / STORIES_PER_PAGE) || 1;
  if (currentStoriesPage > totalPages) {
    currentStoriesPage = totalPages;
  }
  if (currentStoriesPage < 1) {
    currentStoriesPage = 1;
  }

  const startIndex = (currentStoriesPage - 1) * STORIES_PER_PAGE;
  const paginatedStories = filtered.slice(startIndex, startIndex + STORIES_PER_PAGE);

  grid.innerHTML = paginatedStories.map(story => {
    const id = story.id || story.createdAt || Math.random().toString();
    const image =
      story.image ||
      story.imageURL ||
      story.imageUrl ||
      "images/news/giet-tejas-startup-odisha.webp";

    return `
      <article
        class="news-card"
        data-story-id="${escapeHtml(id)}"
        tabindex="0"
        role="button"
        aria-label="Read story: ${escapeHtml(story.title || "Alumni story")}"
      >
        <div class="news-card-image">
          <img
            src="${escapeHtml(image)}"
            alt="${escapeHtml(story.title || "Alumni story")}"
            loading="lazy"
          >
        </div>

        <div class="news-card-content">
          <small>
            ${escapeHtml(story.category || "NEWS")}
            ·
            ${readingTime(story.body || story.excerpt || "")} MIN READ
          </small>

          <h3>
            ${escapeHtml(story.title || "Untitled Story")}
          </h3>

          <p>
            ${escapeHtml(
              story.excerpt ||
              story.body ||
              "Read this alumni community story."
            )}
          </p>
        </div>
      </article>
    `;
  }).join("");

  renderNewsPagination(filtered.length, totalPages);

  grid.querySelectorAll(".news-card-image img").forEach(img => {
    img.addEventListener("error", () => {
      const fb = "images/news/giet-tejas-startup-odisha.webp";
      if (!img.src.endsWith(fb)) img.src = fb;
    }, { once: true });
  });

  // Attach card click and keyboard handlers for full reader modal
  grid.querySelectorAll(".news-card").forEach(card => {
    card.addEventListener("click", () => {
      const story = findStoryById(card.dataset.storyId);
      if (story) {
        openReader(story, card);
      }
    });
    card.addEventListener("keydown", event => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        const story = findStoryById(card.dataset.storyId);
        if (story) openReader(story, card);
      }
    });
  });

  // Refresh scroll observer on newly injected cards
  if (scrollObserver) {
    grid.querySelectorAll(".news-card").forEach(el => {
      el.classList.add("js-scroll-reveal");
      el.classList.add("scroll-reveal");
      if (isElementInViewport(el)) {
        el.classList.add("revealed");
      } else {
        scrollObserver.observe(el);
      }
    });
  }
}

/* =========================================================
   PAGINATION CONTROLS RENDERER (MAX 4 STORIES PER PAGE)
========================================================= */

function renderNewsPagination(totalCount, totalPages) {
  const paginationNav = document.getElementById("news-pagination");
  if (!paginationNav) return;

  if (totalPages <= 1) {
    paginationNav.innerHTML = "";
    paginationNav.style.display = "none";
    return;
  }

  paginationNav.style.display = "flex";

  let pagesHtml = "";

  // Previous Button
  pagesHtml += `
    <button 
      class="pagination-btn pagination-prev" 
      ${currentStoriesPage === 1 ? "disabled" : ""} 
      data-page="${currentStoriesPage - 1}"
      aria-label="Previous page of stories"
    >
      ← Prev
    </button>
  `;

  // Numbered Page Buttons
  for (let i = 1; i <= totalPages; i++) {
    pagesHtml += `
      <button 
        class="pagination-btn pagination-num ${i === currentStoriesPage ? "active" : ""}" 
        data-page="${i}"
        aria-label="Go to page ${i}"
        ${i === currentStoriesPage ? 'aria-current="page"' : ""}
      >
        ${i}
      </button>
    `;
  }

  // Next Button
  pagesHtml += `
    <button 
      class="pagination-btn pagination-next" 
      ${currentStoriesPage === totalPages ? "disabled" : ""} 
      data-page="${currentStoriesPage + 1}"
      aria-label="Next page of stories"
    >
      Next →
    </button>
  `;

  // Info Summary
  pagesHtml += `
    <span class="pagination-info">
      Page ${currentStoriesPage} of ${totalPages} (${totalCount} stories)
    </span>
  `;

  paginationNav.innerHTML = pagesHtml;

  // Add click listeners to pagination buttons
  paginationNav.querySelectorAll(".pagination-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      const page = parseInt(btn.dataset.page, 10);
      if (!isNaN(page) && page >= 1 && page <= totalPages && page !== currentStoriesPage) {
        currentStoriesPage = page;
        renderStories();

        const section = document.getElementById("latest-giet");
        if (section) {
          const navOffset = (document.querySelector(".site-header")?.offsetHeight || 72) + 16;
          const elementPosition = section.getBoundingClientRect().top + window.pageYOffset;
          window.scrollTo({
            top: elementPosition - navOffset,
            behavior: "smooth"
          });
        }
      }
    });
  });
}

/* =========================================================
   LOAD STORIES (ASYNC MERGE)
========================================================= */

async function loadStories() {
  try {
    if (typeof getSubmissions === "function") {
      const result = await getSubmissions("approved");
      if (Array.isArray(result) && result.length > 0) {
        allStories = [...result, ...defaultEditorialStories];
      } else {
        allStories = [...defaultEditorialStories];
      }
    } else {
      allStories = [...defaultEditorialStories];
    }
  } catch (error) {
    console.warn("Using default editorial stories archive:", error);
    allStories = [...defaultEditorialStories];
  }

  renderStories();
}

/* =========================================================
   ACADEMIC LONG-FORM READER MODAL
========================================================= */

let lastNewsModalTrigger = null;

function openNewsModal(modal, focusEl = null, triggerEl = null) {
  if (!modal) return;
  lastNewsModalTrigger = triggerEl || document.activeElement;
  modal.classList.add("open");
  modal.setAttribute("aria-hidden", "false");
  document.body.style.overflow = "hidden";
  requestAnimationFrame(() => {
    const target = focusEl || modal.querySelector(".modal-close, button, input, a[href]");
    target?.focus?.();
  });
}

function closeNewsModal(modal) {
  if (!modal) return;
  modal.classList.remove("open");
  modal.setAttribute("aria-hidden", "true");
  if (modal.id === "video-modal") {
    const wrap = document.getElementById("news-video-player-container");
    if (wrap) {
      wrap.innerHTML = `<h3 id="news-video-modal-title">Alumni Conclave 2026 — Official Highlights</h3>`;
    }
  }
  document.body.style.overflow = "";
  if (lastNewsModalTrigger && typeof lastNewsModalTrigger.focus === "function") {
    requestAnimationFrame(() => {
      lastNewsModalTrigger?.focus?.();
      lastNewsModalTrigger = null;
    });
  }
}

function openReader(story, triggerEl = null) {
  const modal = document.getElementById("reader-modal");
  const body = document.getElementById("reader-modal-body");
  if (!modal || !body) return;

  const image = story.image || story.imageURL || story.imageUrl || "images/news/giet-tejas-startup-odisha.webp";
  const authorName = story.authorName || "GIET Alumni Contributor";
  const authorRole = story.authorRole || "Distinguished Alumni Fellow";
  const authorUid = story.authorUid || "";
  const category = story.category || "ALUMNI DISPATCH";
  const minutes = readingTime(story.body || story.excerpt || "");

  const hasValidProfile = authorUid && String(authorUid).startsWith("alumni-");
  const profileLink = hasValidProfile
    ? `<a href="profile.html?id=${encodeURIComponent(authorUid)}">View Fellow Profile →</a>`
    : `<a href="directory.html">Explore Alumni Directory →</a>`;

  body.innerHTML = `
    <article class="reader-content">
      <div class="reader-meta">
        ALUMNI GAZETTE · VOLUME 14, ISSUE 3 · ${escapeHtml(category.toUpperCase())} · ${minutes} MIN READ
      </div>

      <h1>
        ${escapeHtml(story.title || "Alumni Feature")}
      </h1>

      <div class="reader-actions">
        <button class="reader-share-btn" id="reader-copy-link-btn" type="button">
          🔗 Copy Article Link
        </button>
      </div>

      ${
        image
          ? `<img class="reader-image" src="${escapeHtml(image)}" alt="${escapeHtml(story.title || "")}">`
          : ""
      }

      <div class="reader-body">
        <p>
          ${escapeHtml(story.excerpt || "A landmark milestone from our global alumni fraternity.")}
        </p>

        <blockquote class="reader-pullquote">
          “Every breakthrough engineered at GIET reflects an enduring commitment to collaborative problem solving and technical excellence.”
        </blockquote>

        <p>
          ${escapeHtml(
            story.body ||
            "This dispatch has been officially preserved in the GIET University Alumni Gazette Archives, representing technical innovation, entrepreneurship, and community leadership."
          )}
        </p>
      </div>

      <div class="reader-author">
        <div class="reader-author-header">
          <img
            class="reader-author-avatar"
            src="${escapeHtml(story.authorAvatar || "giet-logo.webp")}"
            alt="${escapeHtml(authorName)}"
          >
          <div>
            <strong>${escapeHtml(authorName)}</strong>
            <p>${escapeHtml(authorRole)}</p>
          </div>
        </div>
        ${profileLink}
      </div>
    </article>
  `;

  body.querySelector(".reader-image")?.addEventListener("error", e => {
    const fb = "images/news/giet-tejas-startup-odisha.webp";
    if (!e.currentTarget.src.endsWith(fb)) e.currentTarget.src = fb;
  }, { once: true });

  // Reader share button (supports Web Share API with clipboard fallback)
  document.getElementById("reader-copy-link-btn")?.addEventListener("click", async () => {
    const url = `${window.location.origin}${window.location.pathname}#${encodeURIComponent(story.id || "")}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: story.title || "GIET University Gazette", url });
        return;
      } catch (err) {
        if (err?.name === "AbortError") return;
      }
    }
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(url);
    }
    notify("Article link copied to clipboard!");
  });

  openNewsModal(modal, document.getElementById("close-reader-modal"), triggerEl);
}

function closeReader() {
  closeNewsModal(document.getElementById("reader-modal"));
}

/* =========================================================
   CATEGORY FILTERS & SMOOTH NAVIGATION
========================================================= */

function setupFilters() {
  document.querySelectorAll(".filter-btn").forEach(button => {
    button.addEventListener("click", () => {
      document.querySelectorAll(".filter-btn").forEach(item => item.classList.remove("active"));
      button.classList.add("active");

      activeCategory = button.dataset.category || "all";
      currentStoriesPage = 1;

      renderStories();

      // Smooth scroll so the user sees the filtered feed in #latest-giet
      scrollToId("latest-giet");
    });
  });
}

/* =========================================================
   SEARCH TOOLBAR (WITH REAL-TIME DEBOUNCE)
========================================================= */

function setupSearch() {
  const input = document.getElementById("news-search-input");
  if (!input) return;

  let debounceTimer;
  input.addEventListener("input", event => {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      searchTerm = event.target.value.trim();
      currentStoriesPage = 1;
      renderStories();
    }, 180);
  });
}

/* =========================================================
   HERO SCROLL BUTTON
========================================================= */

function setupHero() {
  document.getElementById("hero-explore-btn")?.addEventListener("click", () => {
    scrollToId("featured-stories");
  });
}

/* =========================================================
   FEATURED STORY INTERACTION
========================================================= */

function setupFeaturedStories() {
  document.querySelectorAll(".featured-main").forEach(card => {
    const activate = () => {
      const story = findStoryById("lead-editorial") || allStories[0];
      if (story) openReader(story, card);
    };
    card.setAttribute("tabindex", "0");
    card.setAttribute("role", "button");
    card.addEventListener("click", activate);
    card.addEventListener("keydown", e => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        activate();
      }
    });
  });

  document.querySelectorAll(".featured-small.story-jump").forEach(card => {
    const activate = () => {
      const storyId = card.dataset.storyId;
      if (storyId) {
        const story = findStoryById(storyId);
        if (story) {
          openReader(story, card);
          return;
        }
      }
      const target = card.dataset.featureTarget;
      if (target) scrollToId(target);
    };
    card.setAttribute("tabindex", "0");
    card.setAttribute("role", "button");
    card.addEventListener("click", activate);
    card.addEventListener("keydown", e => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        activate();
      }
    });
  });
}

/* =========================================================
   STORY ACTION BUTTONS ("READ ESSAY", "BREAKTHROUGHS", ETC.)
========================================================= */

function setupStoryActions() {
  document.querySelectorAll(".story-action").forEach(button => {
    button.addEventListener("click", event => {
      event.stopPropagation();
      const id = button.dataset.storyId || button.dataset.breakthroughId;
      if (id) {
        const story = findStoryById(id);
        if (story) {
          openReader(story, button);
          return;
        }
      }
      const target = button.dataset.scrollTarget;
      if (target) scrollToId(target);
    });
  });

  document.querySelectorAll(".image-story-card").forEach(card => {
    const activate = () => {
      const btBtn = card.querySelector("[data-breakthrough-id], [data-story-id]");
      const id = card.dataset.storyId || btBtn?.dataset?.storyId || btBtn?.dataset?.breakthroughId;
      if (id) {
        const story = findStoryById(id);
        if (story) openReader(story, card);
      }
    };
    card.setAttribute("tabindex", "0");
    card.setAttribute("role", "button");
    card.addEventListener("click", event => {
      if (event.target.closest(".story-action")) return;
      activate();
    });
    card.addEventListener("keydown", event => {
      if (event.key === "Enter" || event.key === " ") {
        if (event.target.closest(".story-action")) return;
        event.preventDefault();
        activate();
      }
    });
  });
}

/* =========================================================
   TRENDING INSIGHTS LIST (ACTIVE FILTER JUMP)
========================================================= */

function setupTrendingPanel() {
  document.querySelectorAll(".trending-list li").forEach(item => {
    item.addEventListener("click", () => {
      const topic = item.dataset.searchTopic || item.querySelector("p")?.textContent?.slice(0, 20);
      const searchInput = document.getElementById("news-search-input");
      if (searchInput && topic) {
        searchInput.value = topic;
        searchTerm = topic;
        currentStoriesPage = 1;
        renderStories();
        scrollToId("latest-giet");
        notify(`Filtered stories matching: "${topic}"`);
      }
    });
  });
}

/* =========================================================
   PLACEMENT DIRECTORY
========================================================= */

function renderPlacements() {
  const grid = document.getElementById("placement-grid");
  if (!grid) return;

  grid.innerHTML = placementData.map(student => `
    <article class="placement-card">
      <div class="placement-card-image">
        <img
          src="${student.image}"
          alt="${escapeHtml(student.name)}"
          loading="lazy"
        >
      </div>
      <div class="placement-card-content">
        <small>${escapeHtml(student.department)}</small>
        <h3>${escapeHtml(student.name)}</h3>
        <p>🎓 ${escapeHtml(student.branch)}</p>
        <p>📅 ${escapeHtml(student.year)}</p>
        <p>🏢 ${escapeHtml(student.company)}</p>
        <span class="package-badge">
          ${escapeHtml(student.package)}
        </span>
      </div>
    </article>
  `).join("");
}

/* =========================================================
   VIDEO MODAL
========================================================= */

function setupVideo() {
  const modal = document.getElementById("video-modal");
  const container = document.getElementById("news-video-player-container");

  const openVideo = triggerEl => {
    if (container) {
      container.innerHTML = `
        <h3 id="news-video-modal-title" style="margin-bottom: 12px; font-family: var(--font-display); color: var(--text-heading-dark);">Alumni Conclave 2026 — Official Highlights</h3>
        <div style="position: relative; width: 100%; aspect-ratio: 16 / 9; background: #000; border-radius: 10px; overflow: hidden;">
          <iframe
            src="https://www.youtube-nocookie.com/embed/kbz_m7rsxtg?autoplay=1&rel=0&modestbranding=1"
            title="GIET University Alumni Conclave 2026 Highlights"
            style="position: absolute; inset: 0; width: 100%; height: 100%; border: 0;"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowfullscreen>
          </iframe>
        </div>
      `;
    }
    openNewsModal(modal, document.getElementById("close-video-modal"), triggerEl);
  };

  document.getElementById("watch-video-btn")?.addEventListener("click", e => openVideo(e.currentTarget));
  document.getElementById("watch-video-text")?.addEventListener("click", e => openVideo(e.currentTarget));

  document.getElementById("close-video-modal")?.addEventListener("click", () => {
    closeNewsModal(modal);
  });
}

/* =========================================================
   DIGITAL GAZETTE MODAL
========================================================= */

function setupGazette() {
  const modal = document.getElementById("gazette-modal");

  document.getElementById("read-gazette-btn")?.addEventListener("click", e => {
    openNewsModal(modal, document.getElementById("close-gazette-modal"), e.currentTarget);
  });

  document.getElementById("close-gazette-modal")?.addEventListener("click", () => {
    closeNewsModal(modal);
  });
}

/* =========================================================
   SPOTLIGHT & FELLOW PROFILE
========================================================= */

function setupSpotlight() {
  document.querySelector(".spotlight-button")?.addEventListener("click", e => {
    const spotlightStory = findStoryById("spotlight-shakti-pattnaik");
    if (spotlightStory) {
      openReader(spotlightStory, e.currentTarget);
    } else {
      window.location.href = "directory.html";
    }
  });
}

/* =========================================================
   SUBMISSION MODAL SUITE
========================================================= */

function setupSubmission() {
  const modal = document.getElementById("submit-story-modal");
  const openButton = document.getElementById("share-story-btn");
  const closeButton = document.getElementById("close-submit-modal");

  openButton?.addEventListener("click", () => {
    const user = typeof getCurrentUser === "function" ? getCurrentUser() : null;

    if (typeof getCurrentUser === "function" && !user) {
      notify("Contributing as Alumnus Guest. Sign in anytime to link your verified profile.");
    }

    openNewsModal(modal, document.getElementById("story-title"), openButton);
  });

  closeButton?.addEventListener("click", closeSubmission);

  setupSubmissionMeta();
  setupImagePreview();
  setupSubmissionForm();
}

function closeSubmission() {
  closeNewsModal(document.getElementById("submit-story-modal"));
}

function setupSubmissionMeta() {
  const body = document.getElementById("story-body");
  const count = document.getElementById("story-word-count");
  const time = document.getElementById("story-reading-time");

  function update() {
    if (!body || !count || !time) return;
    const words = body.value.trim().split(/\s+/).filter(Boolean).length;
    count.textContent = `${words} words`;
    time.textContent = `${Math.max(1, Math.ceil(words / 220))} min read`;
  }

  body?.addEventListener("input", update);
  update();
}

function setupImagePreview() {
  const input = document.getElementById("story-image");
  const preview = document.getElementById("story-image-preview");

  input?.addEventListener("input", () => {
    const url = input.value.trim();
    if (!url || !preview) {
      if (preview) preview.innerHTML = "";
      return;
    }

    preview.innerHTML = `
      <img
        src="${escapeHtml(url)}"
        alt="Story preview"
        onerror="this.parentElement.innerHTML='<p style=\\'color:#B91C1C;font-size:0.85rem;padding:6px;\\'>Unable to load image from this URL.</p>'"
      >
    `;
  });
}

function setupSubmissionForm() {
  const form = document.getElementById("story-submission-form");

  form?.addEventListener("submit", async event => {
    event.preventDefault();

    const user = typeof getCurrentUser === "function" ? getCurrentUser() : null;

    const title = document.getElementById("story-title")?.value.trim();
    const category = document.getElementById("story-category")?.value;
    const excerpt = document.getElementById("story-excerpt")?.value.trim();
    const image = document.getElementById("story-image")?.value.trim();
    const body = document.getElementById("story-body")?.value.trim();

    if (!title || !category || !body) {
      notify("Please fill in the title, category, and body.");
      return;
    }

    const storyData = {
      title,
      category,
      excerpt: excerpt || title,
      image: image || "images/news/giet-tejas-startup-odisha.webp",
      imageURL: image || "images/news/giet-tejas-startup-odisha.webp",
      body,
      status: "pending",
      createdAt: new Date().toISOString(),
      authorUid: user?.uid || user?.id || "alumni-guest",
      authorName: user?.displayName || user?.name || "GIET Alumni Contributor",
      authorRole: "Alumni Contributor"
    };

    try {
      if (typeof createSubmission === "function") {
        await createSubmission(storyData);
      } else {
        allStories.unshift({ ...storyData, id: `story-${Date.now()}` });
        currentStoriesPage = 1;
        renderStories();
      }

      notify("Story successfully submitted for editorial moderation!");
      form.reset();

      const preview = document.getElementById("story-image-preview");
      if (preview) preview.innerHTML = "";

      closeSubmission();

      setTimeout(() => {
        notify("Your article has entered the University Gazette staff queue.");
      }, 700);
    } catch (error) {
      console.error("Submission failed:", error);
      notify("Unable to submit story at this time. Please try again.");
    }
  });
}

/* =========================================================
   DEFENSIVE CLEANUP OF STRAY NUMBER SPANS
========================================================= */

function purgeStrayNumbers() {
  document
    .querySelectorAll(
      ".section-heading > div > span:not(.heading-badge), .slide-number"
    )
    .forEach(el => {
      if (/^\s*\d+\s*$/.test(el.textContent)) {
        el.remove();
      }
    });
}

/* =========================================================
   MODAL OVERLAY CLICKS & ESCAPE KEY DISMISSAL
========================================================= */

function setupModalEvents() {
  document.querySelectorAll(".modal-overlay").forEach(modal => {
    modal.addEventListener("click", event => {
      if (event.target === modal) {
        closeNewsModal(modal);
      }
    });
    modal.addEventListener("keydown", event => {
      if (event.key !== "Tab" || !modal.classList.contains("open")) return;
      const focusable = [
        ...modal.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')
      ];
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    });
  });

  document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      document.querySelectorAll(".modal-overlay.open").forEach(modal => {
        closeNewsModal(modal);
      });
    }
  });
}

/* =========================================================
   AUTH STATE LISTENER
========================================================= */

let lastAuthSignature = undefined;
function setupAuthListener() {
  try {
    if (typeof onAuthStateChange === "function") {
      onAuthStateChange(user => {
        const sig = user?.uid || null;
        if (lastAuthSignature === undefined) {
          lastAuthSignature = sig;
          return;
        }
        if (lastAuthSignature !== sig) {
          lastAuthSignature = sig;
          loadStories();
        }
      });
    }
  } catch (error) {
    console.warn("Auth listener unavailable:", error);
  }
}

/* =========================================================
   INITIALIZATION
========================================================= */

function init() {
  purgeStrayNumbers();
  setupFilters();
  setupSearch();
  setupHero();
  setupFeaturedStories();
  setupStoryActions();
  setupTrendingPanel();
  setupVideo();
  setupGazette();
  setupSpotlight();
  setupSubmission();
  setupModalEvents();
  setupAuthListener();
  renderPlacements();
  storiesBooted = true;
  loadStories();
  initScrollAnimations();

  document.getElementById("open-placement-directory")?.addEventListener("click", () => {
    scrollToId("placements");
  });

  document.getElementById("close-reader-modal")?.addEventListener("click", closeReader);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}