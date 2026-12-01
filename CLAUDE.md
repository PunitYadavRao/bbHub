# CLAUDE.md — BBHub Global Monorepo

Start here before writing any code. Read [`docs/HANDOFF.md`](docs/HANDOFF.md) for the complete architecture, data model, security rules, and roadmap.

## Commands

- `pnpm dev:all` — Start Docker services (Postgres, Redis, Mailpit), run DB migrations + seed, free conflicting ports, and launch all apps & workers in parallel via Turborepo.
- `pnpm dev` — Free dev ports and run all apps/workers via Turborepo.
- `pnpm ports:free` — Stop conflicting Docker containers / Homebrew Postgres & Redis / stray processes on BBHub ports.
- `pnpm check` — Run format check, architectural boundary check (`dependency-cruiser`), lint (`oxlint`), typecheck (`tsc`), and unit tests (`vitest`).
- `pnpm pre-commit` / `pnpm pre-push` — Git hooks installed automatically by `pnpm prepare`.
- `pnpm verify` — Full verification including package build, export-surface check, and secret scan.

## Architecture Invariants

1. **Read is free, write is verified**: Every feed, campus page, leaderboard, and Q&A page renders publicly without login. Auth is requested only when acting (Post, Vote, Comment, Report).
2. **No plaintext emails anywhere in Postgres**: Compute `email_hmac = HMAC-SHA256(lower(email), EMAIL_HMAC_PEPPER)` in memory; never persist raw email addresses.
3. **Author privacy**: Public API responses never return `authorId` or `emailHmac`. Alias posts compute `HMAC(secret, userId + postId)` per thread.
4. **Campus scope everywhere**: Every content table has `campus_id`. Enforce campus membership & role checks in the Hono API (`apps/api`) AND Postgres RLS (`packages/db`).
5. **Module contract**: Every campus feature lives in `packages/modules` and is toggled per campus via `campus_modules`.
6. **UI Rules**: Use `react-icons` for UI icons (alongside BBHub's custom SVG brand marks) and never use colored box-shadows on buttons.
