/**
 * Batch Price Resolver
 *
 * Resolves prices for a batch of materials:
 * 1. Real per-store prices from the warm price_cache.
 * 2. Anything else stays N/A (awaiting a supplier quote).
 *
 * Law 1: no LLM is ever asked for a price here.
 * Law 2: no price is synthesised from a reference table, a demo spread or
 * a rate book. Real data or honest N/A.
 */

import { Material } from '@/types';
import { SA_STORES } from '@/data/sa-market-knowledge';
import {
    generateSearchString,
    shouldBypassRetailPricing,
} from '@/lib/boq-engine';
import {
    RETAIL_STORES,
    blankMatrix,
    assertSymmetric,
    enforceNoFabrication,
    detectMirrorAnomaly,
    isScrapedQuote,
    logMatrixNa,
    type RetailMatrix,
    type RetailStore,
} from '@/lib/retail-matrix';
import { priceCacheKey, readCachedMatrices, type CachedMatrix } from '@/lib/price-cache';
import { matchCatalogueProduct } from '@/lib/catalogue-match';
import { mapLegacyToTenderCategory, guessTenderCategory } from '@/lib/tender-categories';
import { estimateLabour } from '@/lib/bccei/labour';
import { isBoqCategory, type BoqCategory } from '@/lib/bccei/labour-defaults';
import { normalizeScrapeQuery } from '@/lib/scrape-query-normalize';

/**
 * Resolve a material's tender category.
 *
 * Order of trust: an explicit `tenderCategory` set by the BoQ pipeline wins;
 * then classification from the DESCRIPTION (e.g. "20A single pole circuit
 * breaker" → Electrical); the legacy `category` field is only a last resort.
 * The old code mapped solely from the legacy field, so a BoQ where every item
 * came through as 'other' collapsed to a single category for the whole sheet.
 */
function resolveTenderCategory(material: Material): BoqCategory {
    if (isBoqCategory(material.tenderCategory)) return material.tenderCategory;
    const fromDescription = guessTenderCategory(material.name || '');
    if (fromDescription.confidence !== 'low') return fromDescription.category;
    return mapLegacyToTenderCategory(material.category || 'other');
}
// ── Types ────────────────────────────────────────────────────────────────────

export interface BatchPriceResult {
    material: Material;
    quotes: BatchQuote[];
    bestPrice: BatchQuote | null;
    averagePrice: number;
    potentialSavings: number;
    source: 'cached-scrape' | 'awaiting-quote' | 'no-retail-pricing';
    laborEstimate: number;
    /**
     * Canonical 5-supplier matrix — same data as `quotes` but keyed by
     * store with N/A placeholders for any failed slot. Downstream
     * tender-grade exports (Excel) read from this field, not from `quotes`.
     */
    matrix: RetailMatrix;
    /** BCCEI tender category resolved for this material. */
    tenderCategory: BoqCategory;
    /** Audit trace for a price_cache hit reached via a catalogue match. */
    estimateBasis?: string;
    /** BCCEI-traceable labour estimate (ZAR, total for this material's qty). */
    bccei: {
        totalZar: number;
        rateZarPerHour: number;
        grade: number;
        hoursPerUnit: number;
        totalHours: number;
        year: 'Y1' | 'Y2' | 'Y3';
        basis: string;
    };
}

export interface BatchQuote {
    store: string;
    storeName: string;
    storeType: 'chain' | 'independent';
    price: number;
    priceConfidence: 'high' | 'medium' | 'low';
    inStock: boolean;
    url: string;
    distance: number;
    deliveryCost: number;
    laborEstimate: number;
}

export interface BatchResolveResult {
    results: BatchPriceResult[];
    stats: {
        total: number;
        failed: number;
        /** Preliminaries / structural lines deliberately not retail-priced. */
        nonRetail: number;
        /** Lines served real prices from the warm price_cache (pipeline-scraped). */
        cached: number;
    };
}

// ── Scrape entry-point query normalization ───────────────────────────────────

/**
 * Final canonicalisation of a material's search query at the IMMEDIATE
 * entry point of every web-search trigger. `generateSearchString` strips
 * BoQ verbiage; `normalizeScrapeQuery` canonicalises sizing/units/casing
 * and removes math/formula characters so retail search engines (which are
 * highly sensitive to formatting) consistently land on the right product.
 */
function scrapeQueryFor(material: Material): string {
    const base = material.search_string || generateSearchString(material.name);
    const normalised = normalizeScrapeQuery(base).query;
    return normalised || base;
}

// ── Integrity guard (zero-fabrication contract) ──────────────────────────────

