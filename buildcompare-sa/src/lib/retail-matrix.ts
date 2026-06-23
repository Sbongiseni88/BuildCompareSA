/**
 * Retail matrix constants + invariants.
 *
 * See `.agent/skills/retail_matrix_normalization/SKILL.md`.
 * Every priced line carries a quote from each of the 7 SA suppliers,
 * in canonical column order. A failed store NEVER mirrors another
 * store's value — it reports N/A with a reason.
 *
 * Five are general builders' merchants (builders…buildit); Voltex and ABB
 * are electrical specialists and only quote electrical line items (they
 * report N/A on cement / bricks / timber / etc.).
 */

export const RETAIL_STORES = [
  'builders',
  'cashbuild',
  'leroy_merlin',
  'buco',
  'buildit',
  'voltex',
  'abb',
] as const;

export type RetailStore = (typeof RETAIL_STORES)[number];

export const RETAIL_STORE_LABELS: Record<RetailStore, string> = {
  builders:     'Builders Warehouse',
  cashbuild:    'Cashbuild',
  leroy_merlin: 'Leroy Merlin',
  buco:         'BUCO',
  buildit:      'Build it',
  voltex:       'Voltex',
  abb:          'ABB',
};

/**
 * Electrical-specialist wholesalers. They only carry electrical goods
 * (cabling, breakers, switchgear, DB boards, drives…), so they quote
 * ONLY on lines classified `Electrical` and report N/A everywhere else.
 */
export const ELECTRICAL_SPECIALIST_STORES: ReadonlySet<RetailStore> = new Set([
  'voltex',
  'abb',
]);

export type RetailQuoteStatus = 'ok' | 'N/A';
export type RetailNaReason = 'timeout' | 'not_found' | 'parse_error' | 'site_down' | 'not_attempted';

export interface RetailQuote {
  store: RetailStore;
  storeName: string;
  /** ZAR price per unit, or null when status === 'N/A'. */
  priceZar: number | null;
  status: RetailQuoteStatus;
  reason?: RetailNaReason;
  /** Whether the underlying source attempted (for telemetry / debugging). */
  source?: 'live-scrape' | 'cached-scrape' | 'ai-batch-estimate' | 'market-knowledge';
}

export type RetailMatrix = Record<RetailStore, RetailQuote>;

/**
 * Build a fully-N/A matrix as a starting skeleton. Resolvers populate
 * individual columns as their per-store fetches resolve.
 */
export function blankMatrix(reason: RetailNaReason = 'not_attempted'): RetailMatrix {
  const m = {} as RetailMatrix;
  for (const store of RETAIL_STORES) {
    m[store] = {
      store,
      storeName: RETAIL_STORE_LABELS[store],
      priceZar: null,
      status: 'N/A',
      reason,
    };
  }
  return m;
}

/**
 * Defensive: throws if the matrix is missing any of the 5 canonical columns.
 * Call this immediately before serialising to the client or to Excel.
 */
export function assertSymmetric(
  matrix: Partial<Record<RetailStore, RetailQuote>>,
): asserts matrix is RetailMatrix {
  const missing = RETAIL_STORES.filter((s) => !(s in matrix) || matrix[s] === undefined);
  if (missing.length) {
    throw new Error(`Retail matrix is asymmetric — missing columns: ${missing.join(', ')}`);
  }
  // Also guard against the anti-pattern: two stores with identical priceZar
  // could be a sign of bias, but it can be legitimate; only log it.
}

/**
 * Compute the cheapest store across the matrix. Ignores N/A and
 * non-positive prices. Returns `null` if zero stores produced a price.
 */
export function cheapestQuote(matrix: RetailMatrix): RetailQuote | null {
  let best: RetailQuote | null = null;
  for (const store of RETAIL_STORES) {
    const q = matrix[store];
    if (q.status !== 'ok' || q.priceZar == null || q.priceZar <= 0) continue;
    if (!best || q.priceZar < best.priceZar!) best = q;
  }
  return best;
}

/**
 * Per anti-bias logging requirement in the skill — call this whenever a
 * column resolves to N/A so a burst of identical reasons surfaces in logs.
 */
export function logMatrixNa(store: RetailStore, reason: RetailNaReason, query: string): void {
  // Tagged structured log so a downstream collector can aggregate.
  console.warn(
    JSON.stringify({ event: 'matrix.store_na', store, reason, query }),
  );
}

