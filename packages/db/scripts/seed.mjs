import { config as loadEnv } from "dotenv";
import { createHmac } from "node:crypto";
import { join } from "node:path";
import { createDb, schema, uuidv7 } from "../dist/index.js";

loadEnv({ path: join(import.meta.dirname, "../../../.env") });
loadEnv();

const url =
  process.env.DATABASE_URL ?? "postgresql://bbhub_admin:bbhub-admin-local@localhost:5432/bbhub";
const pepper =
  process.env.EMAIL_HMAC_PEPPER ?? "dev-email-pepper-change-me-in-production-0000000000000000";

function hmacEmail(email) {
  return createHmac("sha256", pepper).update(email.trim().toLowerCase()).digest("hex");
}

function makeSvgAvatar(bg, accent, glyph) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
    <rect width="120" height="120" rx="28" fill="${bg}"/>
    <rect x="6" y="6" width="108" height="108" rx="24" fill="none" stroke="${accent}" stroke-opacity="0.35" stroke-width="2"/>
    <circle cx="60" cy="48" r="20" fill="${accent}"/>
    <path d="M28 104c4-20 18-30 32-30s28 10 32 30" fill="${accent}" fill-opacity="0.85"/>
    <text x="60" y="54" text-anchor="middle" font-family="monospace" font-weight="bold" font-size="16" fill="#0B0B0D">${glyph}</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

const AVATARS = [
  {
    id: "av-crimson-owl",
    label: "Crimson Owl",
    category: "campus",
    sortOrder: 1,
    imageUrl: makeSvgAvatar("#1A1115", "#EF233C", "OWL"),
  },
  {
    id: "av-solar-chai",
    label: "2 AM Chai",
    category: "campus",
    sortOrder: 2,
    imageUrl: makeSvgAvatar("#1A1710", "#FACC15", "CHAI"),
  },
  {
    id: "av-cyber-panda",
    label: "Cyber Panda",
    category: "mascots",
    sortOrder: 3,
    imageUrl: makeSvgAvatar("#11171A", "#38BDF8", "PND"),
  },
  {
    id: "av-neon-fox",
    label: "Neon Fox",
    category: "mascots",
    sortOrder: 4,
    imageUrl: makeSvgAvatar("#1C1310", "#FB923C", "FOX"),
  },
  {
    id: "av-emerald-bot",
    label: "Pixel Bot",
    category: "tech",
    sortOrder: 5,
    imageUrl: makeSvgAvatar("#101A16", "#34D399", "BOT"),
  },
  {
    id: "av-violet-cipher",
    label: "Night Cipher",
    category: "tech",
    sortOrder: 6,
    imageUrl: makeSvgAvatar("#16121E", "#A78BFA", "0x1"),
  },
  {
    id: "av-maggi-king",
    label: "Maggi Chef",
    category: "campus",
    sortOrder: 7,
    imageUrl: makeSvgAvatar("#1B1610", "#FBBF24", "MGI"),
  },
  {
    id: "av-ghost-coder",
    label: "Ghost Dev",
    category: "tech",
    sortOrder: 8,
    imageUrl: makeSvgAvatar("#141418", "#F4F4F5", "DEV"),
  },
  {
    id: "av-rose-falcon",
    label: "Red Falcon",
    category: "mascots",
    sortOrder: 9,
    imageUrl: makeSvgAvatar("#1D1014", "#F43F5E", "FLC"),
  },
  {
    id: "av-mint-otter",
    label: "Chill Otter",
    category: "mascots",
    sortOrder: 10,
    imageUrl: makeSvgAvatar("#101918", "#2DD4BF", "OTR"),
  },
];