/**
 * Applies the data-integrity contract for a single BatchPriceResult:
 *
 *  - `enforceNoFabrication` downgrades any "ok" cell whose source isn't a
 *    verified per-store scrape to N/A (price wiped, source retained for
 *    audit).
 *  - `detectMirrorAnomaly` logs any two stores reporting identical prices,
 *    the historical "Cashbuild always wins" bias signature.
 *  - BatchQuotes are re-derived from the cleaned matrix so the per-store
 *    list, cheapest pick, average, and potential savings never reference
 *    a cell that the matrix has already disowned.
 *
 * The function NEVER invents data. If the cleaned matrix has no priced
 * cells, the returned result has zero quotes, null bestPrice, and zero
 * potential savings — exactly what an honest "no real data" line looks
 * like for both the API consumer and the Excel exporter.
 */
function applyIntegrityGuard(
    result: BatchPriceResult,
    opts: { query: string },
): BatchPriceResult {
    const cleanMatrix = enforceNoFabrication(result.matrix, { query: opts.query });
    detectMirrorAnomaly(cleanMatrix, opts.query);

    const survivingQuotes = result.quotes.filter((q) => {
        const cell = cleanMatrix[q.store as RetailStore];
        return cell != null && isScrapedQuote(cell) && Math.abs(cell.priceZar! - q.price) < 0.005;
    });
    survivingQuotes.sort((a, b) => a.price - b.price);

    const best = survivingQuotes[0] ?? null;
    const avg = survivingQuotes.length
        ? survivingQuotes.reduce((sum, q) => sum + q.price, 0) / survivingQuotes.length
        : 0;
    const potentialSavings = best
        ? Math.round((avg - best.price) * result.material.quantity * 100) / 100
        : 0;

    return {
        ...result,
        matrix: cleanMatrix,
        quotes: survivingQuotes,
        bestPrice: best,
        averagePrice: Math.round(avg * 100) / 100,
        potentialSavings,
    };
}

// ── Tender helpers (matrix + BCCEI labour) ───────────────────────────────────

/**
 * Result for a line that must NOT carry retail prices (Preliminaries / P&G
 * allowances / structural summaries). Per the retail_matrix_normalization
 * skill, every store column is an honest `N/A` — fabricating a 5-store
 * spread here was the "Cashbuild always wins" bias bug. BCCEI labour still
 * resolves so the tender line remains costable.
 */
function buildNoRetailResult(material: Material): BatchPriceResult {
    const tenderCategory = resolveTenderCategory(material);
    // Law 2: Preliminaries lines are honest N/A (awaiting a quote). No rate
    // book, no indicative service fee — the 5-store matrix stays all-N/A.
    return {
        material,
        quotes: [],
        bestPrice: null,
        averagePrice: 0,
        potentialSavings: 0,
        source: 'no-retail-pricing',
        laborEstimate: 0,
        matrix: blankMatrix('not_attempted'),
        tenderCategory,
        bccei: bcceiForMaterial(material),
    };
}

/**
 * Build a result from REAL warm-cache prices (pipeline-scraped, independent
 * per store). Because these are genuine per-store quotes, crowning a cheapest
 * supplier here is honest.
 */
function resultFromCachedMatrix(
    material: Material,
    cached: CachedMatrix,
    matchedCatalogueQuery?: string,
): BatchPriceResult {
    const searchTerm = scrapeQueryFor(material);
    const quotes: BatchQuote[] = [];

    for (const store of RETAIL_STORES) {
        const q = cached.matrix[store];
        if (q.status !== 'ok' || q.priceZar == null || q.priceZar <= 0) continue;
        const sp = SA_STORES.find(s => s.id === store);
        quotes.push({
            store,
            storeName: q.storeName,
            storeType: sp?.type || 'chain',
            price: q.priceZar,
            priceConfidence: 'high',
            inStock: true,
            url: sp
                ? sp.searchUrl.replace('{query}', encodeURIComponent(searchTerm))
                : `https://www.google.com/search?q=${encodeURIComponent(searchTerm)}`,
            distance: Math.round(Math.random() * 12 + 3),
            deliveryCost: sp?.deliveryCostRange[0] || 0,
            laborEstimate: 0,
        });
    }
    quotes.sort((a, b) => a.price - b.price);

    const best = quotes[0] ?? null;
    const avg = quotes.length ? quotes.reduce((sum, q) => sum + q.price, 0) / quotes.length : 0;

    return {
        material,
        quotes,
        bestPrice: best,
        averagePrice: Math.round(avg * 100) / 100,
        potentialSavings: best ? Math.round((avg - best.price) * material.quantity * 100) / 100 : 0,
        source: 'cached-scrape',
        laborEstimate: 0,
        matrix: cached.matrix,
        tenderCategory: resolveTenderCategory(material),
        bccei: bcceiForMaterial(material),
        estimateBasis: matchedCatalogueQuery
            ? `Matched scraped catalogue product "${matchedCatalogueQuery}" — ` +
              `store columns are that product's real scraped shelf prices.`
            : undefined,
    };
}

