# Locked decisions (founder interview, 2026-12-14)

Each was put to the founder as a multiple-choice question. To change one, ask the founder again.
New day-to-day technical decisions go in `tasks/DECISIONS.md`, not here.

| # | Area | Decision | Why / notes |
|---|---|---|---|
| L-01 | v1 target | **Demo-ready**, no fixed date | Prove the core before charging. Billing (pay-per-BoQ, subscriptions) is out of v1. |
| L-02 | Price source | **Supplier quotes first**; scraping retired for v1 | Quotes are accurate for B2B construction and avoid website terms-of-service risk. Resolves old DEC-2. |
| L-03 | Ownership | **Near-full autonomy** for Claude | Founder co-decides product, not technical choices. |
| L-04 | Uncommitted work | Review the 35 uncommitted files, split into logical commits on a branch, PR | Contains the API auth gate and the CI move to the repo root. First task. |
| L-05 | Real quotes | Founder is **requesting** real quotes from suppliers | Build against expected formats meanwhile; v1 can't be closed on samples. |
| L-06 | Missing price | **N/A · Awaiting quote** + RFQ | Never an invented number. |
| L-07 | Price DB | **Full migration** away from `price_cache` | Resolves old DEC-3. New normalized store (materials, suppliers, quotes, quote lines, prices with provenance, VAT, validity, confidence). |
| L-08 | Quote privacy | **Private to tenant**, pool-ready columns reserved | Resolves old DEC-1. Pooling would need POPIA/confidentiality work and a new decision. |
| L-09 | Scraper | **Retired for v1** | Delete `scraper/` and `.github/workflows/price-pipeline.yml`. |
| L-10 | Consumer UI | **Delete now** | Founder chose deletion over hiding. |
| L-11 | Infra autonomy | **Everything autonomous**, including prod deploys and prod migrations | Guarded by L-14 (staging first) and the "never" list in SKILL.md. |
| L-12 | Export | **Dynamic per-supplier columns** + Cheapest Supplier/Price + status; every price cell references its quote | Replaces the fixed 15-column layout. |
| L-13 | Agent team | PM/Orchestrator, Implementer, Reviewer, Tester/Verifier | All four. |
| L-14 | Migrations | Supabase CLI + versioned migrations + **separate staging project** | Founder creates the staging project when asked (free tier). Supabase CLI and Vercel CLI are not installed yet. |
| L-15 | Tasks | `/tasks` folder at git root: `BOARD.md` + one file per slice | Replaces `.agent/PROJECT_BOARD.md`. |
| L-16 | Quote review | **User confirms extracted rows before save**; Excel/CSV deterministic, AI only for PDFs | Guards against misread prices. |
| L-17 | Matching | AI proposes with confidence; high auto-applies, low goes to a confirm queue | Law 1 holds: AI picks the match, the price is the quote's. |
| L-18 | OCR | **None in v1**; clear message for scanned files | Later slice. |
| L-19 | Skills home | Repo `.claude/skills/`; migrate `.agent/skills/` there, then delete `.agent/` | |
| L-20 | Features kept | BCCEI labour, CIDB grade check, markup/margin, RFQ export. **Deleted:** SANS badges, Landed Cost, all consumer features | Founder delegated this; Claude's call, accepted by the founder. |
| L-21 | RFQ loop | Download blank-price RFQ, contractor sends manually; reply enters via quote upload | No email infrastructure in v1. |
| L-22 | Demo bar | Real SAPS Welkom BoQ + real quotes, **≥ 80% physical-trade coverage**, full traceability, zero fabrication, < 5 min, on production | |
| L-23 | Escalation | **In-session multiple-choice questions only** | Blocked tasks wait; other work continues. |

## Known facts at decision time (2026-12-14 audit)

- `tsc` clean, 303/303 Jest tests pass, 56 lint warnings, `npm audit`: 1 critical (Next.js ≤ 16.4.4) + several high.
- `src/app/api/estimate/route.ts` asks DeepSeek for a ZAR price and returns a hardcoded `basePrice: 95` on failure: a Law 1 and Law 2 violation, and the route has no UI caller.
- `src/app/api/boq/process/route.ts` has no UI caller.
- Rate limiting is an in-memory `Map` (per instance only).
- Git remote: GitHub `Sbongiseni88/BuildCompareSA`; `gh` is authenticated. Vercel project is linked (`.vercel/`).

# Documentation decisions (founder, 2026-12-14, second round)

| # | Area | Decision | Why / notes |
|---|---|---|---|
| L-24 | Scraping after v1 | **Revisit after v1** as an optional, clearly labelled "retail reference price", never counted as a supplier price or toward coverage | Quotes are what contractors actually pay; shelf prices are a different thing. |
| L-25 | Old docs | **Delete** (git history keeps them); no archive folder | An archive still gets read by agents. |
| L-26 | Living docs | Root `CLAUDE.md`, one `README.md`, `docs/ARCHITECTURE.md`, `docs/POPIA.md` | Everything else goes. |
| L-27 | Stray files | Delete the 13 one-off Python scripts in `buildcompare-sa/`, `COST_BREAKDOWN_PROPOSAL.txt`, `aws-gemin.md`, `push_commands.md` | The AWS account ID in `push_commands.md` is an identifier, not a secret: no rotation needed. |
| L-28 | Salvage | Read every file before deleting; move still-true facts into living docs/skills; the PR says where each file's content went | Nothing true is lost, and it can be checked. |
| L-29 | Domain skills | **Rewrite all three** from current code and decisions (BoQ parsing, BCCEI labour, quote pricing) | Supersedes the "migrate" wording in L-19. |
| L-30 | Docs home | Git root: `BuildCompareSA/{CLAUDE.md, README.md, docs/, tasks/, .claude/}`; `buildcompare-sa/` holds code only | |
| L-31 | Timing | **Task 002**, right after task 001 (commit pending work), before any feature slice | |

# Monorepo decisions (founder, 2026-12-14, third round)

| # | Area | Decision | Why / notes |
|---|---|---|---|
| L-32 | Monorepo | Convert to a monorepo with screens, business logic, database and infra separated; **shape delegated to Claude** | Chosen shape and tooling are logged in `tasks/DECISIONS.md`; task 017. |
| L-33 | Cloud | **Stay on Vercel + Supabase**; config as code in `infra/`; drop AWS leftovers | Cheapest and simplest for v1. |
| L-34 | Timing | Monorepo restructure **after 004, before 005** | |
