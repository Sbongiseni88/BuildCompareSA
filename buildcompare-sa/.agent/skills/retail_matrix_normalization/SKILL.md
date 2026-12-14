---
name: retail_matrix_normalization
description: Enforce that every priced BoQ line carries an independent quote from each of the seven SA suppliers — Builders Warehouse, Cashbuild, Leroy Merlin, BUCO, Build it, Voltex, ABB — and that a failed lookup at one store NEVER mirrors another store's value. Voltex and ABB are electrical-only specialists; they quote on Electrical lines and return reasoned N/A elsewhere. Use whenever you build the 7-column supplier matrix or compute "Cheapest Supplier".
---

# Retail Matrix Normalization

## Canonical store list (order matters for the export columns)

The shipped code mandates **7 stores**. The five general builders' merchants plus
Voltex and ABB as electrical-only specialists. The 7-column standard is what
`src/lib/retail-matrix.ts`, `scraper/scrape_core.py`, and the Excel sourcing-file
exporter (`src/lib/sourcing-file.ts`) implement. Treat this list as authoritative
— deviate from it and the export breaks symmetry, BCCEI category linkage, and
client-side cheapest-supplier logic.

```ts
export const RETAIL_STORES = [
  'builders',
  'cashbuild',
  'leroy_merlin',
  'buco',
  'buildit',
  'voltex',
  'abb',
] as const;
export type RetailStore = typeof RETAIL_STORES[number];

export const RETAIL_STORE_LABELS: Record<RetailStore, string> = {
  builders:     'Builders Warehouse',
  cashbuild:    'Cashbuild',
  leroy_merlin: 'Leroy Merlin',
  buco:         'BUCO',
  buildit:      'Build it',
  voltex:       'Voltex',
  abb:          'ABB',
};

export const ELECTRICAL_SPECIALIST_STORES: ReadonlySet<RetailStore> = new Set([
  'voltex',
  'abb',
]);
```

### Why 7 (revision history)

The original handbook encoded 5 stores. Voltex and ABB were added during the
"tender pivot" so the matrix could honestly represent electrical bids — a Y12
rebar line never returns a Voltex price, but a 20 A SP MCB legitimately does
and the 5-store matrix systematically under-priced Electrical trades. The
shipped resolver (`buildEstimatedQuotes` / `quotesFromPriceCache`) skips
Voltex/ABB on non-Electrical lines via `ELECTRICAL_SPECIALIST_STORES`. The
skill file must reflect that contract.

## Invariants

1. The matrix returned for any line item MUST have all **7** keys present.
2. A failed/missing/timeout response MUST be encoded as:
   ```ts
   { store, priceZar: null, status: 'N/A', reason: 'timeout' | 'not_found' | 'parse_error' | 'site_down' | 'not_attempted' }
   ```
3. **Never** fall back to copying another store's price into a missing slot. The
   anti-pattern this skill exists to prevent:
   ```ts
   // FORBIDDEN
   if (!quote.buco) quote.buco = quote.cashbuild;
   ```
4. **Electrical specialists are conditionally absent.** For any line whose
   `tenderCategory !== 'Electrical'`, Voltex and ABB must report N/A with
   `reason: 'not_attempted'` — never a synthesized "trade catalogue price"
   to round out the row. For Electrical lines, they MUST be attempted like
   any other store.
5. **Zero-fabrication guard.** A quote with `status: 'ok'` must carry a
   verified provenance — `source: 'live-scrape'` or `source: 'cached-scrape'`.
   `enforceNoFabrication` in `src/lib/retail-matrix.ts` strips any "ok" cell
   that isn't backed by real per-store data and downgrades it to N/A. The
   sole legal bypass is the explicit `allowEstimates: true` flag wired to
   `DEMO_ESTIMATED_PRICES` (which is OFF by default).
6. "Cheapest Supplier" is computed only across slots whose `priceZar` is a
   finite positive number AND whose source is one of the two scraped sources.
   If fewer than 2 stores returned a real price, mark the cheapest with
   `confidence: 'low'`.

## Defensive assertions

```ts
function assertSymmetric(matrix: Partial<Record<RetailStore, Quote>>): asserts matrix is Record<RetailStore, Quote> {
  const missing = RETAIL_STORES.filter(s => !(s in matrix));
  if (missing.length) {
    throw new Error(`Retail matrix missing keys: ${missing.join(', ')}`);
  }
}

function assertElectricalSpecialistsAbsentOnNonElectrical(matrix: Record<RetailStore, Quote>, line: BoqLine) {
  if (line.tenderCategory === 'Electrical') return;
  for (const store of ELECTRICAL_SPECIALIST_STORES) {
    if (matrix[store].status === 'ok') {
      throw new Error(`${store} populated on non-Electrical line ${line.itemRef}`);
    }
  }
}
```

## Parallel-fetch contract

The resolver MUST `Promise.allSettled` the 7 store calls (or 5 on non-electrical
lines) so a single slow site cannot starve the others. Each store gets its own
timeout (default 8 s for the live endpoint, 35 s for the background pipeline)
and its own retry budget. Per-store failures become `N/A` rows; the overall
request succeeds as long as **at least one** store returned a price.

## Anti-bias logging

When any store returns `N/A`, log
`{ event: 'matrix.store_na', store, reason, query }` at `warn` level. A burst
of identical `N/A` reasons for one store across a session is the bug-signature
this skill exists to surface. The companion `detectMirrorAnomaly` logs any
two stores reporting identical `priceZar` to the cent — the historical
"Cashbuild always cheapest" bias signature.

## Test obligations

`src/lib/__tests__/retail-matrix.test.ts` must include:

- **All-7-up case (Electrical line)** — every column populated, Voltex/ABB
  included.
- **All-5-up case (non-Electrical line)** — five general merchants populated;
  Voltex and ABB report N/A with `reason: 'not_attempted'`.
- **One-down case** — that one column is `N/A`, the other 6 are independent
  values, no mirroring.
- **All-down case** — every store `N/A` and a top-level `status: 'no_quotes'`.
- **Fabrication-attempted case** — feed a matrix with non-scraped sources
  through `enforceNoFabrication` and assert every such cell downgrades to N/A.

`src/lib/__tests__/sourcing-calibration.test.ts` keeps the 10-line cross-trade
sample that demonstrates the cell-routing rules end-to-end.