const CAMPUSES = [
  {
    id: "01937f54-1000-7000-8000-000000000001",
    slug: "rishihood-university",
    name: "Rishihood University",
    shortName: "Rishihood",
    aliases: ["RU", "NST", "Newton School of Technology", "Rishihood Sonipat"],
    type: "university",
    countryCode: "IN",
    region: "Haryana",
    city: "Sonipat",
    lat: 28.9931,
    lng: 77.0151,
    tz: "Asia/Kolkata",
    website: "https://rishihood.edu.in",
    status: "live",
    memberCount: 24,
    unlockThreshold: 10,
    domains: [
      { domain: "rishihood.edu.in", kind: "student", status: "active", source: "admin" },
      { domain: "nst.rishihood.edu.in", kind: "student", status: "active", source: "admin" },
    ],
    hostels: [
      "Hostel A (Aryabhata)",
      "Hostel B (Bhaskara)",
      "Hostel C (Chanakya)",
      "Girls Hostel D",
    ],
  },
  {
    id: "01937f54-1000-7000-8000-000000000002",
    slug: "iit-delhi",
    name: "Indian Institute of Technology Delhi",
    shortName: "IIT Delhi",
    aliases: ["IITD", "IIT-D", "Hauz Khas"],
    type: "university",
    countryCode: "IN",
    region: "Delhi",
    city: "Delhi",
    lat: 28.5459,
    lng: 77.1926,
    tz: "Asia/Kolkata",
    website: "https://home.iitd.ac.in",
    rorId: "https://ror.org/049tgcd06",
    status: "seeded",
    memberCount: 7,
    unlockThreshold: 10,
    domains: [{ domain: "iitd.ac.in", kind: "student", status: "active", source: "hipo" }],
    hostels: ["Karakoram", "Nilgiri", "Aravali", "Jwalamukhi", "Vindhyachal", "Kailash"],
  },
  {
    id: "01937f54-1000-7000-8000-000000000003",
    slug: "iit-bombay",
    name: "Indian Institute of Technology Bombay",
    shortName: "IIT Bombay",
    aliases: ["IITB", "Powai", "IIT Mumbai"],
    type: "university",
    countryCode: "IN",
    region: "Maharashtra",
    city: "Mumbai",
    lat: 19.1334,
    lng: 72.9133,
    tz: "Asia/Kolkata",
    website: "https://www.iitb.ac.in",
    rorId: "https://ror.org/02qyf5152",
    status: "live",
    memberCount: 42,
    unlockThreshold: 10,
    domains: [{ domain: "iitb.ac.in", kind: "student", status: "active", source: "hipo" }],
    hostels: ["Hostel 1", "Hostel 2", "Hostel 3", "Hostel 4", "Hostel 10", "Hostel 16"],
  },
  {
    id: "01937f54-1000-7000-8000-000000000004",
    slug: "bits-pilani",
    name: "Birla Institute of Technology and Science, Pilani",
    shortName: "BITS Pilani",
    aliases: ["BITS", "BITSP"],
    type: "university",
    countryCode: "IN",
    region: "Rajasthan",
    city: "Pilani",
    lat: 28.3639,
    lng: 75.587,
    tz: "Asia/Kolkata",
    website: "https://www.bits-pilani.ac.in",
    rorId: "https://ror.org/001p3jz28",
    status: "live",
    memberCount: 19,
    unlockThreshold: 10,
    domains: [
      { domain: "pilani.bits-pilani.ac.in", kind: "student", status: "active", source: "hipo" },
    ],
    hostels: ["Ram Bhawan", "Budh Bhawan", "Krishna Bhawan", "Meera Bhawan"],
  },
  {
    id: "01937f54-1000-7000-8000-000000000005",
    slug: "nit-trichy",
    name: "National Institute of Technology Tiruchirappalli",
    shortName: "NIT Trichy",
    aliases: ["NITT", "NIT Tiruchirappalli"],
    type: "university",
    countryCode: "IN",
    region: "Tamil Nadu",
    city: "Tiruchirappalli",
    lat: 10.7589,
    lng: 78.8132,
    tz: "Asia/Kolkata",
    website: "https://www.nitt.edu",
    status: "seeded",
    memberCount: 4,
    unlockThreshold: 10,
    domains: [{ domain: "nitt.edu", kind: "student", status: "active", source: "hipo" }],
    hostels: ["Agate", "Coral", "Diamond", "Opal"],
  },
  {
    id: "01937f54-1000-7000-8000-000000000006",
    slug: "delhi-university",
    name: "University of Delhi",
    shortName: "Delhi University",
    aliases: ["DU", "North Campus", "South Campus"],
    type: "university",
    countryCode: "IN",
    region: "Delhi",
    city: "Delhi",
    lat: 28.6892,
    lng: 77.2116,
    tz: "Asia/Kolkata",
    website: "https://www.du.ac.in",
    status: "live",
    memberCount: 31,
    unlockThreshold: 10,
    domains: [{ domain: "du.ac.in", kind: "student", status: "active", source: "hipo" }],
    hostels: ["Gwyer Hall", "Jubilee Hall", "Mansarovar"],
  },
  {
    id: "01937f54-1000-7000-8000-000000000007",
    slug: "mit",
    name: "Massachusetts Institute of Technology",
    shortName: "MIT",
    aliases: ["Massachusetts Institute of Technology", "MIT Cambridge"],
    type: "university",
    countryCode: "US",
    region: "Massachusetts",
    city: "Cambridge",
    lat: 42.3601,
    lng: -71.0942,
    tz: "America/New_York",
    website: "https://web.mit.edu",
    rorId: "https://ror.org/042nb2s44",
    status: "live",
    memberCount: 16,
    unlockThreshold: 10,
    domains: [{ domain: "mit.edu", kind: "student", status: "active", source: "hipo" }],
    hostels: ["Baker House", "Simmons Hall", "East Campus", "MacGregor"],
  },
  {
    id: "01937f54-1000-7000-8000-000000000008",
    slug: "stanford-university",
    name: "Stanford University",
    shortName: "Stanford",
    aliases: ["Leland Stanford Junior University"],
    type: "university",
    countryCode: "US",
    region: "California",
    city: "Stanford",
    lat: 37.4275,
    lng: -122.1697,
    tz: "America/Los_Angeles",
    website: "https://www.stanford.edu",
    rorId: "https://ror.org/00f54p054",
    status: "seeded",
    memberCount: 8,
    unlockThreshold: 10,
    domains: [{ domain: "stanford.edu", kind: "student", status: "active", source: "hipo" }],
    hostels: ["Wilbur", "Stern", "Florence Moore"],
  },
  {
    id: "01937f54-1000-7000-8000-000000000009",
    slug: "university-of-oxford",
    name: "University of Oxford",
    shortName: "Oxford",
    aliases: ["Oxford University", "Oxon"],
    type: "university",
    countryCode: "GB",
    region: "England",
    city: "Oxford",
    lat: 51.7548,
    lng: -1.2544,
    tz: "Europe/London",
    website: "https://www.ox.ac.uk",
    rorId: "https://ror.org/052gg0110",
    status: "live",
    memberCount: 12,
    unlockThreshold: 10,
    domains: [{ domain: "ox.ac.uk", kind: "student", status: "active", source: "hipo" }],
    hostels: ["Balliol", "Magdalen", "Christ Church"],
  },
  {
    id: "01937f54-1000-7000-8000-000000000010",
    slug: "nus",
    name: "National University of Singapore",
    shortName: "NUS",
    aliases: ["NUS Singapore"],
    type: "university",
    countryCode: "SG",
    region: "Singapore",
    city: "Singapore",
    lat: 1.2966,
    lng: 103.7764,
    tz: "Asia/Singapore",
    website: "https://www.nus.edu.sg",
    rorId: "https://ror.org/01tgyzw49",
    status: "live",
    memberCount: 15,
    unlockThreshold: 10,
    domains: [{ domain: "u.nus.edu", kind: "student", status: "active", source: "hipo" }],
    hostels: ["Eusoff Hall", "Kent Ridge Hall", "Temasek Hall"],
  },
];

