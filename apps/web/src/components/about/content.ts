import type { LineIconName } from "./line-icons";

/** Copy for the public landing page. */

export const DOMAIN_NOTE = "Only @rishihood.edu.in & @nst.rishihood.edu.in";

/** Made-up examples for the hero, labelled as a sneak peek. Not real posts. */
export const PEEK = [
  {
    alias: "Blue Lantern 7",
    text: "said “present sir” for my roommate. sir was looking right at me.",
  },
  { alias: "Quiet Mango 42", text: "today’s mess paneer: 2/10. the 2 is for courage." },
  { alias: "Neon Otter 3", text: "whoever microwaves fish at 1 AM, we just want to talk." },
];

/** The red page: the whole idea in three lines, each with what it means. */
export const CREED = [
  { line: "One campus.", means: "Only Rishihood college accounts get in." },
  {
    line: "One drop a night.",
    means: "One question at 9 PM. The best answer wears the crown for 24 hours.",
  },
  { line: "No real names.", means: "Just your secret alias. Never your name or roll number." },
];

export type Feature = {
  id: string;
  title: string;
  blurb: string;
  tags: [string, string, string];
  art: LineIconName;
};

export const FEATURES: Feature[] = [
  {
    id: "drop",
    title: "9 PM Daily Drop",
    blurb: "One question at 9 PM. The best answer wears the crown for 24 hours.",
    tags: ["nightly", "crown", "24h"],
    art: "crown",
  },
  {
    id: "top-10",
    title: "Top 10 Today",
    blurb: "The ten posts campus actually cared about, ranked and archived every day.",
    tags: ["ranked", "archive", "text-only"],
    art: "trophy",
  },
  {
    id: "mess",
    title: "Mess Menu Ratings",
    blurb: "Rate today’s dishes before you queue. Know what’s worth the walk.",
    tags: ["daily", "utility", "dishes"],
    art: "cup",
  },
  {
    id: "wordle",
    title: "Campus Wordle",
    blurb: "One five-letter word a day. Share your grid, not your name.",
    tags: ["5-letter", "share", "daily"],
    art: "tiles",
  },
  {
    id: "league",
    title: "Hostel League",
    blurb: "Hostels earn points for being helpful. A weekly table and bragging rights.",
    tags: ["weekly", "team", "helpfulness"],
    art: "hostel",
  },
  {
    id: "issues",
    title: "Facilities Issue Board",
    blurb: "Report what’s broken in your hostel, upvote it and track the fix.",
    tags: ["hostels", "upvotes", "status"],
    art: "megaphone",
  },
];

export const DROP_LINES = [
  "Every night at 9 PM, one question drops for the whole campus.",
  "Answer anonymously and upvote the answers that land.",
  "The most-upvoted answer wins King or Queen of the Day for 24 hours.",
];

export const VAULT_LINES = [
  "Your college email stays locked in a private vault. It’s used once, to verify you.",
  "Public posts carry a one-way anonymous token, never your email.",
  "Every comment thread gives you a fresh alias, like Blue Lantern 7.",
];
