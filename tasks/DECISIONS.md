# Decision log

Locked founder decisions (L-01 to L-31) live in `.claude/skills/buildcompare-owner/references/decisions.md`.
This file logs day-to-day decisions Claude makes alone, and holds open questions for the founder.

## Open (ask the founder at the start of the next session)
_(none)_

## Log
| Date | Decision | Why |
|---|---|---|
| 2026-12-14 | Split v1 into 16 tasks: 5 foundation (001-005), 10 vertical slices (006-015), 1 acceptance run (016) | Foundation first so feature agents work on clean, secure, documented code. |
| 2026-12-14 | Fix the Law 1/2 violation in `/api/estimate` in 003, ahead of any feature work | Sev-1 by the skill's rules; it is live and reachable by any logged-in user. |
| 2026-12-14 | 014 (drop `price_cache`) comes after 010, not first | Full migration (L-07) is safer once the new store already serves the priced view: nothing goes dark mid-way. |
| 2026-12-14 | Monorepo shape (founder delegated, L-32): apps/web + packages/core + packages/db (+ packages/ui only if needed) + infra/; backend logic in framework-free `core`, still deployed inside Next on Vercel | Separates logic from the framework with no new hosting cost; a standalone API server can be added later without moving logic again. |
| 2026-12-14 | Monorepo tooling: npm workspaces + Turborepo, not pnpm/Nx | Keeps the existing npm lockfile, smallest change, first-class on Vercel. |
| 2026-12-14 | Monorepo is task 017, run after 004 and before 005 | Less dead code to move; migrations are created directly in packages/db. |
| 2026-12-14 | Tester signs up its own throwaway account through the app's signup page (founder: no email confirmation needed); no test creds in .env.local | Founder instruction. Accounts use `e2e+<timestamp>@buildcompare.test`-style emails so they can be found and deleted later; until 005 adds staging they land in the production Supabase project. |
| 2026-12-14 | `xlsx` (old BCSA-61): keep SheetJS 0.20.3 from the CDN, no replacement | GitHub advisory DB for `xlsx`: CVE-2024-22363 ReDoS (< 0.20.2), CVE-2023-30533 prototype pollution (< 0.19.3), CVE-2021-32012/13/14 DoS (< 0.17.0). 0.20.3 is outside every range. The BCSA-61 note was about the npm-registry `xlsx@0.18.5`, which SheetJS stopped patching; `npm audit` cannot see the CDN tarball, so re-check this list on each SheetJS bump. |
| 2026-12-14 | Next.js 16.2.12 -> 16.4.6 (not 16.5.x); `eslint-config-next` stays 16.2.12 | 16.4.6 is the oldest release past the critical range (<= 16.4.4) and a month old; smallest jump. `eslint-config-next` 16.4.6 adds react-hooks rules that raise 11 errors in existing components (AccountProfile, PriceSearchHub, ...); it is dev-only with no advisory. Bump it after 004. |
| 2026-12-14 | 003 also removed the sa-market-knowledge "indicative estimate", its knowledge-table labour figure and the `DEMO_ESTIMATED_PRICES` per-store spread from `/api/prices/boq-batch` and `/api/prices/compare` | All three synthesise a ZAR value from a reference table or seeded jitter: Law 2 (and the skill bans demo-price flags in v1). Lines with no real price are now `awaiting-quote` N/A. |
| 2026-12-14 | Kept `spreadPgBalance` (P&G percentage spread) after removing the P&G rate book | It only spreads a caller-supplied balance and returns zero when given zero; it invents nothing. It has no production caller yet. |
| 2026-12-14 | Run 003 before 002 (order now 003, 002, 004, 017, 005) | Founder instruction; 003 removes a live Sev-1 law violation, so it goes first. |
| 2026-12-14 | Add the `pg-services.ts` "virtualized" ZAR rate book to 003's removal scope | It is live via `/api/prices/boq-batch` → `batch-price-resolver.ts` `estimatePgService`: prices from a reference table break Law 2. |
| 2026-12-14 | Testers prove logged-in flows against a throwaway local Supabase stack (Docker, `supabase start` in the session scratchpad, repo SQL applied) until the cloud project is back or 005's staging exists | Production Supabase is NXDOMAIN (see Open); this keeps the loop moving without touching prod and without creating paid resources. |
| 2026-12-14 | Closed: prod Supabase had been **paused** (free-tier inactivity); founder restored it the same day, verified via DNS + `/auth/v1/health`. Signed-in checks go back to the real project; the local stack is kept only for SQL not yet applied to prod (until 005) | Real backend is better proof. 005 should note that a free project pauses when idle and that the demo needs it awake. |
