# 001: Pending work is reviewed, committed in logical commits and merged
status: in-progress
owner: implementer
branch: chore/001-commit-pending-work
depends-on: none

## Why
35 modified files plus new files (the API auth gate `src/lib/api-auth.ts`, `ttl-cache.ts`, 2 SQL files, the CI
workflow moved to the git root) exist only on the founder's laptop since 23 Jun 2026. Nothing else should start
on top of uncommitted work (decision L-04).

## Acceptance (observable behaviour)
- [ ] Every pending change was read and is in a commit grouped by purpose (e.g. auth gate, CI move, UI, SQL); none silently dropped.
- [ ] No secrets, `.playwright-mcp/`, `login-page.png` or other junk committed (`.gitignore` updated if needed).
- [ ] `.agent/PROJECT_BOARD.md` and `PROJECT_CONTEXT.md` edits may be committed as-is: task 002 deletes them.
- [ ] `tsc`, `jest`, `eslint src/`, `build` pass on the branch; CI runs from the root `.github/workflows/ci.yml`.
- [ ] Reviewer pays special attention to `requireUser()` on all 7 API routes and the RLS changes in `supabase/policies.sql`.
- [ ] PR merged to `main`.

## Proven on real data
- [ ] Running app: a logged-out request to each `/api/*` route returns 401; a logged-in user can still run a BoQ.

## Notes / log
- 2026-12-14 (PM): branch `chore/001-commit-pending-work`, 11 local commits. Read the full diff first; nothing dropped.
  Checks on the branch: tsc 0 errors · jest 303/303 (16 suites) · eslint 0 errors / 56 warnings · `next build` passes.
  Reviewer: (1) `adbaadf` adds a 4th row to the P&G "rounding drift" test so 100 now divides evenly and the test no
  longer tests drift: likely revert. (2) The stale `buildcompare-sa/.github/workflows/ci.yml` deletion landed in
  `452e088` (gitignore commit) instead of the ci commit `7392084`. (3) New CI `npm audit --audit-level=high` will fail
  until task 003 upgrades Next (critical advisory). (4) `project_spend.sql` / `notifications_dedupe.sql` / `policies.sql`
  are not yet applied anywhere tracked: 005 must capture what prod actually has.
  PR: https://github.com/Sbongiseni88/BuildCompareSA/pull/1 (opened 2026-12-14). Next: Reviewer, then Tester.
- 2026-12-14 Reviewer: **CHANGES-REQUESTED**. To fix on this branch, then re-review:
  1. BLOCKER CI: build step needs `NEXT_PUBLIC_SUPABASE_ANON_KEY` (secret missing) → use placeholder public values in CI; scraper job fails (`httpx` not installed) → drop the job (scraper retired, L-09); audit step → `continue-on-error` until 003.
  2. BLOCKER open redirect in `login/page.tsx` `resolveNextPath`: `/\evil.com` and `/%09/evil.com` pass → parse with `new URL(raw, origin)` and require same origin; add a test.
  3. Dashboard budget-alert `upsert(onConflict 'user_id,title')` can't target the partial unique index (42P10) → plain insert, treat 23505 as success.
  4. `recalc_project_spend` SECURITY DEFINER is callable via RPC by anyone → `REVOKE EXECUTE ... FROM PUBLIC, anon, authenticated`.
  5. Revert `adbaadf` (4th row removes rounding drift from the test).
  6. Low: `/api/prices/compare` on the 10/min band drops results for >10-item searches (PriceSearchHub, deleted in 004) → note only.
  Deferred to 003: `auth/callback/route.ts` unvalidated `next` (`next=@evil.com`).
