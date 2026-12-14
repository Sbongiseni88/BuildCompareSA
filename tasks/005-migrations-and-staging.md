# 005: Every database change is a versioned migration that runs on staging first
status: todo
owner: implementer
branch: chore/005-migrations-staging
depends-on: 001

## Why
Decisions L-07, L-11, L-14: full price-DB migration with autonomous production deploys is only safe with
versioned migrations and a staging project. Today schema lives in loose `.sql` files.

## Acceptance (observable behaviour)
- [ ] Supabase CLI set up; `supabase/migrations/` has a baseline migration matching the **current production schema** (pulled from prod, not hand-copied from old .sql files). Loose `.sql` files removed once captured.
- [ ] Founder has created a free staging project (ask in-session when ready); baseline applied there.
- [ ] Documented, scripted flow: migrate staging → run checks → backup prod → migrate prod.
- [ ] CI runs `tsc`, `jest`, `eslint src/`, `build` on every PR.
- [ ] Vercel: preview deploys point at staging Supabase; production at prod.
- [ ] `docs/ARCHITECTURE.md` and `CLAUDE.md` describe the flow.

## Proven on real data
- [ ] A no-op test migration goes staging → prod with a backup taken, and is visible in both projects' migration history.

## Notes / log
- 2026-12-14 PM: prod Supabase (free tier) was found **paused** for inactivity on 2026-12-14 (NXDOMAIN until the founder restored it). Right after resume, signup failed twice (CORS, then GoTrue 500 "Database error finding user") before working ~45 s later. Plan for this: document keeping the demo project awake (or note the plan limit) and give staging the same caveat.
