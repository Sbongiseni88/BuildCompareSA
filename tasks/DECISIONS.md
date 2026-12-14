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
