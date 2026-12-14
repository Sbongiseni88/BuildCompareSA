# 001: Pending work is reviewed, committed in logical commits and merged
status: done
owner: pm
branch: chore/001-commit-pending-work
depends-on: none

## Why
35 modified files plus new files (the API auth gate `src/lib/api-auth.ts`, `ttl-cache.ts`, 2 SQL files, the CI
workflow moved to the git root) exist only on the founder's laptop since 23 Jun 2026. Nothing else should start
on top of uncommitted work (decision L-04).

## Acceptance (observable behaviour)
- [x] Every pending change was read and is in a commit grouped by purpose (e.g. auth gate, CI move, UI, SQL); none silently dropped.
- [x] No secrets, `.playwright-mcp/`, `login-page.png` or other junk committed (`.gitignore` updated if needed).
- [x] `.agent/PROJECT_BOARD.md` and `PROJECT_CONTEXT.md` edits may be committed as-is: task 002 deletes them.
- [x] `tsc`, `jest`, `eslint src/`, `build` pass on the branch; CI runs from the root `.github/workflows/ci.yml`.
- [x] Reviewer pays special attention to `requireUser()` on all 7 API routes and the RLS changes in `supabase/policies.sql`.
- [x] PR merged to `main`.

## Proven on real data
- [x] Running app: a logged-out request to each `/api/*` route returns 401; a logged-in user can still run a BoQ.
  - **Proven 2026-12-14 (Tester round 2) on the PRODUCTION Supabase project `mdmrpcjkcuuybxpshgsi`** (restored by the
    founder after being paused) **from a local build (`next build` + `next start -p 3000`, only `.env.local`, HEAD `2204b3a`)
    with a SYNTHETIC BoQ**, because the real SAPS Welkom BoQ is not in the repo. Real-BoQ / deployed-app proof happens in
    later tasks. Logged out: all 7 handlers 401 `no_valid_session`. Logged in (prod account
    `e2e+1797262982@buildcompare.test`): signup -> dashboard; Price Search Hub > Upload BoQ with a 9-line .xlsx
    (`Item No/Description/Unit/Qty`: 1 Preliminaries line + excavation, concrete, bricks, cement, rebar, roofing, plaster,
    sewer pipe) -> `POST /api/analyze` 200 (`mode: direct-parse`, 9 materials), `POST /api/prices/boq-batch` 200; all 9
    lines rendered, no app errors (only console error: geolocation denied). Authenticated `GET /api/prices/compare?q=cement`
    200; `GET /api/estimate` (no q) 400 validation, i.e. past the auth gate. Secondary evidence: identical results earlier
    on a throwaway local Supabase stack (Docker, 6 repo SQL files) at HEAD `2fd226b`, account `e2e+1797262731@buildcompare.test`.
    See round-2 log for findings (quantity bug, fabricated prices).
  - 2026-12-14 Tester, on HEAD `4aa8c16` via `next start` with local `.env.local`:
    **Logged-out half PROVEN.** No cookie: `POST /api/analyze` (JSON and multipart .xlsx), `POST /api/boq/process`,
    `GET /api/estimate`, `POST /api/prices/boq-batch`, `GET /api/prices/compare?q=cement`, `GET /api/prices/live?q=cement`,
    `POST /api/v1/estimator/boq` all return 401 `{"error":"Authentication required.","reason":"no_valid_session"}`;
    a forged `sb-*-auth-token` cookie also gives 401. Unexported methods give 405. Logged-out `/` -> 307 `/login?next=%2F`.
    Public by design: `GET /auth/callback` (OAuth/email code exchange must run before a session exists; with no code it
    307s to `/auth/auth-code-error`).
    **Logged-in half NOT PROVEN (blocked):** the Supabase project in `.env.local` (`mdmrpcjkcuuybxpshgsi.supabase.co`)
    returns NXDOMAIN (also via 1.1.1.1), so signup fails in the browser with "Failed to fetch". Both production
    deploys (buildcomparer / buildcomparre `.vercel.app`) ship the same project ref, so prod login is down too.
    PR preview deploys sit behind Vercel SSO. No BoQ sample exists in the repo (real SAPS Welkom BoQ not added yet);
    prepared a synthetic 8-line `Item No/Description/Unit/Qty` .xlsx (shape of `boq-engine.test.ts`) but could not run it.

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
- 2026-12-14 Implementer: review fixes pushed; ready for re-review.
  1. CI `4613310`: build uses placeholder public Supabase values (only `NEXT_PUBLIC_SUPABASE_URL`/`_ANON_KEY` are read at build); scraper job removed (L-09); `npm audit` is `continue-on-error` until 003.
  2. Open redirect `2fd62d4`: new pure `src/lib/safe-redirect.ts` `resolveSafeNextPath(raw, origin)` parses with `new URL()` and accepts only same-origin (also checked once percent-decoded); login uses it. 13 tests in `safe-redirect.test.ts` (`/\evil.com`, `/%09/evil.com`, `/<TAB>/evil.com`, `//evil.com`, `https://evil.com`, `@evil.com`, `javascript:`, `/%2F/evil.com`, empty/null/undefined, `/dashboard?x=1` allowed).
  3. Budget alert `155d32e`: per-row plain `insert`, `23505` treated as success; dedupe is the partial index `notifications_unread_user_title_idx` (user_id, title) WHERE read = false. SQL comment updated.
  4. `recalc_project_spend` `5f08a91`: `REVOKE EXECUTE ON FUNCTION public.recalc_project_spend(UUID) FROM PUBLIC, anon, authenticated`; comment notes it is only called from the trigger function and the backfill (both as owner). Not applied to any DB yet (005).
  5. Revert `f052501` of `adbaadf`: drift test back to 3 rows (33.33 x 3); passes.
  Checks: tsc 0 errors · jest 316/316 (17 suites) · eslint 0 errors / 56 warnings · `next build` passes with placeholder env. CI run 49301681439: Frontend pass (audit step still fails underneath, non-blocking), Vercel previews pass.
  Not touched: item 6 (note only), auth/callback `next` (003).
