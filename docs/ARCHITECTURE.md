# Architecture

How the system works **today** (main at task 002, 2026-12-14), and what is about to change. Keep this
file current: any slice that changes what is described here updates it in the same PR.

Product rules (the two pricing laws, locked decisions) live in
`.claude/skills/buildcompare-owner/`. Domain detail lives in the skills `boq-parsing`, `bccei-labour`
and `quote-pricing`. This file only describes the moving parts.

## At a glance

```
Browser (single-page app in src/app/page.tsx, tabs)
   │  Supabase session cookie
   ▼
Next.js 16 on Vercel  (buildcompare-sa/)
   ├─ src/middleware.ts      redirects signed-out page requests to /login (does NOT match /api)
   ├─ src/app/api/*          route handlers; each starts with requireUser() (src/lib/api-auth.ts)
   ├─ src/lib/*              parsing, classification, labour, CIDB, export, RFQ, pricing (see below)
   ├─ DeepSeek → Groq        src/lib/ai-chain.ts (+ per-route copies); reads documents only
   └─ Supabase               auth + Postgres with RLS; one edge function
```

There is no separate backend service. The old Python FastAPI `backend/` (RAG, OCR, chat) was deleted in
June 2026. The Python `scraper/` still sits in the repo but is retired (decision L-09); task 004 deletes it.

## Pages and navigation

- `/login`, `/signup`, `/forgot-password`, `/auth/callback` (validates `next` with
  `src/lib/safe-redirect.ts`), `/auth/auth-code-error`.
- `/` is a tabbed app shell (`src/app/page.tsx`, `src/components/Sidebar.tsx`): Dashboard, Smart
  Estimator, Price Search, Projects Hub, About, Account, plus a Send Feedback modal.
- Price Search (`PriceSearchHub.tsx` + `VisualSearch.tsx`) is where a BoQ is uploaded today. Results are
  **not persisted** as a BoQ; "Save to Project" writes lines into `project_materials`.

**About to change (task 004):** the consumer-era surface goes: price search hub/compare, visual
search, market ticker, price-drop alerts, PWA prompt, splash, floating action button, banners, SANS
badges, Landed Cost, the scraper and its workflow. After 004 the signed-in app shows Projects and
Account, and the tender workflow lives inside a project. BCCEI, CIDB, markup and RFQ code is kept.

## API routes (all gated by `requireUser()`, rate-limited per user)

| Route | Caller today | What it does |
|---|---|---|
| `POST /api/analyze` | `VisualSearch.tsx` | BoQ upload → line items. Excel/CSV parsed deterministically; text PDF (and header-less sheets) read by the AI chain. Images rejected. 15 MB cap. See `boq-parsing` skill. |
| `POST /api/prices/boq-batch` | `PriceSearchHub.tsx` | Prices a batch of lines via `src/lib/batch-price-resolver.ts`. |
| `GET /api/prices/compare` | `PriceSearchHub.tsx` | Single-item price search (consumer era; deleted in 004). |
| `POST /api/v1/estimator/boq` | `SmartEstimator.tsx` | Spec text → BoQ items (consumer era). |
| `POST /api/boq/process` | none (proxy to the retired Python parser) | Deleted in 004. |
| `GET /api/prices/live` | none | Live-scrape path; goes with the scraper in 004. |
| `GET /api/estimate` | none | Asked an LLM for a ZAR price. Deleted by PR #2 (task 003). |

`src/middleware.ts` deliberately excludes `/api`, so a new route without `requireUser()` is open to the
internet. Rate limiting (`src/lib/rate-limit.ts`) is an in-memory `Map` per serverless instance; task 015
replaces it with a shared store.

## Pricing: current state