const { db, client } = createDb(url);

try {
  await db.insert(schema.presetAvatars).values(AVATARS).onConflictDoNothing();

  for (const campus of CAMPUSES) {
    await db
      .insert(schema.campuses)
      .values({
        id: campus.id,
        slug: campus.slug,
        name: campus.name,
        shortName: campus.shortName,
        aliases: campus.aliases,
        type: campus.type,
        countryCode: campus.countryCode,
        region: campus.region,
        city: campus.city,
        lat: campus.lat,
        lng: campus.lng,
        tz: campus.tz,
        website: campus.website,
        rorId: campus.rorId ?? null,
        status: campus.status,
        memberCount: campus.memberCount,
        unlockThreshold: campus.unlockThreshold,
      })
      .onConflictDoNothing();

    for (const d of campus.domains) {
      await db
        .insert(schema.campusDomains)
        .values({
          domain: d.domain,
          campusId: campus.id,
          kind: d.kind,
          status: d.status,
          source: d.source,
        })
        .onConflictDoNothing();
    }

    const modules = [
      { moduleKey: "drop", config: { dropHourLocal: 21 } },
      { moduleKey: "top-10", config: {} },
      { moduleKey: "mess", config: { slots: ["breakfast", "lunch", "snacks", "dinner"] } },
      { moduleKey: "wordle", config: {} },
      { moduleKey: "hostel-league", config: { hostels: campus.hostels } },
      { moduleKey: "issues", config: {} },
      { moduleKey: "qna", config: {} },
      { moduleKey: "bench-wars", config: {} },
    ];

    for (const m of modules) {
      await db
        .insert(schema.campusModules)
        .values({
          campusId: campus.id,
          moduleKey: m.moduleKey,
          enabled: true,
          config: m.config,
        })
        .onConflictDoNothing();
    }
  }

  // Seed staff user + sample verified students
  const staffId = "01937f54-2000-7000-8000-000000000001";
  const studentAId = "01937f54-2000-7000-8000-000000000002";
  const studentBId = "01937f54-2000-7000-8000-000000000003";

  await db
    .insert(schema.users)
    .values([
      {
        id: staffId,
        emailHmac: hmacEmail("staff@bbhub.app"),
        handle: "bbhub_staff",
        avatarId: "av-crimson-owl",
        role: "super_admin",
        status: "active",
        trustLevel: 3,
        karma: 500,
        isOfficial: true,
      },
      {
        id: studentAId,
        emailHmac: hmacEmail("seed-a@rishihood.edu.in"),
        handle: "cosmic_chai_24",
        avatarId: "av-solar-chai",
        role: "campus_mod",
        status: "active",
        trustLevel: 3,
        karma: 180,
      },
      {
        id: studentBId,
        emailHmac: hmacEmail("seed-b@iitb.ac.in"),
        handle: "powai_lantern",
        avatarId: "av-neon-fox",
        role: "user",
        status: "active",
        trustLevel: 2,
        karma: 95,
      },
    ])
    .onConflictDoNothing();

  const oneYearOut = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
  await db
    .insert(schema.memberships)
    .values([
      {
        id: "01937f54-3000-7000-8000-000000000001",
        userId: studentAId,
        campusId: CAMPUSES[0].id,
        method: "email",
        kind: "student",
        expiresAt: oneYearOut,
        isPrimary: true,
      },
      {
        id: "01937f54-3000-7000-8000-000000000002",
        userId: studentBId,
        campusId: CAMPUSES[2].id,
        method: "email",
        kind: "student",
        expiresAt: oneYearOut,
        isPrimary: true,
      },
    ])
    .onConflictDoNothing();

  // Seed posts so global feed and campus feeds are immediately alive
  const nowSec = Math.floor(Date.now() / 1000);
  const samplePosts = [
    {
      id: "01937f54-4000-7000-8000-000000000001",
      campusId: CAMPUSES[0].id,
      authorId: studentAId,
      asHandle: false,
      kind: "text",
      moduleKey: null,
      title: "Said “present sir” for my roommate. Sir was looking right at me.",
      body: "8 AM attendance roll call in Block B. Nobody breathed for 10 seconds.",
      up: 42,
      down: 2,
      hot: 1.602 + (nowSec - 1733097600) / 45000,
      commentCount: 2,
      status: "visible",
    },
    {
      id: "01937f54-4000-7000-8000-000000000002",
      campusId: CAMPUSES[0].id,
      authorId: studentAId,
      asHandle: false,
      kind: "issue",
      moduleKey: "issues",
      title: "Hostel B 3rd floor water cooler has been lukewarm for 4 days",
      body: "Upvoting so maintenance sees it before mid-sems.",
      up: 29,
      down: 0,
      hot: 1.462 + (nowSec - 1733097600) / 45000,
      commentCount: 1,
      status: "visible",
    },
    {
      id: "01937f54-4000-7000-8000-000000000003",
      campusId: CAMPUSES[2].id,
      authorId: studentBId,
      asHandle: true,
      kind: "text",
      moduleKey: null,
      title: "Whoever microwaves fish at 1 AM in Hostel 4 pantry, we just want to talk.",
      body: "The corridor still smells like coastal Kerala.",
      up: 67,
      down: 3,
      hot: 1.806 + (nowSec - 1733097600) / 45000,
      commentCount: 1,
      status: "visible",
    },
    {
      id: "01937f54-4000-7000-8000-000000000004",
      campusId: CAMPUSES[6].id,
      authorId: studentBId,
      asHandle: false,
      kind: "text",
      moduleKey: null,
      title: "Stata Center elevator decided to visit floor 3.5 today",
      body: "Classic Frank Gehry engineering experience before 18.06.",
      up: 35,
      down: 1,
      hot: 1.531 + (nowSec - 1733097600) / 45000,
      commentCount: 0,
      status: "visible",
    },
  ];

  await db.insert(schema.posts).values(samplePosts).onConflictDoNothing();

  // Seed issue update
  await db
    .insert(schema.issueUpdates)
    .values({
      id: "01937f54-5000-7000-8000-000000000001",
      campusId: CAMPUSES[0].id,
      postId: "01937f54-4000-7000-8000-000000000002",
      status: "acknowledged",
      note: "Logged with hostel caretaker; technician scheduled tomorrow morning.",
      actorId: studentAId,
    })
    .onConflictDoNothing();

  // Seed active 9 PM Drops (global + Rishihood)
  const dropOpen = new Date(Date.now() - 30 * 60 * 1000);
  const dropClose = new Date(Date.now() + 23.5 * 60 * 60 * 1000);
  await db
    .insert(schema.drops)
    .values([
      {
        id: "01937f54-6000-7000-8000-000000000001",
        campusId: CAMPUSES[0].id,
        question: "What is the most unhinged excuse you have used for missing an 8 AM lecture?",
        opensAt: dropOpen,
        closesAt: dropClose,
      },
      {
        id: "01937f54-6000-7000-8000-000000000002",
        campusId: null,
        question: "Weekly Global Drop: What one thing makes your campus instantly recognizable?",
        opensAt: dropOpen,
        closesAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    ])
    .onConflictDoNothing();

  // Seed mess items for today
  const todayStr = new Date().toISOString().slice(0, 10);
  await db
    .insert(schema.messItems)
    .values([
      {
        id: "01937f54-7000-7000-8000-000000000001",
        campusId: CAMPUSES[0].id,
        mealSlot: "breakfast",
        name: "Aloo Paratha + Curd",
        serveDate: todayStr,
        avgRating: 4.3,
        ratingCount: 18,
      },
      {
        id: "01937f54-7000-7000-8000-000000000002",
        campusId: CAMPUSES[0].id,
        mealSlot: "lunch",
        name: "Kadhai Paneer + Jeera Rice",
        serveDate: todayStr,
        avgRating: 2.9,
        ratingCount: 34,
      },
      {
        id: "01937f54-7000-7000-8000-000000000003",
        campusId: CAMPUSES[0].id,
        mealSlot: "dinner",
        name: "Masala Dosa + Sambar",
        serveDate: todayStr,
        avgRating: 4.6,
        ratingCount: 27,
      },
    ])
    .onConflictDoNothing();

  // Seed hostel points
  const weekKey = "2026-W49";
  await db
    .insert(schema.hostelPoints)
    .values([
      {
        id: "01937f54-8000-7000-8000-000000000001",
        campusId: CAMPUSES[0].id,
        hostelName: "Hostel B (Bhaskara)",
        points: 140,
        weekKey,
        reason: "Top verified notes & Q&A replies",
      },
      {
        id: "01937f54-8000-7000-8000-000000000002",
        campusId: CAMPUSES[0].id,
        hostelName: "Hostel A (Aryabhata)",
        points: 115,
        weekKey,
        reason: "9 PM Drop runner-up",
      },
    ])
    .onConflictDoNothing();

  // Seed Q&A for applicants
  await db
    .insert(schema.qnaQuestions)
    .values([
      {
        id: "01937f54-9000-7000-8000-000000000001",
        campusId: CAMPUSES[0].id,
        question: "How strict is the 75% attendance rule for first-year BTech students?",
        applicantLabel: "JEE 2027 aspirant",
        answerCount: 3,
      },
      {
        id: "01937f54-9000-7000-8000-000000000002",
        campusId: CAMPUSES[1].id,
        question: "Is IIT Delhi campus Wi-Fi reliable inside hostels at night?",
        applicantLabel: "Prospective MTech student",
        answerCount: 1,
      },
    ])
    .onConflictDoNothing();

  // Seed a sample ID card verification request for admin queue testing
  await db
    .insert(schema.verificationRequests)
    .values({
      id: uuidv7(),
      userId: studentBId,
      campusId: CAMPUSES[1].id,
      method: "domain_proposal",
      proposedDomain: "cs.iitd.ac.in",
      note: "Departmental subdomain used by CSE BTech batch",
      status: "pending",
    })
    .onConflictDoNothing();

  console.log(
    `[db:seed] Seeded ${CAMPUSES.length} campuses, ${AVATARS.length} avatars, drops, posts, and modules.`,
  );
} finally {
  await client.end();
}
