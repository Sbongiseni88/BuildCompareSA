# 003: No route invents a price, and no critical/high vulnerability ships
status: done
owner: tester
branch: fix/003-security-and-laws
depends-on: 001

## Why
The audit found `/api/estimate` asks DeepSeek for a ZAR `basePrice` and returns a hardcoded `95` on failure: a
Law 1 + Law 2 Sev-1, live for any logged-in user, with no UI caller. `npm audit` shows 1 critical (Next.js ≤ 16.4.4)
and several high.

## Acceptance (observable behaviour)
- [x] `/api/estimate` is deleted (no caller exists); a grep of every prompt in `src/` finds no request for a price/cost/ZAR value.
- [x] No code path returns a hardcoded or default price on AI failure anywhere in `src/`.
- [x] Next.js upgraded past the critical advisory; `npm audit --omit=dev` shows no critical or high.
- [x] Check whether the `xlsx` CVE note (old BCSA-61) still applies to SheetJS 0.20.3 from the CDN; log the finding in `DECISIONS.md` and replace it only if still vulnerable.
- [x] Regression test: a test asserts no AI prompt template asks for a price.
- [x] (PM) Law 1: `batchAIEstimate` in `src/lib/batch-price-resolver.ts` (and any other prompt found by grep) no longer asks an LLM for a ZAR value.
- [x] (PM) Law 2: the "virtualized" ZAR rate book `src/lib/pg-services.ts` (`PG_SERVICE_RATES`, `estimatePgService`) is removed; Preliminaries/P&G lines from `/api/prices/boq-batch` come back as honest N/A. The P&G spread tool stays only if it spreads a user-entered amount and invents nothing. `PriceSearchHub.tsx` "Grand Bid Estimate" compiles without the removed rate book.
- [x] (PM) Regression test: `/api/prices/boq-batch`'s resolver returns N/A (not a number) for a Preliminaries line.
- [x] (PM) `continue-on-error` removed from the npm audit step in `.github/workflows/ci.yml`.
- [x] (PM, deferred from 001) `src/app/auth/callback/route.ts` validates `next` with `resolveSafeNextPath` (no open redirect via `next=@evil.com`).

## Proven on real data
- [x] Running app on the branch: BoQ upload and export still work after the Next upgrade. Local `next build` + `next start` of HEAD 2fe1309 against prod Supabase, synthetic 9-line BoQ (`001-evidence/r2-synthetic-boq.xlsx`: 1 Preliminaries + 8 trade lines). Preliminaries line shows "P&G Allowance · N/A · Awaiting quote" (pre-003 showed "Site office (container) rental: R 3 500,00"); all 8 trade lines show "No Pricing Available" (pre-003 showed "≈ R … (indicative)"); Grand Bid Estimate R 0,00 (pre-003 R 3 500,00). `/api/prices/boq-batch` response: every line `bestPrice: null`, `quotes: []`, `averagePrice: 0`, all 7 matrix cells `priceZar: null`, no `indicativeEstimateZar`; source `no-retail-pricing` (Preliminaries) / `awaiting-quote` (8 trade lines); stats `{total:9, failed:8, nonRetail:1, cached:0}`, so nothing came from `price_cache`. Sourcing File export: every supplier and Cheapest cell N/A, Total Materials N/A; only ZAR values are BCCEI labour (gazette rate × hours/unit × qty). Evidence: scratchpad `003-evidence/` (03-boq-priced-all-na.png, 04-boq-batch-response.json, 06-…Sourcing….xlsx, 07-route-checks.txt).

## Notes / log

