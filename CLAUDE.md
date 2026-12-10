# CLAUDE.md — BBHub Global Monorepo

BBHub (bbhub.app) is an anonymous, text-only campus forum, starting with Rishihood University.
Start here before writing any code. Read [`docs/handoff.md`](docs/handoff.md) for the full architecture, data model, security rules, and roadmap.

## Stack

- **Monorepo**: pnpm 12 workspaces + Turborepo. Node >= 22.
- **Apps**
  - `apps/web` — public site, Next.js 16 (App Router, `src/app`, `proxy.ts` instead of `middleware.ts`). Deployed on Vercel (`apps/web/vercel.json`, region `sin1`).
  - `apps/api` — Hono API (`src/routes/*`). Deployed on Vercel from compiled output (`apps/api/vercel.json`); `src/worker.ts` is the Cloudflare Workers entry.
  - `apps/admin` — staff dashboard, Next.js 16, port 3001, its own deploy (planned at admin.bbhub.app behind Cloudflare Access).
  - `apps/workers/*` — media, notifier, ranker, scheduler.
- **Database**: PostgreSQL on Neon. Drizzle ORM (`packages/db/src/schema/index.ts`). Hand-written SQL migrations in `packages/db/src/migrations/NNNN_name.sql`, applied in order by `packages/db/scripts/migrate.mjs`, which tracks them in `_bbhub_migrations`.
- **Auth**: Google sign-in only (`apps/web/src/app/api/auth/callback/google`), college-email domain check, custom session cookie `bbhub_session` (token hashed in `sessions`). `apps/api/src/lib/middleware.ts` loads the actor (`role`, `status`) from the DB on every request.
- **Moderation**: `packages/moderation` (PII scrubber, word lists, optional OpenAI omni-moderation).
- **Config/contracts**: `packages/config` (roles, statuses, trust levels, thresholds) and `packages/contracts` (zod schemas shared by API and UI).
- **UI**: Tailwind 4, `react-icons`, shared bits in `packages/ui`.

## Commands

- `pnpm dev:all` — Start Docker services (Postgres, Redis, Mailpit), migrate + seed, free ports, run all apps & workers.
- `pnpm dev` — Free dev ports and run all apps/workers via Turborepo.
- `pnpm ports:free` — Stop conflicting containers / Homebrew Postgres & Redis / stray processes on BBHub ports.
- `pnpm lint` — oxlint. `pnpm typecheck` — tsc across the workspace. `pnpm test` — vitest across the workspace.
- `pnpm format` / `pnpm format:check` — oxfmt.
- `pnpm check` — format check, boundaries (dependency-cruiser), lint, typecheck, tests.
- `pnpm verify` — `check` + build + export-surface check + secret scan.
- `pnpm db:migrate` — apply pending SQL migrations to `$DATABASE_URL`. **Always set `DATABASE_URL` explicitly on the command line** (dotenv does not override it), and never point it at the Neon production branch.
- `pnpm db:rls-check` — verify RLS policies.
- Single package: `pnpm --filter @bbhub/api test`, `pnpm --filter @bbhub/admin typecheck`, etc.

## Already built — do not replace or redesign

Read these freely and add hooks (e.g. a Report button), but do not change how they work or look unless asked:

- Rishihood Google sign-in with college-email verification (email used once; public posts carry a one-way anonymous token).
- Per-thread fresh aliases in comments.
- The 9 PM Daily Drop, its countdown, and King/Queen of the Day.
- Top 10 Today; hot / today / top feed tabs.
- Mess Menu Ratings, Campus Wordle, Hostel League, Facilities Issue Board, Campuses and Bench Wars.
- The landing page (`apps/web/src/app/page.tsx`, `apps/web/src/components/landing/`).
- Guidelines, Privacy, Terms, Contact and Grievance pages.

## Rules that must never break

1. **Anonymity**: never send a real user identity or author id to non-admin clients. Public responses never contain `authorId`, `reporterId`, `emailHmac` or user ids of other people. Only server-side admin code may resolve an author.
2. **Admin checks run on the server**: through the single `requireAdmin()` middleware in `apps/api`, which checks the role stored in the database. Hiding UI is not security.
3. **No new infrastructure**: use the existing auth, Drizzle schema, and SQL migration runner. No Clerk, no Supabase, no Prisma, no new migration tool.
4. **Secrets**: never read or print `.env` files.
5. **Migrations**: never run migrations against the Neon main/production branch. Use a Neon dev branch and hand the production commands to the owner.
6. **Third-party code**: copy only the components needed from reference repos (`refs/`, git-ignored) and keep their licence notices in `THIRD_PARTY_NOTICES.md`.
7. **Look**: match BBHub's brand — one red `#E8262B`, black/white, current fonts (Pixelify for the wordmark). Use `react-icons`; never put coloured box-shadows on buttons.
8. **No plaintext emails in Postgres**: accounts are keyed by `email_hmac = HMAC-SHA256(lower(email), EMAIL_HMAC_PEPPER)`. The email itself lives only in `user_emails`, AES-256-GCM encrypted with `EMAIL_ENCRYPTION_KEY` (`encryptEmail` in `@bbhub/auth`), readable only through `requireAdmin("identity")` (super_admin) routes, and every read writes an `identity.*` row to `audit_log`.
9. **Campus scope everywhere**: every content table has `campus_id`; enforce membership and role in the API and in Postgres RLS.
10. **Read is free, write is verified**: feeds and pages render without login; sign-in is asked for only to act (post, vote, comment, report).
11. **Module contract**: campus features live in `packages/modules` and are toggled per campus via `campus_modules`.