- 2026-12-14 Reviewer (re-review): **CHANGES-REQUESTED** (1 blocker). Items 1, 3, 4, 5 verified fixed in code.
  Item 2 is NOT fixed:
  1. BLOCKER open redirect still open, `src/lib/safe-redirect.ts:29`: it returns the parser-*normalized*
     `pathname`, and dot-segment removal can turn a same-origin input into a path starting with `//`.
     `/.//evil.com`, `/..//evil.com`, `/x/..//evil.com`, `/%2e%2e//evil.com`, `/x/.%2e//evil.com`, `/../\evil.com`,
     `/x/..\\evil.com` all return `//evil.com`, which `router.push` (login/page.tsx:69,84) resolves to
     `https://evil.com/`. Fix: reject (fall back) when the result starts with `//` or `/\`, or re-check the returned
     string with `sameOriginUrl`; add those 7 inputs to `safe-redirect.test.ts`.
  Non-blockers: (a) `Dashboard.tsx:103` comment still says "one SELECT + one INSERT" (now one insert per row).
  (b) Law 2 watch, `PriceSearchHub.tsx:663-697` new "Grand Bid Estimate" headline sums `pgService.totalZar`
  (hardcoded rate book `src/lib/pg-services.ts:33+`) and silently omits unpriced lines; component dies in 004,
  but `pg-services.ts` rate book is not in any task's delete list: PM add it to 003/004.
  (c) Pre-existing Law 1 path kept: `batch-price-resolver.ts` `batchAIEstimate` prompt asks the LLM for ZAR (003 covers).
  (d) Dead code: `finaliseMatrix` (`retail-matrix.ts:232`) has no caller; `cheapestQuote` (:99) only used by tests;
  "UNWIRED" handlers kept with eslint-disable (PriceSearchHub.tsx:74,79,596, VisualSearch.tsx:109,
  OnboardingTour.tsx:70), all removed by 004. (e) `scrape-query-normalize.ts:98` strips `,` before the `12,5`
  decimal pattern at :49 can match, so `12,5kg` becomes `12 5kg` (scraper path, retired).
  (f) PR also carries 2 commits that are on local `main` but not `origin/main` (84775f1, 005a369); reviewed.
  Auth: all 7 `/api/*` handlers call `requireUser()` first. RLS on notifications INSERT/DELETE pinned to `auth.uid()`. OK.
- 2026-12-14 Tester: **FAIL** on HEAD `4aa8c16`. Test account: `e2e+1797256596@buildcompare.test` (signup did not
  complete, so it likely does not exist in any DB).
  Checks: tsc 0 errors · jest 316/316 (17 suites) · eslint 0 errors / 56 warnings · `next build` passes (fails only
  inside the agent sandbox on next/font fetch; passes unsandboxed; Next warns the workspace root is inferred from a
  stray `~/package-lock.json`) · `gh pr checks 1` all green (Frontend + 2 Vercel previews).
  1. BLOCKER (confirms Reviewer re-review item 1): committed `resolveSafeNextPath` returns `//evil.com` for `/.//evil.com`,
     `/..//evil.com`, `/x/..//evil.com`, `/%2e%2e//evil.com` (run directly on `git show HEAD:` source). `/\evil.com` and
     `//evil.com` correctly give `/`. The uncommitted working-tree `safe-redirect.ts` (someone's in-progress fix) returns `/`
     for all of them: commit it with tests, then re-test. In-app redirect after login could not be exercised (no auth backend).
  2. BLOCKER for "Proven on real data" (environment, not code): Supabase project `mdmrpcjkcuuybxpshgsi` is NXDOMAIN, so no
     user can sign up or log in locally or in prod. Founder must check the Supabase dashboard (paused vs deleted is
     unverified) or point `.env.local` + Vercel env at a live project, then Tester re-runs the logged-in BoQ flow.
  Evidence (screenshots, scratchpad): `/private/tmp/claude-501/-Users-sibongisenidubazane-BuildCompareSA-buildcompare-sa/333275ed-158e-4c50-855e-5bd8ce2e24f3/scratchpad/001-evidence/`
  (01 signup failed-to-fetch, 02 logged-out `/` -> login, 03/04 login with `next=/%5Cevil.com` and `next=//evil.com`).
- 2026-12-14 Tester (round 2): **PASS** on HEAD `2204b3a` (includes `0005063` dot-segment fix and `2204b3a` decode-idempotence
  fix). Logged-in half proven against the **production Supabase project** (local build, real backend) with a synthetic BoQ.
  Prod test account: `e2e+1797262982@buildcompare.test` (local-stack account, secondary: `e2e+1797262731@buildcompare.test`).
  Checks (HEAD `2204b3a`, only `.env.local`): tsc 0 errors · jest 333/333 (17 suites) · eslint 0 errors / 56 warnings ·
  `next build` passes (run unsandboxed: known next/font fetch issue). Earlier the same at `2fd226b` with local env: jest 325/325.
  `rm -rf .next` was blocked by the permission system; `next build` cleans and rewrites `.next` itself, and the client bundle
  was checked to contain `supabase.co` and not `127.0.0.1:54321`.
  1. Logged out: all 7 exported handlers (`POST analyze`, `POST boq/process`, `GET estimate`, `POST prices/boq-batch`,
     `GET prices/compare`, `GET prices/live`, `POST v1/estimator/boq`) -> 401 `no_valid_session`; logged-out `/` -> `/login?next=%2F`.
  2. Logged in: signup -> dashboard, BoQ parsed and displayed, authenticated `/api` calls 200 (see "Proven on real data").
  3. Redirect after a real prod login (`/auth/v1/token` 200 each time): `next=/.//evil.com`, `/%5Cevil.com`, `//evil.com`,
     `/..//evil.com`, `/%252F%252Fevil.com` all end on `http://127.0.0.1:3000/`; `next=/` -> `/`; `next=/auth/auth-code-error`
     -> that page, so `next` is honoured for same-origin paths (`/` is the only protected app page; there is no `/dashboard`).
  4. SQL (local stack only; not applied to prod yet, task 005): `set role authenticated; select public.recalc_project_spend(...)`
     -> `ERROR: permission denied for function recalc_project_spend`; same as `anon`; PostgREST `POST /rest/v1/rpc/recalc_project_spend`
     with the anon key -> 401 `42501`. `proacl` = `{postgres=X/postgres,service_role=X/postgres}`.
  Findings, not blocking 001 (PM: please create tasks):
  a. **NEW BUG, pre-existing (not on this branch's diff): wrong BoQ quantities.** `boq-engine.ts:246` `QTY_ALIASES` contains
     `'no'`, and `:273` takes the first header that matches, so the header `Item No` becomes the qty column. `/api/analyze`
     returned `quantity` 1.1, 1.2, 2.1, 3.1, 3.2, 4.1, 5.1, 6.1 (the item refs) instead of Qty 24, 12.5, 85, 60, 0.8, 110,
     170, 36. Any BoQ with an `Item No` column left of `Qty` is mis-quantified. Same code on `origin/main`. `boq-engine.test.ts`
     uses an `Item No` header but does not assert quantities.
  b. Law 2 (known, task 003): the only rand figure in "Grand Bid Estimate" is R 3 500,00, the P&G "Site office (container)
     rental" rate from the hardcoded `pg-services.ts` rate book; the 8 material lines show "≈ R … (indicative)" single estimates
     (e.g. clay bricks "≈ R 7,25 / m2", which is a per-brick price, labelled per m2) and are left out of the total. Retail
     matrix is N/A for all 5 stores on every line (honest). The dashboard `MarketTicker.tsx` shows hardcoded prices
     (Cement 42.5N R109.50, Y12 R115.00, ...) with % moves: fabricated.
  c. Classification: excavation and plaster tagged `Concrete`; IBR roof sheeting tagged category `paint` / `Finishes`.
  d. Prod auth was flaky right after the unpause: first signup attempt failed CORS (no ACAO header), second got GoTrue 500
     `{"code":"unexpected_failure","message":"Database error finding user"}` (sb-request-id `01a27539-9a0e-7ea7-ac33-5af0cbc6ca88`),
     third (about 45 s later) 200. Every later call was fine. Likely the DB warming up after resume (unverified); watch it.
  e. Minor: `/images/pattern.svg` 404; manifest icon `logo.png` size mismatch warning.
  Evidence: `.../scratchpad/001-evidence/` files `r2-p01..p10-*` (prod: signup, dashboard, BoQ parsed, 7 redirect cases),
  `r2-01..08-*` (local stack), `r2-synthetic-boq.xlsx` (the BoQ used). Server stopped. Not committed.
- 2026-12-14 PM: review rounds 2-3 by fresh Reviewers. Round 2 found a dot-segment bypass (`/.//evil.com` → `//evil.com`),
  fixed in `0005063` (+ comment fix `2fd226b`). Round 3 found the fix not idempotent under one decode
  (`/x/../%2F/evil.com` → `/%2F/evil.com`), fixed in `2204b3a` (output-side validate + fixed point + non-string guard).
  Final Reviewer verdict on `2204b3a`: **APPROVE** (3.3M Node + 300k Chromium fuzz inputs, 0 off-origin / unstable / decoded-off-origin;
  25 legit paths unchanged; 5 MB input in 54 ms). Non-blocking: only one decode is checked (documented contract).
  Tester findings routed: (a) Item No read as Qty + (c) miscategorised lines → 006 acceptance; (b) P&G rate book → 003,
  MarketTicker → 004 (already on its delete list); (d) post-unpause auth flakiness → 005 note; (e) pattern.svg 404 → 004.
  Merged PR #1 with a merge commit (keeps the logical commits).