### 2026-12-14 · Implementer
Branch `fix/003-security-and-laws`, cut from `origin/chore/001-commit-pending-work` @ 2204b3a (PR #1). Not pushed as a PR: base must be `main` after #1 merges.

| Item | SHA | What |
|---|---|---|
| tasks | eaaa041 | PM acceptance items added |
| 1 | 73aca7b | `/api/estimate` deleted (git grep: no caller in `src/`) |
| 2 Law 1 | 896ab2d | Removed every LLM ask for a ZAR value: `batchAIEstimate` (+ its estimate cache), compare `typicalPrice`, live `laborCostEstimate`, v1 estimator `laborCostEstimate` (+ output whitelist, + hardcoded R500/R150 fallback labour) |
| 3 Law 2 | 7dabe3a | P&G rate book (`PG_SERVICE_RATES`, `matchPgService`, `estimatePgService`, `pgService` field) removed; Preliminaries lines are N/A. `spreadPgBalance` kept (spreads a caller-supplied amount only, no prod caller). PriceSearchHub Grand Bid Estimate no longer sums P&G |
| 4 Law 2 | fc9b3a8 | No synthesised price on any no-data path: sa-market-knowledge indicative estimate + knowledge labour, `DEMO_ESTIMATED_PRICES` spread, and the `enforceNoFabrication` `allowEstimates` bypass removed; compare route knowledge estimate removed. Non-cached lines are `awaiting-quote` |
| 5 | a2ec20c | `no-ai-pricing.test.ts`: TS-AST scan of every prompt literal in `src/` (verified to flag all 5 removed prompts) + resolver returns N/A for 6 Preliminaries lines |
| 6 | a5f5d0c | Next 16.2.12 -> 16.4.6, sharp override ^0.35.6, lockfile bumps; CI audit `continue-on-error` removed |
| 7 | ca34806 | `/auth/callback` uses `resolveSafeNextPath` (+ `auth-callback.test.ts`, 7/9 fail on the old route) |
| 8 | 8dc3c0f | xlsx 0.20.3 outside all GHSA ranges: kept; logged in DECISIONS.md |

Checks (from `buildcompare-sa/`): `tsc --noEmit` clean · `npm test` 19 suites / 339 tests pass (baseline 17 / 333) · `eslint src/` 0 errors, 51 warnings (unchanged) · `npm run build` OK with placeholder Supabase env · `npm audit --omit=dev`: before 9 (1 critical, 7 high, 1 moderate), after 0.

Left for others: Proven-on-real-data (Tester). Fabricated numbers still in consumer UI that 004 deletes: `MarketTicker.tsx` hardcoded prices (rendered by Dashboard), `SmartEstimator` sanity-bound R ranges, `landed-cost.ts` transport estimate, `deliveryCostRange` delivery fees on quotes (resolver + compare). Outside `src/`: `scraper/` and `boq_analyzer.py` (retired, 004). Full `npm audit` (incl. dev) still lists dev-only advisories (brace-expansion high, glob/minimatch moderate).

### 2026-12-14 · Tester
- 2026-12-14 Tester: PASS. HEAD 2fe1309 (detached, = origin/fix/003-security-and-laws). Account `e2e+1797264060@buildcompare.test` (prod Supabase).
  - Checks: `npm ci` OK · `tsc --noEmit` clean · `npm test` 19 suites / 339 tests pass · `eslint src/` 0 errors, 51 warnings · `npm run build` OK · `npm audit --omit=dev` 0 vulnerabilities · `gh pr checks 2` all 4 pass (Frontend, 2× Vercel, Preview Comments).
  - Core proof (BoQ path): no invented ZAR anywhere on screen, in the boq-batch JSON or in the export (see "Proven on real data").
  - `/api/estimate`: 404 anon (GET/POST) and 404 logged in. `/auth/callback?next=` `//evil.com`, `@evil.com`, `/%5Cevil.com`, `https://evil.com` (no code, and with a bogus code): all 307 to same-origin `/auth/auth-code-error`, never off-origin.
  - Findings NOT failing 003 (new tasks):
    1. Pre-existing parser bug (also visible in 001 evidence): `tryDirectBoQParse` reads the "Item No" column as quantity (qty 1.1, 1.2, 2.1 … instead of 24, 12.5, 85 …); QTY_ALIASES contains `no`. BCCEI labour in the export (R1,891.82 total) is therefore computed on wrong quantities. Wrong numbers reach the export, so this should be next-up.
    2. UI vs export disagree on labour: UI "BCCEI Compliant Labour Total" R 0,00, export "Total Labour Estimate" R1,891.82 (the UI reads `bestPrice.laborCostEstimate`, which is null when there is no quote).
    3. Stale copy: Grand Bid card subtitle still says "Materials + P&G site rates + BCCEI labour"; footer still says "Some results are currently shown as Market Estimates"; showing "R 0,00" as a Grand Bid when 0 of 9 lines are priced reads as a real total (consider N/A).
    4. Consumer UI for 004: dashboard `MarketTicker` shows hardcoded prices (Cement 42.5N R109.50, Y12 Rebar R115.00, Stock Bricks R3200.00, …); `/api/prices/compare` `comparisonNote` says "Price difference between grades is typically R5–R10" (static ZAR claim).