**On main right now** (until PR #2 for task 003 merges), `batch-price-resolver.ts` resolves a line as:
1. Preliminaries / structural / narrative lines: all-N/A store matrix plus a P&G "service rate" from
   the hardcoded rate book in `src/lib/pg-services.ts`.
2. A hit in the Supabase `price_cache` table (prices scraped from retailer sites by the retired
   pipeline, matched via `src/lib/catalogue-match.ts`): per-store retail prices.
3. Otherwise a single "indicative estimate" from `src/data/sa-market-knowledge.ts` or from an LLM, with
   an opt-in `DEMO_ESTIMATED_PRICES` flag that spreads it across stores.

Step 1's rate book and step 3 break the two laws. **PR #2 (task 003, may still be open)** removes all AI and
rate-book price generation, `/api/estimate` and `DEMO_ESTIMATED_PRICES`: a line is then either a real
`price_cache` hit (`source: 'cached-scrape'`) or N/A with `source: 'awaiting-quote'`
(`'no-retail-pricing'` for Preliminaries). `enforceNoFabrication` in `src/lib/retail-matrix.ts`
downgrades any unverified store cell to N/A with no bypass.

**Target (v1, tasks 006 to 014):** supplier quotes are the only price source. A normalized, tenant-private
price store (suppliers, quotes, quote lines, prices with provenance, VAT basis, validity, confidence)
replaces `price_cache` (L-07; dropped in 014). The fixed 7-store retail matrix and its 15-column export
are replaced by one column per supplier that actually quoted. See the `quote-pricing` skill.

## Other business modules (`src/lib/`)

| Module | Purpose | Fate |
|---|---|---|
| `boq-engine.ts`, `tender-categories.ts` | BoQ parsing, sanitising, section context, 8-category classifier | kept; fixed in 006 |
| `bccei/` (`wages.ts`, `labour-defaults.ts`, `labour.ts`) | BCCEI labour with audit `basis` | kept (011) |
| `cidb.ts` | CIDB grade ↔ tender-value limit check; grade stored in `profiles.cidb_grading` | kept (011) |
| `sourcing-file.ts` | Excel sourcing file; optional "Tender Rates" sheet with markup | reworked in 012 |
| `rfq-pdf.ts` | Bulk RFQ PDF with blank price columns | reworked in 013 |
| `pdfExport.ts` | Project PDF from Projects Hub ("Save Report") | review in 004 |
| `retail-matrix.ts`, `price-cache.ts`, `catalogue-match.ts`, `scrape-query-normalize.ts` | retail-scrape pricing | removed by 014 |
| `sans-compliance.ts`, `landed-cost.ts`, `calculations.ts` | consumer-era extras | deleted in 004 |
| `ai-chain.ts`, `deepseek.ts`, `groq.ts` | AI provider chain | kept |
| `api-auth.ts`, `safe-redirect.ts`, `rate-limit.ts` | security | kept |

## Database (Supabase, production project)

Schema lives in loose SQL files in `buildcompare-sa/supabase/` (`schema.sql`, `policies.sql`,
`price_cache.sql`, `profile_cidb.sql`, `project_spend.sql`, `notifications_dedupe.sql`, `feedback.sql`),
applied by hand in the SQL editor. They may not match production exactly.

| Table | Used for | RLS |
|---|---|---|
| `profiles` | email, name, role, `cidb_grading`; created by the `on_auth_user_created` trigger | own row |
| `projects` | project name, location, budget, `spent` (trigger-maintained from materials) | owner |
| `project_materials` | lines saved to a project; `estimated_price` NULL = no verified price | via project owner |
| `notifications`, `price_alerts` | consumer-era alerts | owner |
| `boq_history`, `pod_logs` | defined, unused by the app | via project owner |
| `feedback` | Send Feedback modal | insert: anyone; read: service role |
| `price_cache` | scraped retail prices | read: anon + authenticated; write: service role only |

Edge function: `supabase/functions/price-drop-notify` (consumer era; deleted in 004).

The production project is on the **free tier and pauses when idle** (it did on 2026-12-14); the demo
needs it awake.

**About to change:** task 005 adds the Supabase CLI, versioned migrations in `supabase/migrations/`
(baseline pulled from production), a separate staging project that every migration hits first, and
Vercel previews pointed at staging. Slices 006 to 010 add tenant-private tables for BoQs, BoQ lines,
quotes, quote lines and matches.

## Repo layout and CI

- Git root `BuildCompareSA/`; app in `buildcompare-sa/`; Vercel root directory is `buildcompare-sa`.
- CI: `.github/workflows/ci.yml` runs lint, `tsc`, Jest, build and `npm audit` on every PR.
  `.github/workflows/price-pipeline.yml` (nightly scraper cron) is retired and deleted in 004.

**About to change (task 017, after 004 and before 005):** monorepo with npm workspaces + Turborepo:
`apps/web` (screens and thin routes), `packages/core` (framework-free business rules), `packages/db`
(schema, migrations, typed client), `infra/` (Supabase/Vercel config). `buildcompare-sa/` disappears.