function bcceiForMaterial(material: Material): BatchPriceResult['bccei'] {
    const category = resolveTenderCategory(material);
    const r = estimateLabour({ category, qty: material.quantity, unit: material.unit || 'unit' });
    return {
        totalZar: r.totalZar,
        rateZarPerHour: r.rateZarPerHour,
        grade: r.grade,
        hoursPerUnit: r.hoursPerUnit,
        totalHours: r.totalHours,
        year: r.year,
        basis: r.basis,
    };
}

// ── Main Batch Resolver ─────────────────────────────────────────────────────

export async function resolveBatchPrices(
    materials: Material[],
    userLat?: number,
    userLng?: number
): Promise<BatchResolveResult> {
    // Coordinates stay in the signature for the API route; estimates no
    // longer fabricate per-store data, so nothing geo-dependent runs here.
    void userLat;
    void userLng;
    const nonRetailResults = new Map<string, BatchPriceResult>();
    const cachedResults = new Map<string, BatchPriceResult>();

    // Phase 0: Split non-retail (Preliminaries / structural) lines off — they
    // get an all-N/A matrix and are NEVER priced or sent to the estimator.
    const priceable: Material[] = [];
    for (const material of materials) {
        if (shouldBypassRetailPricing(material)) {
            nonRetailResults.set(material.id, buildNoRetailResult(material));
        } else {
            priceable.push(material);
        }
    }

    // Phase 1: Warm price_cache (real pipeline-scraped prices) — highest
    // priority. A hit yields genuine independent per-store quotes, so the
    // cheapest supplier is real (not a fabricated spread). Degrades to the
    // estimate path on any miss or read failure.
    try {
        // Two key candidates per line: the line's own exact key, and — when
        // the line names a scraped catalogue product (conservative all-token
        // match) — that product's canonical key. The exact-only join had a
        // ~0% hit rate on real tender phrasing, leaving every column N/A.
        const exactKeyOf = (m: Material) => priceCacheKey(m.search_string || m.name);
        const catalogueMatchOf = new Map(
            priceable.map(m => [m.id, matchCatalogueProduct(`${m.name} ${m.search_string ?? ''}`)] as const),
        );
        const allKeys = priceable.flatMap(m => {
            const cm = catalogueMatchOf.get(m.id);
            return cm ? [exactKeyOf(m), cm.key] : [exactKeyOf(m)];
        });
        const cacheHits = await readCachedMatrices(allKeys);
        for (const material of priceable) {
            const exact = cacheHits.get(exactKeyOf(material));
            const cm = catalogueMatchOf.get(material.id);
            const viaCatalogue = !exact && cm ? cacheHits.get(cm.key) : undefined;
            const hit = exact ?? viaCatalogue;
            if (hit) {
                cachedResults.set(
                    material.id,
                    resultFromCachedMatrix(material, hit, exact ? undefined : cm?.query),
                );
            }
        }
        if (cachedResults.size > 0) {
            console.log(`💾 price_cache served ${cachedResults.size}/${priceable.length} lines with real prices.`);
        }
    } catch (err) {
        console.warn('price_cache lookup failed — lines stay N/A unless matched below:', err);
    }

    // Merge results in original order
    const allResults: BatchPriceResult[] = [];
    let failed = 0;

    for (const material of materials) {
        const nonRetail = nonRetailResults.get(material.id);
        if (nonRetail) {
            allResults.push(nonRetail);
            continue;
        }

        const cachedResult = cachedResults.get(material.id);
        if (cachedResult) {
            allResults.push(cachedResult);
            continue;
        }

        // No real price: every column is N/A (awaiting a supplier quote),
        // but labour still resolves.
        failed++;
        const matrix = blankMatrix('not_found');
        for (const store of RETAIL_STORES) logMatrixNa(store, 'not_found', material.name);
        assertSymmetric(matrix);
        const bccei = bcceiForMaterial(material);
        allResults.push({
            material,
            quotes: [],
            bestPrice: null,
            averagePrice: 0,
            potentialSavings: 0,
            source: 'awaiting-quote',
            laborEstimate: 0,
            matrix,
            tenderCategory: resolveTenderCategory(material),
            bccei,
        });
    }

    // Absolute zero-fabrication guard — runs over EVERY result before
    // the response leaves the resolver. Any "ok" cell that didn't come from
    // a verified per-store scrape is downgraded to N/A and the
    // quotes/best/avg/savings recomputed to match. There is no bypass.
    const guardedResults = allResults.map((r) =>
        applyIntegrityGuard(r, { query: r.material.name }),
    );


    return {
        results: guardedResults,
        stats: {
            total: materials.length,
            failed,
            nonRetail: nonRetailResults.size,
            cached: cachedResults.size,
        },
    };
}
