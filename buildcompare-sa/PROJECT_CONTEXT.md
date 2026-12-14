# BuildCompare SA — Project Context

> Handoff/context doc for Claude Code sessions. Reference with `@PROJECT_CONTEXT.md`
> or merge into `CLAUDE.md`. Last updated end of the "demo MVP" session (HEAD `cf0f4aa`).

## What this is

A **B2B SaaS for South African construction contractors bidding on government tenders**.
A contractor uploads a Bill of Quantities (BoQ), the app extracts & categorises every
line item, prices each across SA building-materials suppliers, adds BCCEI-compliant
labour costs, and exports a tender-ready **"Sourcing File" (.xlsx)**.

Originally a retail consumer price-comparison app; pivoted to B2B tender tooling
(see `.agent/tender_pivot_plan.md`).

## Stack & architecture

- **Next.js 16 / React 19** (App Router) — the orchestrator "brain". Holds auth, AI keys,
  caching, all business logic in `src/app/api/`.
- **Python scraper** (`scraper/`) — stateless Playwright-over-Browserbase HTML fetcher.
  Treated as a black box; **no business logic** lives here. URLs in `scraper/scrape_core.py`.
- **Supabase** — auth (SSR) + Postgres (`price_cache`, projects, materials) + an edge function.
- **AI providers** — **DeepSeek primary → Groq fallback → throw**. NO Gemini, NO direct OpenAI
  (the `openai` npm package is only DeepSeek's transport SDK). The standalone Python
  `backend/` was **deleted** in the pivot; calculators were ported to `src/lib/calculations.ts`.

## Key files

| Area | File |
|------|------|
| Pricing pipeline (the core) | `src/lib/batch-price-resolver.ts` |
| 7-store matrix + invariants | `src/lib/retail-matrix.ts` |
| Store profiles / URLs | `src/data/sa-market-knowledge.ts`, `scraper/scrape_core.py` |
| BoQ parsing + structural/preamble detection | `src/lib/boq-engine.ts` |
| 8 tender categories + classifier | `src/lib/tender-categories.ts` |
| BCCEI labour (wages/rules) | `src/lib/bccei/{wages,labour,labour-defaults}.ts` |
| Excel "Sourcing File" export | `src/lib/sourcing-file.ts` |
| Real scraped-price cache | `src/lib/price-cache.ts` |
| Price search UI | `src/components/PriceSearchHub.tsx` |
| Dashboard + onboarding | `src/components/Dashboard.tsx`, `OnboardingTour.tsx` |
| App shell / layout | `src/app/page.tsx`, `src/components/Sidebar.tsx` |
| BoQ batch API | `src/app/api/prices/boq-batch/route.ts` |
| Team conventions | `.agent/rules/team_standards.md` |
| Plans | `.agent/tender_pivot_plan.md`, `.agent/live-pricing-plan.md` |

## Conventions / invariants (don't break these)

1. **Provider chain:** every AI call site = `DeepSeek → Groq fallback → throw`. Never silently swallow.
2. **Retail matrix is symmetric (7 stores):** `builders, cashbuild, leroy_merlin, buco, buildit, voltex, abb`.
   A failed/absent store returns `{ status:'N/A', priceZar:null }` — **never mirrors** another store's value.
3. **Voltex & ABB are electrical specialists** (`ELECTRICAL_SPECIALIST_STORES` in `retail-matrix.ts`):
   they quote ONLY on `Electrical` line items, N/A elsewhere.
4. **Categories** are the 8 BCCEI tender categories (Preliminaries, Concrete, Masonry, Structural Steel,
   Openings, Electrical, Plumbing, Finishes). Classify from the **description** via `guessTenderCategory`,
   not from the legacy `material.category` field.
5. **BCCEI wages live ONLY in `src/lib/bccei/wages.ts`** — verified against Gazette 54030 No. R. 7045
   (effective 2 Feb 2026 → 31 Aug 2028). Update there and nowhere else.
6. **Excel export = 15 columns** (Item Ref, Description, Category, Qty, Unit, 7 stores, Cheapest Supplier,
   Cheapest Price, Labour). Summary block in rows 1–5; ⭐ prefix on cheapest. Button: "Download Sourcing File".
7. **Preliminaries / structural / narrative-preamble lines are NEVER retail-priced** — they get an all-N/A
   matrix + a B2B P&G service estimate + BCCEI labour (`shouldBypassRetailPricing` in `boq-engine.ts`).

## ⚠️ Pricing demo mode — OFF by default (quarantined, 2026-06-23)

- Env flag **`DEMO_ESTIMATED_PRICES`** (default **OFF**, opt-in only). Set
  `DEMO_ESTIMATED_PRICES=true` (or `=1`) to re-enable the synthesized per-store
  spread for a controlled demo. Anything else (unset, empty, "false", "0") keeps
  the loop strictly truthful — every supplier column resolves from real scraped
  data or N/A. Default was flipped from ON → OFF after the pricing-loop truth
  brief; serving demo prices as real shelf prices is a Sev-1 integrity violation.
- When the demo flag is OFF and `price_cache` is cold, the resolver returns a
  single labelled `indicativeEstimateZar` per line; supplier columns stay N/A.
- The "make it real" plan is `.agent/live-pricing-plan.md` (wire Browserbase →
  DeepSeek into `boq-batch`). The scheduled scraper workflow
  (`.github/workflows/price-pipeline.yml`, cron `0 2 * * *`) is the cache
  warmer; see the truth report for its run history.

## What this session did (committed)

- Verified the 5-milestone "tender pivot" refactor (architecture cleanup, UI repair, BoQ parsing,
  Excel restructure, BCCEI labour). Confirmed BCCEI wage numbers match the official circular; fixed citation.
- **Fixed "everything = OTHER" bug:** the BoQ parser treated `item`/`items` as description aliases and
  grabbed the "Item No" column → item numbers as descriptions → all "other". Removed those aliases +
  classify category from the description.
- **Added Voltex & ABB** as electrical-specialist suppliers (5→7 store matrix, 13→15 col Excel, scraper URLs).
- **Added demo estimated per-store prices** behind `DEMO_ESTIMATED_PRICES` (fixes the null/all-N/A export and
  the old "Cashbuild always cheapest" determinism).
- **Added a "How It Works" dashboard button** that re-opens the interactive `OnboardingTour` (no video asset
  exists — it's the tour, not a video).
- **Fixed a responsive overflow bug:** `<main>` had `flex-1 + w-full`; replaced `w-full` with `min-w-0`
  so content no longer gets clipped off the right edge on wide screens.

Recent commits: `cf0f4aa` (responsive fix), `204ab9d` (Voltex/ABB), `ac2a6d5` (parser unstick),
plus earlier parser/auth/dashboard fixes.

## Current state

- ✅ `npx tsc --noEmit` clean · `npm test` **247 passing** (15 suites) · `npm run build` passes.
- ✅ Working tree clean, all work committed.

## Open items / next steps

1. **Real scraping** — replace estimates with Browserbase→DeepSeek scraped prices (`.agent/live-pricing-plan.md`).
   Verify the best-guess Voltex/ABB search URLs against their live sites when doing this.
2. **Orphaned route** — `src/app/api/boq/process/route.ts` appears to have no UI caller (dead code); confirm & remove.
3. **Lint debt** — pre-existing `@typescript-eslint/no-explicit-any` errors across older `src/` files
   (NOT from this session's work; the new files are clean). Worth a separate cleanup pass.
4. **OCR dropped** — scanned/image-only BoQs aren't parsed (only text PDFs + Excel). Re-add via vision later.
5. **BCCEI category→Task-Grade mapping** is opinionated/editable (`labour-defaults.ts`).
6. **Demo video** — needs a script + a sample electrical-heavy BoQ (not yet produced).

## Run / verify

```bash
npm run dev        # local dev (needs .env.local: DEEPSEEK/GROQ keys, Supabase, optional BROWSERBASE)
npm test           # jest
npx tsc --noEmit   # type check
npm run build      # prod build
```
Note: `npm run lint` (plain `eslint`) walks local `venv/` Python dirs and reports thousands of
vendored-file warnings — those are gitignored and absent in CI. Lint real code with `npx eslint src/`.