// ── Zero-fabrication guard ───────────────────────────────────────────────────
//
// The retailer-column data integrity contract:
//
//   "If a web scrape times out, a branch query returns empty, or the warm
//    cache misses, the engine must NEVER fill the affected store column
//    with a placeholder mathematical average, mirror another chain's
//    pricing distribution, or fall back to a global mid-market figure.
//    The cell must natively evaluate to null / 'N/A' in both the database
//    tier and the exported spreadsheet."
//
// The defensive surface is built around two helpers:
//   1. `enforceNoFabrication` — actively downgrades any "ok" cell whose
//      source isn't a verified per-store scrape (live or cached) to N/A.
//      Use at every export boundary. Caller opts into estimate retention
//      with `{ allowEstimates: true }` — that flag is the SINGLE legal
//      bypass and is reserved for the explicit demo mode.
//   2. `detectMirrorAnomaly` — telemetry that fires when two stores
//      report identical priceZar values, the signature of the historical
//      "Cashbuild always wins" bias. Never throws — logs only — but pins
//      a regression in CI logs the moment it appears.

/** Sources that represent VERIFIED per-store data (real shelf prices). */
export const SCRAPED_QUOTE_SOURCES = ['live-scrape', 'cached-scrape'] as const;

/** A quote that, by source, was independently observed at that store. */
export function isScrapedQuote(q: RetailQuote): boolean {
  return (
    q.status === 'ok' &&
    q.priceZar != null &&
    q.priceZar > 0 &&
    !!q.source &&
    (SCRAPED_QUOTE_SOURCES as readonly string[]).includes(q.source)
  );
}

export interface EnforceNoFabricationOptions {
  /**
   * When true, estimate-sourced quotes (`market-knowledge`,
   * `ai-batch-estimate`) are left intact. This is the SOLE legal bypass
   * and is reserved for the explicit demo mode (`DEMO_ESTIMATED_PRICES`).
   * Production code paths must omit this flag.
   */
  allowEstimates?: boolean;
  /** Query string for the telemetry log when a cell is downgraded. */
  query?: string;
}

/**
 * Return a copy of `matrix` with any non-scraped "ok" cell downgraded to
 * an honest N/A. The cell records the original source so the audit trail
 * survives the downgrade — the price field, however, is wiped.
 *
 * This is the absolute code guard against the "fill missing cells with
 * a placeholder spread" anti-pattern. Once a matrix has been through this
 * function, every numeric cell is store-verified data.
 */
export function enforceNoFabrication(
  matrix: RetailMatrix,
  opts: EnforceNoFabricationOptions = {},
): RetailMatrix {
  if (opts.allowEstimates) return matrix;

  const sanitised = { ...matrix } as RetailMatrix;
  for (const store of RETAIL_STORES) {
    const q = sanitised[store];
    if (q.status !== 'ok') continue;
    if (isScrapedQuote(q)) continue;
    sanitised[store] = {
      store,
      storeName: q.storeName,
      priceZar: null,
      status: 'N/A',
      reason: 'not_found',
      source: q.source,
    };
    logMatrixNa(store, 'not_found', opts.query ?? '<fabrication-stripped>');
  }
  return sanitised;
}

/**
 * Telemetry: log any two stores reporting identical priceZar to the cent.
 * Two identical numbers across independent stores is the cross-store-mirror
 * signature that the original "pricePosition" bias produced. Genuine
 * coincidences happen, so this never throws — but a burst of them in
 * production logs is a regression signal.
 */
export function detectMirrorAnomaly(matrix: RetailMatrix, query?: string): void {
  const byCents = new Map<number, RetailStore[]>();
  for (const store of RETAIL_STORES) {
    const q = matrix[store];
    if (q.status !== 'ok' || q.priceZar == null || q.priceZar <= 0) continue;
    const cents = Math.round(q.priceZar * 100);
    const stores = byCents.get(cents) ?? [];
    stores.push(store);
    byCents.set(cents, stores);
  }
  for (const [cents, stores] of byCents) {
    if (stores.length < 2) continue;
    console.warn(
      JSON.stringify({
        event: 'matrix.cross_store_mirror',
        priceZar: cents / 100,
        stores,
        query: query ?? '',
      }),
    );
  }
}

/** Ergonomic compound: enforce + mirror-detect in one call. */
export function finaliseMatrix(
  matrix: RetailMatrix,
  opts: EnforceNoFabricationOptions = {},
): RetailMatrix {
  const out = enforceNoFabrication(matrix, opts);
  detectMirrorAnomaly(out, opts.query);
  return out;
}
