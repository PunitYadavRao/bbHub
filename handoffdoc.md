
BBHub Global — Build Handoff
Dec 2, 2026 · @DJ

1. The reimagined product
   BBHub becomes every campus's back bench: one page per university on Earth (about 32,000 at launch), readable by anyone with no login, and writable only by verified students of that campus. Today's site is one campus (Rishihood), Google-domain login only, and features hard-wired to that one campus. The rebuild turns each of those features into a module any campus can switch on.
   Core rules
   • Read is free, write is verified. Every feed, post, campus page and leaderboard is public and loads with no account. Login is asked for only at the moment someone taps Post, Vote, Comment or Report.
   • Verify by college email, not by Google. Most colleges outside a few do not run Google Workspace. Verification is a 6-digit code sent to any email on a domain mapped to that campus. Fallbacks: ID-card upload reviewed by an admin, or a vouch from 2 verified students.
   • Anonymous by default, accountable underneath. The public sees an alias per thread ("Blue Lantern 7") or an optional handle. The server always knows which account wrote what, so bans and rate limits work.
   • Every campus exists from day one, but unlocks with people. A campus page is seeded (logo, name, city, empty feed, join counter) until N verified students join (start with N = 10). Then it becomes live and its modules turn on. "23 of 10 needed from IIT Delhi" is the growth loop: students share the link to unlock their own campus.
   Product surfaces
   Surface
   What it is
   Who sees it
   Campus page /c/iit-delhi
   Feed, today's drop, top 10, modules
   Anyone
   Global feed /
   Best of all live campuses today, plus your campus pinned
   Anyone
   Country and city feeds /in, /in/delhi
   Same ranking, scoped by geography
   Anyone
   Campus search
   Type-ahead over 32k names, acronyms, aliases
   Anyone
   Post composer
   Text, up to 4 images, poll, post as alias or handle
   Verified only
   Profile /@handle
   Optional public handle, verified-campus badge, karma
   Anyone (handle posts only)
   Admin app admin.bbhub.app
   Campus data, moderation, verification queue
   Staff and campus mods
   Campus modules (today's features, generalised; each campus toggles them)
   • 9 PM Drop: one question at 9 PM in the campus's own time zone, with a 24-hour crown for the top answer. Plus a weekly global drop all campuses answer.
   • Top 10 Today: ranked and archived per campus, per country, globally.
   • Mess ratings, Campus Wordle, Hostel League, Issue Board: same mechanics; hostel and mess lists are per-campus config rows, not code.
   • New: Bench Wars: campus vs campus leaderboards (most active, funniest drop answers) to drive cross-campus traffic.
   • New: Campus Q&A for applicants: prospective students ask, verified students answer. This is the search-traffic engine, since "is X college good" is a top query in India.
2. University data: the world list, domains and logos
   No single source has everything, so merge four open datasets keyed on the ROR ID, then add India's AISHE list because India is where most of the users will be. All core sources are CC0 or MIT, so the data can be stored and served freely.
   Source
   What it gives
   Size (checked 2 Dec 2026)
   License
   Role
   OpenAlex institutions API filter=type:education
   Name, acronyms, alt names, homepage, logo/seal URL (Wikimedia), city, lat/lng, ROR, Wikidata ID
   31,863 education institutions; 2,347 in India
   CC0
   Primary spine
   ROR data dump (Zenodo, monthly)
   Canonical ID, names in many languages, domains, links, parent/child relations
   ~120k orgs of all types; filter type=education
   CC0 (GeoNames location data CC BY 4.0)
   Canonical IDs, monthly refresh
   Hipo university-domains-list
   Email domains per university
   10,275 universities, 10,599 domains; only 478 in India
   MIT
   Email-domain to campus mapping
   Wikidata SPARQL (by QID from OpenAlex)
   Logo file (P154), website (P856), founded (P571), students (P2196), Instagram/X handles
   Matches most OpenAlex rows
   CC0
   Enrichment
   AISHE directory (India)
   Every registered college with AISHE code, state, district, affiliating university
   1,289 universities, 48,246 colleges, 15,221 standalone institutions (AISHE 2023-24)
   Government open data
   India colleges (NST, Rishihood-style campuses live here)
   Logos: a 4-step fallback chain, cached into your own R2
3. Wikimedia logo or seal from OpenAlex image_url or Wikidata P154 (often SVG).
4. logo.dev by domain: free tier of 500K requests a month, attribution required on the free plan. Clearbit's free logo API shut down on 8 Dec 2025, so do not build on it. Read logo.dev's terms before storing copies.
5. Site favicon (apple-touch-icon or /favicon.ico) scraped once from the homepage.
6. Generated monogram: acronym on a colour derived from a hash of the campus ID. Never show a broken image.
   Every logo is normalised once by a worker (trim, square, 256 px and 64 px WebP), stored at logos/{campus_id}/{sha8}.webp, and served from your CDN. Pages never hot-link third-party logo URLs at runtime. Logos are trademarks; show them only to identify the campus, and honour takedown requests from a university fast.
   Ingestion pipeline (a packages/campus-data CLI run monthly by a cron job)
7. Pull OpenAlex (cursor paging, select= only the fields needed), the latest ROR dump, Hipo JSON and the AISHE sheet into staging_* tables. Keep the raw files in R2 under datasets/{source}/{date}/ so any import can be replayed.
8. Match. Join on ROR ID first. Then match Hipo rows by registrable domain (use tldts for eTLD+1, so cs.mit.edu and mit.edu meet). Then fuzzy-match names within the same country with Postgres pg_trgm similarity > 0.6. Anything below goes to an admin review queue, not auto-merge.
9. Merge into campuses with a stable UUID, a slug (iit-delhi; add -city or -country on collision), type (university, college, standalone), and parent_id for affiliated colleges.
10. Protect manual edits. A campus_overrides table holds every admin edit field by field. Re-imports write to source columns only, and the read model applies overrides on top, so a monthly refresh never wipes a fix.
11. Fill gaps from users. "Can't find your college?" opens a form (name, city, website, email domain). It lands in the admin queue; once approved it gets a slug and goes live as seeded.
    Email domains are the hardest part to get right. Store them in their own table (campus_domains), allow many per campus, mark each one student, staff or alumni, and let campus mods propose new ones. Reject free-mail domains (gmail, outlook, yahoo) and shared domains outright with a blocklist; never trust a domain just because a user typed it.
12. Stack and architecture
    Run everything on Cloudflare's network next to R2, with Postgres as the source of truth and Redis for anything hot. Reads are served from edge cache and never touch Postgres on a cache hit. Writes go through one typed API and fan out through queues, so the request a student waits on stays small.
    Layer
    Pick
    Why
    Web app
    Next.js (App Router) on Cloudflare Workers via OpenNext
    Keeps today's code; same network as R2 and the API
    API
    Hono on Cloudflare Workers (apps/api), zod-validated, Hono RPC types shared to clients
    One API for web, admin and a future Expo app
    Database
    Postgres (Neon) through Cloudflare Hyperdrive, Drizzle ORM
    Relational data, row-level checks, branching for previews
    Hot store
    Upstash Redis
    Rate limits, vote counters, ranked feed sorted sets, OTP throttles
    Jobs
    Cloudflare Queues + Cron Triggers
    Image processing, rank recompute, 9 PM drop per time zone, notifications
    Media
    R2 + Cloudflare Images binding
    No egress fees; server-side re-encode strips metadata
    Auth
    Better Auth (email OTP, username, admin plugins)
    Self-hosted, Postgres-backed, no per-user fees
    Email
    Amazon SES for volume (Resend while small)
    OTP mail must land in college inboxes; set SPF, DKIM, DMARC on day one
    Bot defence
    Cloudflare Turnstile (invisible) + WAF rate rules
    Free; token checked server-side on sign-up, OTP send and post
    Search
    Postgres pg_trgm + unaccent for campus search; Meilisearch later for post search
    32k campus names fit easily in Postgres
    Observability
    Sentry (errors), PostHog (product analytics), Workers Logs
    Find slow paths and abuse early
    Cost anchors (Cloudflare list prices, checked 2 Dec 2026): R2 storage is $0.015 per GB-month with free egress; writes are $4.50 per million and reads $0.36 per million, after a free 10 GB, 1M writes and 10M reads each month. Images transformations are $0.50 per 1,000 unique, after 5,000 free a month. That is why the posting pipeline below creates fixed variants once at upload, instead of resizing on every view.
    The three paths never share a bottleneck: reads are mostly answered by the cache, writes return as soon as the row is saved, and image bytes go from the phone to R2 without passing through the API.
13. Monorepo folder structure
    One pnpm + Turborepo monorepo with three deployable apps (public web, admin, API), a set of background workers, and shared packages. Campus features live in packages/modules, so adding a feature never means editing campus code, and turning it on for a campus is one database row.
    bbhub/
    ├─ apps/
    │  ├─ web/                          # bbhub.app (Next.js, public, read-without-login)
    │  │  ├─ app/
    │  │  │  ├─ (public)/
    │  │  │  │  ├─ page.tsx             # global feed
    │  │  │  │  ├─ c/[campus]/page.tsx  # campus feed
    │  │  │  │  ├─ c/[campus]/drop/     # tonight's 9 PM drop + crown
    │  │  │  │  ├─ c/[campus]/top/[date]/
    │  │  │  │  ├─ c/[campus]/p/[postId]/
    │  │  │  │  ├─ c/[campus]/m/[module]/   # mess, wordle, hostel-league, issues
    │  │  │  │  ├─ [country]/[[...city]]/   # /in, /in/delhi
    │  │  │  │  ├─ u/[handle]/
    │  │  │  │  └─ search/
    │  │  │  ├─ (auth)/join/            # email -> OTP -> pick handle
    │  │  │  └─ sitemap.ts, robots.ts   # 32k campus pages in sitemap index
    │  │  └─ features/                  # feed, composer, post-card, drop, verify
    │  ├─ admin/                        # admin.bbhub.app (Next.js, behind Cloudflare Access)
    │  │  └─ app/{campuses,domains,verification,reports,users,modules,imports,audit}/
    │  ├─ api/                          # api.bbhub.app (Hono on Workers)
    │  │  └─ src/
    │  │     ├─ routes/{feed,posts,comments,votes,media,campuses,drops,reports,me,admin}/
    │  │     └─ middleware/{session,require-verified,campus-scope,rate-limit,turnstile,audit}.ts
    │  └─ workers/
    │     ├─ media/                     # queue consumer: validate, re-encode, variants, NSFW check
    │     ├─ ranker/                    # cron: hot scores, Top 10 snapshots, Bench Wars
    │     ├─ scheduler/                 # cron every 15 min: open drops where local time = 21:00
    │     └─ notifier/                  # email + web push fan-out
    ├─ packages/
    │  ├─ db/                           # Drizzle schema, migrations, seed, RLS helpers
    │  ├─ contracts/                    # zod schemas for every API input and output
    │  ├─ auth/                         # Better Auth config, roles, domain check
    │  ├─ ranking/                      # pure scoring functions + unit tests
    │  ├─ media/                        # browser compression, R2 key builders
    │  ├─ moderation/                   # text/image checks, word lists, PII scrubber
    │  ├─ campus-data/                  # ingestion CLI: OpenAlex, ROR, Hipo, AISHE, Wikidata
    │  ├─ modules/                      # drop, mess, wordle, hostel-league, issues, qna
    │  ├─ ui/                           # shadcn components, design tokens
    │  └─ config/                       # tsconfig, eslint, tailwind preset
    ├─ infra/                           # wrangler.toml per app, R2 CORS + lifecycle JSON, Terraform
    ├─ docs/                            # ADRs, runbooks, this handoff
    └─ .github/workflows/               # typecheck, test, migrate, deploy per app
    Rules that keep it scalable
    • Module contract. Each module in packages/modules/<key></key> exports { key, configSchema, apiRoutes, components, jobs }. The campus_modules table stores enabled and a JSON config per campus (for example, the hostel list for Hostel League). Web, API and workers load modules from one registry.
    • Campus scope everywhere. Every user-content table carries campus_id. The campus-scope middleware resolves the campus from the path and checks membership before any write.
    • Contracts first. Web, admin and a later apps/mobile (Expo) import types from packages/contracts; the API validates the same schemas, so client and server cannot drift.
    • Admin is its own deploy on its own subdomain and cookie, gated twice: Cloudflare Access (staff identity) and a role check in the API. A bug in the public app cannot reach admin routes.
14. Data model
    Postgres holds the truth; every ID is a UUIDv7, which sorts by time, so feeds page by ID with no offset scans. Emails are never stored in plain text, so a leaked database cannot reveal which student wrote what.
    Table
    Key columns
    Notes
    campuses
    id, slug (unique), name, short_name, aliases[], type, parent_id, country_code, region, city, lat, lng, tz, logo_key, website, ror_id, openalex_id, wikidata_id, aishe_code, status (seeded, live, paused, hidden), member_count
    GIN trigram index on name + aliases for search; tz drives the 9 PM drop
    campus_domains
    domain (PK), campus_id, kind (student, staff, alumni), status (active, pending, blocked), source
    One campus, many domains; pending rows need admin approval
    campus_overrides
    campus_id, field, value (jsonb), editor_id, at
    Admin edits that survive re-imports
    campus_modules
    campus_id, module_key, enabled, config (jsonb)
    Per-campus feature switches and config
    users
    id, email_hmac (unique), handle (citext, unique, nullable), role, status (active, limited, shadowbanned, banned), karma, created_at
    email_hmac = HMAC-SHA256(lower(email), server pepper). The OTP goes to the address the user just typed; it is never saved
    memberships
    user_id, campus_id, method (email, id_card, vouch), kind, verified_at, expires_at, is_primary
    Re-verify yearly; graduates move to alumni
    posts
    id, campus_id, author_id, as_handle, kind (text, image, poll, drop_answer, issue, question), body, media_count, up, down, comment_count, hot, status (visible, held, removed), created_at
    Indexes: (campus_id, id DESC) and (campus_id, hot DESC), both partial WHERE status='visible'
    post_media
    id, post_id, key_base, width, height, thumbhash, bytes, status
    Variants share key_base; see section 7
    comments
    id, post_id, parent_id, author_id, body, up, down, depth, created_at
    Max depth 2 keeps threads readable on mobile
    votes
    PK (user_id, target_type, target_id), value (+1 or -1), created_at
    Counts live in Redis and are flushed to rows every minute
    reports
    id, target_type, target_id, reporter_id, reason, status, handled_by
    Auto-hide after N weighted reports
    drops
    id, campus_id (null = global), question, opens_at, closes_at, crown_comment_id
    Created by the scheduler worker
    verification_requests
    id, user_id, campus_id, method, evidence_key, status, reviewer_id
    ID-card images sit in a private bucket and are deleted on decision
    audit_log
    actor_id, action, target, before, after, ip_hash, at
    Append-only; every admin and mod action
    Aliases need no table. A thread alias is computed: HMAC(secret, user_id + post_id) picks an adjective, a noun and a number ("Blue Lantern 7"). The same person gets the same alias inside one thread and an unrelated one in the next, and nobody can link the two without the server secret.
    Module tables sit beside these, each with campus_id: mess_items and mess_ratings, wordle_results, hostel_points, issues and issue_updates, qna_questions.
15. Identity: browse free, verify once, post anonymously
    A visitor never sees a login wall. The join sheet appears only when they act, already set to the campus whose page they are on, and the action they started finishes by itself after verification. Target: under 40 seconds from tapping Post to the post being live.
    Join flow
16. Tap Post, Vote or Comment. The draft is saved to local storage first, so nothing typed is lost.
17. Type college email. The client checks the domain against campus_domains as they type and shows "IIT Delhi email" or "We don't know this domain yet".
18. Send code. An invisible Turnstile token is checked server-side, then limits apply: 3 codes per email per hour, 10 per IP per hour. A 6-digit code, valid 10 minutes, 5 tries.
19. Enter code. The account is created (email_hmac only), membership is written, and a 90-day httpOnly session cookie is set.
20. Pick a handle, or skip. 3 to 20 characters, a-z 0-9 _, reserved words and slurs blocked. Skipping means alias-only posting.
21. The saved draft posts automatically and the user lands on it.
    If the campus already uses Google Workspace (as Rishihood does), "Continue with Google" verifies in one tap by checking the token's hosted-domain claim. Today's flow keeps working.
    When there is no college email (common for Indian colleges)
    • Unknown domain: the user can propose it. It goes live after admin approval, sped up when 3 different people pass OTP on the same domain for the same campus.
    • ID card: upload to a private bucket, reviewed by a campus mod or admin, image deleted on decision.
    • Vouch: 2 verified members of that campus approve. Vouched members get tighter limits for their first 7 days.
    Badges and trust
    Badge
    How it is earned
    Shown on
    Verified, campus name
    Email OTP or Google hosted domain
    Handle posts and profile
    Verified by ID
    ID-card review
    Handle posts and profile
    Vouched
    2 member approvals
    Profile only
    Alumni
    Expired student membership or alumni domain
    Handle posts and profile
    Campus mod
    Appointed by admin
    Everywhere
    Official
    University or club account, checked by admin
    Everywhere
    Alias posts show only "Verified student", never the handle. Trust levels in the style of Discourse (0 to 3) sit underneath: new accounts get lower posting limits, images only after day 1, and no links until trust level 1. Trust rises with account age and upvotes received, and falls with upheld reports.
    Privacy promises to keep in code: no plain-text email anywhere; author IDs never sent to clients; deleting an account turns its posts into "[deleted]" or removes them, as the user chooses. India's Digital Personal Data Protection Act 2023 applies, so publish a grievance contact and keep a data-deletion path.
22. Posting pipeline: images that feel instant
    The trick that makes posting feel instant is to start uploading the moment a photo is picked, while the student is still typing the caption. Compression happens on the phone, the bytes go straight to R2 without passing through your API, and the author sees their post immediately from local previews while the server finishes the work in the background.
    Step by step
23. Pick photo. Decode with createImageBitmap(file, { imageOrientation: 'from-image' }) inside a Web Worker so the UI never stutters.
24. Compress on device. Resize to 1600 px on the long edge with OffscreenCanvas, encode WebP at quality 0.8 with convertToBlob (native and fast). Typical phone photo: 4 to 8 MB in, 200 to 400 KB out. Also compute a ThumbHash placeholder (about 25 bytes). Re-encoding through canvas drops EXIF, including GPS, which matters a lot for an anonymous app. Use jSquash (WASM, Apache-2.0) only if you later want AVIF.
25. Get an upload slot. POST /media/uploads with count, sizes and types. The API checks session, trust level and rate limit, then returns one presigned PUT URL per file, valid 10 minutes, with Content-Type and Content-Length signed in so the client cannot swap in a bigger or different file (sign with `aws4fetch`; test this once against R2, and step 5 re-checks the size anyway). Key: tmp/{uploadId}.webp.
26. Upload in the background with progress, 2 retries, and an AbortController if the user removes the photo.
27. Submit. POST /posts with body, media IDs and an idempotency key (a double-tap never makes two posts). The API checks each tmp/ object exists and matches the signed size, writes the post as processing, enqueues one media job, and returns. The client inserts the post at the top of the feed using local previews.
28. Media worker (queue consumer): reads the temp object, runs the Images binding .info() (free) to confirm format and dimensions, then writes two variants with .transform() and .output(): 1080.webp and 480.webp. It runs the image moderation check, marks post_media ready, flips the post to visible, and deletes the temp file. Usually done in under 3 seconds.
29. Clean-up. An R2 lifecycle rule deletes anything under tmp/ after 1 day, so abandoned uploads cost nothing.
    Cost of step 6: 2 transformations per image, so about $1 per 1,000 images after the free 5,000 transformations a month. To cut that to zero later, have the client upload both sizes, keep only the free .info() check on the server, and strip WebP metadata chunks in the worker.
    Bucket and key layout
    bbhub-media   (public, served at media.bbhub.app, Cache-Control: public, max-age=31536000, immutable)
    m/{yyyy}/{mm}/{mediaId}/1080.webp
    m/{yyyy}/{mm}/{mediaId}/480.webp
    logos/{campusId}/{sha8}-256.webp
    logos/{campusId}/{sha8}-64.webp
    tmp/{uploadId}.webp                 (lifecycle: delete after 1 day)

bbhub-private (never public, read only through short-lived signed URLs)
  verify/{requestId}.webp             (ID cards, deleted on decision)
  datasets/{source}/{date}/...        (raw OpenAlex, ROR, Hipo, AISHE files)
  exports/{userId}/{date}.zip         (data-export requests)
Keys never contain campus slugs or user IDs, since slugs change and user IDs would leak authorship. Media IDs are UUIDv7, every object is write-once, and nothing ever needs a cache purge except removals.
Delivery:  with the 480 and 1080 widths, ThumbHash painted first, loading="lazy" and decoding="async" on everything except the first post's image, which gets fetchpriority="high". Limits: 4 images per post, 5 MB per original before compression, no images until trust level 0 has passed day 1. Video can come later through Cloudflare Stream.
8. Feed, ranking and speed
Use a Reddit-style hot score that is fixed at vote time, so freshness comes from the timestamp built into the score rather than from a decay job that rescans every post. New posts naturally beat old ones; a post needs ten times the votes to beat one posted a "half-life" later. Feeds stay identical for every logged-out visitor, so they can be cached at the edge.
\text{hot} = \operatorname{sign}(s)\cdot\log_{10}\big(\max(|s|,1)\big) + \frac{t_{\text{created}} - t_0}{H}
Here s = weighted upvotes minus downvotes plus 0.5 per comment from distinct users, t is in seconds, and H is the half-life constant. Start with H = 45,000 s (12.5 hours) for campus feeds, as Reddit does, and H = 21,600 s (6 hours) for country and global feeds so they turn over faster. Tune H per scope from data later.
Sorts
Sort
How
Where
Hot (default)
Score above, from a Redis sorted set per scope: hot:c:{campusId}, hot:cc:{country}, hot:global, each trimmed to 1,000 IDs
Every feed
Today
Posts since local midnight in the campus time zone, ordered by hot
Campus tab; replaces the old Top 10 page
Top 10 Today
At 00:00 local, the scheduler snapshots the day's top 10 into top10_snapshots, linked at /c/{campus}/top/{date}
Campus archive and SEO
Latest
UUIDv7 order
Everywhere
Top
Net score within a window (week, month, all)
Campus and global
Global feed fairness. A campus of 40,000 should not drown a campus of 400. Before a post enters hot:global, subtract log10(active members of its campus) times a small factor, and require minimum velocity (for example, 5 votes in its first hour) plus a clean moderation result.
Vote integrity. Votes on your own posts count zero. Each vote is weighted by trust level (0.25 for new accounts up to 1.0). Many votes from one IP range or from accounts created the same day are down-weighted, and vote-ring detection runs as a nightly job later.
Speed: how a feed request stays fast
• Cache what everyone sees. First page of every campus, country and global feed: Cache-Control: s-maxage=15, stale-while-revalidate=60 at the Cloudflare edge. Post pages: s-maxage=30. Campus metadata and logos: 1 day.
• Personalise with a thin overlay. Logged-in clients load the same cached feed, then call GET /me/state?ids=... for their own votes and memberships, served from Redis in one round trip. The page stays cacheable for everyone.
• Cursor pagination only. Hot pages by (hot, id), Latest by id. Never OFFSET.
• Votes never wait on Postgres. The vote endpoint writes to Redis (counter and sorted-set score) and returns; a queue writes the vote row and a cron flushes counters every 60 seconds.
• Client. TanStack Query for caching, TanStack Virtual for long lists, prefetch the next page at 70% scroll, optimistic UI for votes and posts. A "3 new posts" pill polls the cached head ID every 30 seconds rather than holding a websocket open; only the 9 PM drop page uses a Durable Object websocket for its live countdown and vote ticker.
Targets to hold: first content under 1.2 s on a mid-range Android over 4G in India; feed API p95 under 150 ms; post visible to others under 3 s after Submit.
9. Admin app: running 32,000 campuses
One admin app serves two kinds of people: BBHub staff, who see everything, and campus mods, who see only their own campus. Every screen is a table plus a side panel, built with shadcn/ui and TanStack Table (or Refine to move faster), and every action writes to audit_log with a required reason.
Screen
What it does
Staff
Campus mod
Campuses
Search all campuses; edit fields (saved as overrides); merge duplicates; set status (seeded, live, paused, hidden), time zone, logo; toggle modules and their config
All campuses
Own campus: modules, hostel and mess lists
Domains
Approve proposed domains, block domains, see sign-ups per domain
Yes
Propose only
Imports
Run the monthly import as a dry run, review the diff (new, changed, conflicting rows), clear the fuzzy-match queue, then apply
Yes
No
Verification
ID-card and vouch queue with approve or reject; evidence deleted on decision
Yes
Own campus
Moderation
Reports sorted by weight; remove, hold, warn, mute, ban, shadowban; bulk actions; author's other content by internal number only
Yes
Own campus
Users
Find by handle, or by typing an email (hashed and matched, never listed); change role, status, trust
Yes
No
Drops
Question bank, schedule per campus or global, pick crowns when votes tie
Yes
Own campus
Growth
Unlock progress per seeded campus, daily actives, posts, report rate
Yes
Own campus
Audit log
Who did what, when, with before and after values
Yes
No
Roles: super_admin, staff, data_editor (campuses, domains, imports only), campus_mod (scoped by campus_id), user. The API enforces role and scope on every admin route; the UI hiding a button is never the protection.
Protecting anonymity from your own mods. Campus mods never see which account wrote an alias post. They act on the post; the server applies a ban to the hidden author. Only super_admin can resolve an author for a legal request, and that action is logged and needs a second admin to approve it.
Access: admin.bbhub.app sits behind Cloudflare Access (staff email allow-list), then a Better Auth session with a passkey or second factor, then the role check. Three locks, each independent.
10. Backend safety
The biggest risk for an anonymous campus app is not a hacker; it is students using it to target a named person. Anonymous campus apps have been shut down by exactly that. So safety here has two halves: hard technical controls, and content controls that hold risky posts before they spread.
Threats and defences
Threat
Defence
Fake sign-ups and bot farms
Invisible Turnstile checked server-side on OTP send and sign-up; only mapped campus domains accepted; disposable and free-mail domains blocked
OTP guessing
6 digits, 10-minute expiry, 5 tries then a 1-hour lock on that email, constant-time compare
Spam and flooding
Per-user and per-IP limits below (@upstash/ratelimit, sliding window), trust levels, duplicate-text hash check, Cloudflare WAF rate rules in front
Doxxing, harassment, naming people
Every post and comment passes the free OpenAI omni-moderation-latest check (text and images) plus a PII scrubber (phone numbers, emails, roll numbers, addresses). Flagged content is held for review, not published. Weighted reports auto-hide at a threshold
Illegal or explicit images
Same moderation call on the 480 px variant; Cloudflare's CSAM Scanning Tool turned on for the media domain; never send suspected CSAM to a third-party API
Broken access control (editing someone else's post, posting into another campus)
Every write route checks session, membership of that campus, and ownership in the API; Postgres row-level security as a second layer for the most sensitive tables
Injection and XSS
Drizzle parameterised queries; zod on every input; post text rendered as plain text or a strict Markdown subset with no raw HTML; links get rel="nofollow ugc noopener"; strict Content-Security-Policy with nonces
Session theft and CSRF
httpOnly, Secure, SameSite=Lax cookies; Better Auth origin checks; sessions revocable from settings
Malicious uploads
Signed type and size, server-side format check, re-encode, served from a separate cookie-less domain with X-Content-Type-Options: nosniff
Unmasking a poster
No stored emails, EXIF stripped, HMAC aliases, IPs kept only as a daily-rotated salted hash for abuse limits, author IDs never sent to clients
Admin account takeover
Cloudflare Access, passkeys, scoped roles, full audit log, two-admin approval to reveal an author
Data loss
Neon point-in-time restore, plus a nightly encrypted pg_dump to the private bucket; restore drill once a month
Leaked secrets
Wrangler secrets only; one R2 token per bucket with least privilege; secret scanning in CI; rotate every 90 days
Starting rate limits (tune with real data)
Action
New account (trust 0)
Trusted (trust 2+)
OTP codes
3 per email per hour, 10 per IP per hour
Same
Posts
3 per day
30 per day
Comments
20 per hour
120 per hour
Votes
100 per hour
300 per hour
Images
0 on day 1, then 8 per day
60 per day
Reports
10 per day
50 per day
Legal groundwork before scaling in India: BBHub becomes an intermediary under India's IT Rules 2021 and handles personal data under the DPDP Act 2023. Appoint a grievance officer, publish terms and a takedown process, keep the takedown workflow in the admin app, and have a lawyer check retention periods and response deadlines before launch.
11. Open-source repos and agent skills to use
Every repo below was checked to exist on 2 Dec 2026. Libraries go straight into the build; the large community apps are for reading how they solved ranking, trust and moderation. Lemmy and Mastodon are AGPL and Discourse is GPL, so take ideas from them, not code, unless BBHub is open-sourced under a compatible licence.
Libraries to build on
Repo
Use it for
better-auth/better-auth
Email OTP, username, admin roles, sessions
honojs/hono
The API on Workers, with typed RPC clients
drizzle-team/drizzle-orm
Schema, migrations, typed queries
opennextjs/opennextjs-cloudflare
Running the Next.js app on Workers
upstash/ratelimit-js
Sliding-window rate limits from Workers
mhart/aws4fetch
Signing R2 presigned URLs with extra signed headers
evanw/thumbhash
Tiny image placeholders
jamsinclair/jSquash
WASM AVIF/WebP encoders if canvas is not enough
remusao/tldts
Registrable-domain parsing for college emails
disposable-email-domains/disposable-email-domains
Blocklist for throwaway email domains
Hipo/university-domains-list
University email domains (MIT)
ourresearch/openalex-guts
How OpenAlex models institutions, if import edge cases need it
TanStack/virtual
Smooth long feeds on low-end phones
refinedev/refine
Faster admin CRUD screens
t3-oss/create-t3-turbo
Reference Turborepo layout with shared packages and an Expo app
Apps to study
Repo
What to learn
LemmyNet/lemmy
Hot and Active ranking with log scores and gravity; community-scoped moderation (the closest analogue to campus-scoped feeds)
discourse/discourse
Trust levels, flag weighting, rate limits by trust, review queue design
bluesky-social/social-app
A fast React Native and web feed client: virtualised lists, optimistic posting, image composer
mastodon/mastodon
Media processing pipeline, report handling, admin moderation tools
openai/moderation-api-release
Moderation categories and evaluation data for tuning thresholds
Agent skills for building it with Claude Code
• cloudflare/skills: Workers, R2, Queues, Hyperdrive, Wrangler conventions. Install with /plugin marketplace add cloudflare/skills.
• better-auth/skills: Better Auth setup and best practices. Install with npx skills add better-auth/skills.
• vercel-labs/agent-skills: React and Next.js performance rules.
• anthropics/skills: frontend-design and other general skills.
Put this handoff in docs/HANDOFF.md and a short CLAUDE.md at the repo root that points to it, so every coding session starts from the same decisions.
12. Roadmap and open questions
Ship in four phases of about 12 weeks in total at a solo-developer pace, and do not start a phase until the previous gate's numbers are met. The durations are estimates to adjust once Phase 0 shows real velocity.
Each gate is a number you can check from logs or the admin Growth screen, not a feeling that the phase is done.
Open questions to settle before Phase 1
[ ] Unlock threshold: is 10 verified students the right number to turn a seeded campus live, or should it scale with campus size?
[ ] Migration: what does today's bbhub.app store, and how do current Rishihood accounts and posts map onto the new users, memberships and posts tables?
[ ] Name: does "BackBencher Hub" work worldwide, or only as the India brand?
[ ] Staff and faculty: allowed in at all, and if so, can they post anonymously?
[ ] Indexing: should anonymous posts be searchable on Google, or only campus pages and Q&A answers?
[ ] Legal: who is the grievance officer, and which lawyer reviews terms and retention before launch?
Sources
Counts for OpenAlex and Hipo were pulled live on 2 Dec 2026; prices are Cloudflare list prices on that date.
• OpenAlex: list institutions API and institution fields
• Hipo university-domains-list
• ROR data dump on Zenodo
• AISHE 2023-24 institution counts and AISHE college directory on AIKosh
• logo.dev Clearbit migration notes
• Cloudflare R2 pricing, Images pricing, Images binding, R2 presigned URLs
• Cloudflare Turnstile server-side validation
• Better Auth email OTP plugin
• OpenAI moderation guide
• Upstash ratelimit
• Ranking: How Hacker News ranking works, How Reddit ranking works, Lemmy ranking notes
• Current bbhub.app (fetched 2 Dec 2026) for today's features
