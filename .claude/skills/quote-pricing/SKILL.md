---
name: quote-pricing
description: How a price gets onto a BoQ line in BuildCompareSA - only from a supplier quote line, with provenance, one dynamic column per quoting supplier, and "N/A · Awaiting quote" otherwise. Use whenever code shows, stores, computes, exports or compares a ZAR material price - quote upload and storage (tasks 007-008), AI matching (009), the priced view and Cheapest (010), the sourcing-file export (012), RFQs (013), retiring price_cache (014) - and when reviewing any change for two-law violations. Replaces the old 7-store retail-matrix rules.
---

# Quote pricing

The product is only worth something if every price is real and traceable. This skill is the
operational detail behind the two laws in `buildcompare-owner`. Written at task 002 (2026-12-14).

## The two laws

1. **The AI matches; the database prices.** An LLM may extract structure, read a price that is printed
   on a quote, and propose a BoQ-line ↔ quote-line match. It must never generate, estimate, adjust,
   scale or "sanity-correct" a ZAR value.
2. **Real data or honest N/A.** A missing price is never copied, mirrored, averaged or synthesised from
   another supplier, line or reference table. No demo-price flags.

A violation is **Sev-1**: stop, fix it first, tell the founder.

Things that count as violations (all have existed in this repo): asking an LLM for a "typical price";
a hardcoded fallback like `basePrice: 95` when AI fails; a rate book of ZAR ranges (`pg-services.ts`);
"market knowledge" midpoints times per-store factors; copying Cashbuild's price into an empty BUCO cell;
an env flag that turns estimates on; returning a default number when a lookup fails.

## Where a price may come from

**Only a confirmed supplier quote line** stored in the tenant's price store, carrying its provenance:
supplier, quote file, page or row in that file, quote date, validity, VAT basis (incl/excl, stored as
printed, never converted silently), and the user's confirmation (L-16).

Not a price source: scraped retail prices (`price_cache`, retired, L-02/L-09; a future "retail reference
price" would be labelled separately and never count as a supplier price, L-24), AI output, reference
tables, other tenants' quotes (private to tenant, L-08), BCCEI labour (a separate column, never a
material price).

## Pipeline (v1 target)

1. **Quote upload** (007 CSV/Excel deterministic; 008 text-PDF read by AI). Scanned files get "not
   supported yet" (L-18). The user reviews extracted rows next to their source row/page, edits, sets
   supplier/date/VAT, then confirms. **Nothing is written to price tables before confirmation.**
2. **Matching** (009, L-17): AI proposes BoQ line ↔ quote line with a confidence score and a one-line
   reason. Unit compatibility is checked deterministically; a unit mismatch (m³ vs bag) never
   auto-applies. High confidence applies; the rest go to a "Confirm matches" queue. Re-runs never
   overwrite a user-confirmed match. No ZAR value goes to or comes from the model.
3. **Priced view** (010): one column per supplier that quoted. Cell = matched unit price × BoQ qty, with
   its quote reference. Cheapest compares like-for-like VAT basis and skips expired quotes.
4. **Export** (012) and **RFQ** (013), below.

## Line status

Every BoQ line is in exactly one state:
- **Priced**: at least one confirmed match to a valid quote line. Shows each quoting supplier's cell.
- **N/A · Awaiting quote**: a physical-trade line with no match. Exact UI string. Appears in the RFQ.
- **No supplier price needed**: Preliminaries, structural headings, narrative preamble
  (`shouldBypassRetailPricing` in `boq-engine.ts`). Shown with its own status, never a price, never a
  service-fee estimate. Excluded from coverage.

Coverage = priced physical-trade lines ÷ all physical-trade lines. The v1 bar is ≥ 80% on the real SAPS
Welkom BoQ with real quotes, on production.

A supplier who quoted but did not quote this line gets an empty/N/A cell for that line: never filled
from another supplier.

## Export and RFQ (L-12, L-21)

Sourcing file (.xlsx): summary block at the top (totals, coverage %, Awaiting-quote count, date); then
Item Ref, Description, Category, Qty, Unit, **one column per quoting supplier** (dynamic, not a fixed
store list), Cheapest Supplier, Cheapest Price, Labour, Status, Quote reference; plus a sources sheet
listing every quote used. Every number equals the screen; no price cell without a quote reference.
Markup goes on a separate sheet/total and never changes the supplier prices underneath.

RFQ per supplier for Awaiting-quote lines: item ref, description, qty, unit, blank price column, project
and contractor details, as PDF and Excel. **No prices on an RFQ**, ever (it would leak other suppliers'
quotes). The Excel layout must round-trip back through quote upload.

## The code today, and what it becomes

On main at task 002 the pricing path is still the retail-scrape era:
- `src/lib/batch-price-resolver.ts` (via `POST /api/prices/boq-batch`), `src/lib/retail-matrix.ts`
  (fixed 7 stores: Builders Warehouse, Cashbuild, Leroy Merlin, BUCO, Build it, plus Voltex and ABB for
  Electrical only), `src/lib/price-cache.ts` + `catalogue-match.ts` reading Supabase `price_cache`,
  `src/lib/sourcing-file.ts` (fixed 15-column export), `src/lib/rfq-pdf.ts` (one RFQ, blank prices).
- **PR #2 (task 003, may still be open)** removes every AI price prompt, `/api/estimate`, the P&G rate
  book, market-knowledge estimates, `DEMO_ESTIMATED_PRICES` and the `allowEstimates` bypass. After it,
  a line is a `price_cache` hit (`source: 'cached-scrape'`) or N/A (`'awaiting-quote'`, or
  `'no-retail-pricing'` for Preliminaries). Its `no-ai-pricing.test.ts` scans every AI prompt in `src/`
  for price requests: keep it passing.
- Ideas worth keeping from the retail-matrix code: `enforceNoFabrication` (strip any cell without
  verified provenance at the response boundary) and `detectMirrorAnomaly` (two suppliers with identical
  prices to the cent is a signature of copying). Rebuild them for quote provenance.
- 014 drops `price_cache` and the resolver/retail-matrix paths once 010 serves the new store.

## Review checklist (any PR touching prices)

- [ ] No LLM prompt asks for, and no LLM response is parsed into, a price, cost, rate or amount.
- [ ] No hardcoded ZAR number outside tests and `src/lib/bccei/wages.ts` / `src/lib/cidb.ts` limits.
- [ ] No fallback that fills a missing price (`?? 0` shown as R0 counts too: missing is N/A, not zero).
- [ ] Every displayed or exported price carries its quote reference.
- [ ] Supplier columns are derived from the quotes present, not a fixed list.
- [ ] Quote tables have tenant RLS and the test proves another user can't read them.
- [ ] Proven on real artifacts, not only green tests.
