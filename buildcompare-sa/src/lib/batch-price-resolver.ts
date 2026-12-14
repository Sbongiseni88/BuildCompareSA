/**
 * Batch Price Resolver
 *
 * Resolves prices for a batch of materials efficiently:
 * 1. Matches materials against sa-market-knowledge (instant, no API call)
 * 2. Batches unknown materials into a single AI call
 *
 * This replaces the old pattern of firing N parallel API calls
 * (one per material), which caused rate-limiting for large BoQs.
 */

import { Material } from '@/types';
import {
    findProductKnowledge,
    SA_STORES,
    type ProductKnowledge,
} from '@/data/sa-market-knowledge';
import { groqClient, isGroqConfigured } from '@/lib/groq';
import { getDeepseekClient, checkDeepseekConfigured } from '@/lib/deepseek';
import {
    generateSearchString,
    normalizeMaterialName,
    shouldBypassRetailPricing,
} from '@/lib/boq-engine';
import {
    RETAIL_STORES,
    RETAIL_STORE_LABELS,
    ELECTRICAL_SPECIALIST_STORES,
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
import { estimatePgService, type PgServiceEstimate } from '@/lib/pg-services';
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
import fs from 'fs';
import os from 'os';
import path from 'path';

// ── Cache Settings ───────────────────────────────────────────────────────────

interface CachedBatchResult {
    /** Single indicative mid-market estimate (ZAR) — never a per-store spread. */
    estimateZar: number;
    laborEstimate: number;
    timestamp: number;
}

const AI_RESOLVED_CACHE = new Map<string, CachedBatchResult>();
const CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour

/**
 * Where the warm AI-estimate cache is persisted between invocations.
 *
 * This previously wrote into `.next/cache`, i.e. the BUILD OUTPUT directory.
 * Two problems: it treated a build artifact as a runtime data store (so a
 * rebuild or `.next` clean silently wiped it), and on Vercel/Lambda the
 * deployment filesystem is read-only, so every write threw and was swallowed
 * by the catch below — the cache never persisted in production at all.
 *
 * `os.tmpdir()` is the one writable location on those platforms (/tmp), and is
 * the correct home for regenerable scratch data. It is per-instance and
 * ephemeral, which matches what this cache actually is: a best-effort warm
 * start, never a source of truth.
 */
const cacheDir = path.join(os.tmpdir(), 'buildcompare-cache');
const cacheFilePath = path.join(cacheDir, 'ai-prices-cache.json');

function loadCacheFromFile() {
    try {
        if (fs.existsSync(cacheFilePath)) {
            const data = fs.readFileSync(cacheFilePath, 'utf8');
            const parsed = JSON.parse(data);
            if (typeof parsed === 'object' && parsed !== null) {
                const now = Date.now();
                for (const [key, val] of Object.entries(parsed)) {
                    const cachedVal = val as CachedBatchResult;
                    // Entries from the old format carried per-store quote
                    // arrays (fabricated spreads) — drop them on sight.
                    if (
                        typeof cachedVal.estimateZar === 'number' &&
                        cachedVal.estimateZar > 0 &&
                        now - cachedVal.timestamp < CACHE_TTL_MS
                    ) {
                        AI_RESOLVED_CACHE.set(key, cachedVal);
                    }
                }
                console.log(`💾 Loaded ${AI_RESOLVED_CACHE.size} cached AI estimates from file.`);
            }
        }
    } catch (err: any) {
        console.warn('Failed to load AI prices cache from file:', err.message);
    }
}

function saveCacheToFile() {
    try {
        fs.mkdirSync(cacheDir, { recursive: true });
        const obj: Record<string, CachedBatchResult> = {};
        const now = Date.now();
        for (const [key, val] of AI_RESOLVED_CACHE.entries()) {
            if (now - val.timestamp < CACHE_TTL_MS) {
                obj[key] = val;
            }
        }
        fs.writeFileSync(cacheFilePath, JSON.stringify(obj, null, 2), 'utf8');
    } catch (err: any) {
        console.warn('Failed to save AI prices cache to file:', err.message);
    }
}

// Load cache initially
loadCacheFromFile();

// ── Types ────────────────────────────────────────────────────────────────────

export interface BatchPriceResult {
    material: Material;
    quotes: BatchQuote[];
    bestPrice: BatchQuote | null;
    averagePrice: number;
    potentialSavings: number;
    source: 'cached-scrape' | 'market-knowledge' | 'ai-batch-estimate' | 'no-retail-pricing';
    laborEstimate: number;
    /**
     * Canonical 5-supplier matrix — same data as `quotes` but keyed by
     * store with N/A placeholders for any failed slot. Downstream
     * tender-grade exports (Excel) read from this field, not from `quotes`.
     */
    matrix: RetailMatrix;
    /** BCCEI tender category resolved for this material. */
    tenderCategory: BoqCategory;
    /**
     * Virtualized B2B site-operational service estimate for Preliminaries
     * lines (site offices, toilets, scaffolding, H&S allowances…). Clearly
     * labelled an indicative service rate — NEVER a retail price and never
     * part of the 5-store matrix.
     */
    pgService?: PgServiceEstimate | null;
    /**
     * Single indicative mid-market estimate (ZAR/unit) for lines the warm
     * price_cache could not verify. NEVER expanded into a per-store spread —
     * the 5-store matrix stays N/A until real scraped prices exist.
     */
    indicativeEstimateZar?: number | null;
    /** Audit trace for the indicative estimate's origin. */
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
        knowledgeMatched: number;
        aiEstimated: number;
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
 *    audit). With `allowEstimates: true` it's a no-op — used only by the
 *    explicit DEMO_ESTIMATED_PRICES path.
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
    opts: { allowEstimates: boolean; query: string },
): BatchPriceResult {
    const cleanMatrix = enforceNoFabrication(result.matrix, opts);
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
        quotes: opts.allowEstimates ? result.quotes : survivingQuotes,
        bestPrice: opts.allowEstimates ? result.bestPrice : best,
        averagePrice: opts.allowEstimates
            ? result.averagePrice
            : Math.round(avg * 100) / 100,
        potentialSavings: opts.allowEstimates ? result.potentialSavings : potentialSavings,
    };
}

// ── Tender helpers (matrix + BCCEI labour) ───────────────────────────────────

function buildMatrixFromQuotes(
    quotes: BatchQuote[],
    source: 'market-knowledge' | 'ai-batch-estimate' | 'live-scrape',
    query: string,
): RetailMatrix {
    const matrix = blankMatrix('not_found');
    for (const q of quotes) {
        if (q.store in matrix && q.price > 0) {
            matrix[q.store as RetailStore] = {
                store: q.store as RetailStore,
                storeName: RETAIL_STORE_LABELS[q.store as RetailStore] ?? q.storeName,
                priceZar: q.price,
                status: 'ok',
                source,
            };
        }
    }
    // Anti-bias telemetry: log any column we couldn't populate.
    for (const store of RETAIL_STORES) {
        if (matrix[store].status === 'N/A') logMatrixNa(store, 'not_found', query);
    }
    assertSymmetric(matrix);
    return matrix;
}

/**
 * Result for a line that must NOT carry retail prices (Preliminaries / P&G
 * allowances / structural summaries). Per the retail_matrix_normalization
 * skill, every store column is an honest `N/A` — fabricating a 5-store
 * spread here was the "Cashbuild always wins" bias bug. BCCEI labour still
 * resolves so the tender line remains costable.
 */
function buildNoRetailResult(material: Material): BatchPriceResult {
    const tenderCategory = resolveTenderCategory(material);
    // Preliminaries lines get costed against the B2B site-services rate book
    // (site offices, chemical toilets, scaffolding, H&S allowances…) instead
    // of fabricated retail columns. The 5-store matrix stays all-N/A.
    const pgService =
        tenderCategory === 'Preliminaries'
            ? estimatePgService(material.name, material.quantity)
            : null;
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
        pgService,
    };
}

/**
 * Build a result from REAL warm-cache prices (pipeline-scraped, independent
 * per store). Because these are genuine per-store quotes, crowning a cheapest
 * supplier here is honest — unlike the market-knowledge estimate path, which
 * fabricates a deterministic spread.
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

// ── Demo estimated per-store spread (Sev-1 quarantine, OFF by default) ───────

/**
 * DEMO MODE.
 *
 * When enabled, an indicative mid-market estimate is expanded into a
 * synthesized per-store spread so the price search and Excel export populate
 * for SMME demos instead of showing all-N/A. These values are NOT scraped
 * prices, never traceable to a retailer, and they were the root cause of the
 * "system serves fabricated quotes as if real" Sev-1 integrity violation
 * flagged in the pricing-loop truth-establishment brief.
 *
 * Defaults to **OFF**. The flag is opt-in only — set `DEMO_ESTIMATED_PRICES=true`
 * (or `=1`) to re-enable the synthesized spread for a controlled demo run.
 * Any other value (unset, empty, "false", "0", anything else) keeps the
 * loop strictly truthful: cache → market-knowledge → honest N/A with a
 * single labelled indicative estimate alongside.
 *
 * The strict path NEVER mirrors, copies, or interpolates a missing store
 * column. `enforceNoFabrication` in `retail-matrix.ts` enforces this at the
 * matrix boundary and downgrades any non-scraped "ok" cell to N/A.
 */
function demoEstimatesEnabled(): boolean {
    const v = (process.env.DEMO_ESTIMATED_PRICES ?? '').toLowerCase();
    return v === 'true' || v === '1';
}

/** Deterministic [-1, 1) jitter from a seed string — stable across requests. */
function seededJitter(seed: string): number {
    let h = 2166136261;
    for (let i = 0; i < seed.length; i++) {
        h ^= seed.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return ((h >>> 0) / 0xffffffff) * 2 - 1;
}

/** A store quotes a line only if it stocks that category (electrical specialists). */
function storeStocksCategory(store: RetailStore, category: BoqCategory): boolean {
    if (ELECTRICAL_SPECIALIST_STORES.has(store)) return category === 'Electrical';
    return true;
}

/**
 * Expand a single indicative estimate into per-store ESTIMATED quotes with
 * per-item + per-store variance. Electrical specialists (Voltex/ABB) only
 * appear on Electrical lines.
 */
function buildEstimatedQuotes(
    material: Material,
    baseEstimate: number,
    tenderCategory: BoqCategory,
    labour: number,
): BatchQuote[] {
    const searchTerm = scrapeQueryFor(material);
    const quotes: BatchQuote[] = [];
    for (const store of RETAIL_STORES) {
        if (!storeStocksCategory(store, tenderCategory)) continue;
        const sp = SA_STORES.find(s => s.id === store);
        // Small market-position tilt (±~1%) + dominant per-(item,store) jitter
        // (±~8%) so no single store wins every line.
        const positionFactor = (sp?.pricePosition ?? 0) * 0.04;
        const jitter = seededJitter(`${material.name}|${store}`) * 0.08;
        const price = Math.round(baseEstimate * (1 + positionFactor + jitter) * 100) / 100;
        if (price <= 0) continue;
        quotes.push({
            store,
            storeName: RETAIL_STORE_LABELS[store],
            storeType: sp?.type || 'chain',
            price,
            priceConfidence: 'low',
            inStock: true,
            url: sp
                ? sp.searchUrl.replace('{query}', encodeURIComponent(searchTerm))
                : `https://www.google.com/search?q=${encodeURIComponent(searchTerm)}`,
            distance: Math.round(3 + Math.abs(seededJitter(`d|${material.name}|${store}`)) * 14),
            deliveryCost: sp?.deliveryCostRange[0] ?? 0,
            laborEstimate: labour,
        });
    }
    return quotes.sort((a, b) => a.price - b.price);
}

/**
 * Assemble a full BatchPriceResult from an indicative estimate using the
 * per-store demo spread. Shares the labelling (indicativeEstimateZar +
 * estimateBasis) so the UI still flags these as estimates.
 */
function buildEstimatedResult(
    material: Material,
    baseEstimate: number,
    source: 'market-knowledge' | 'ai-batch-estimate',
    labour: number,
    estimateBasis: string,
): BatchPriceResult {
    const tenderCategory = resolveTenderCategory(material);
    const quotes = buildEstimatedQuotes(material, baseEstimate, tenderCategory, labour);
    const matrix = buildMatrixFromQuotes(quotes, source, material.name);
    const best = quotes[0] ?? null;
    const avg = quotes.length ? quotes.reduce((s, q) => s + q.price, 0) / quotes.length : 0;
    return {
        material,
        quotes,
        bestPrice: best,
        averagePrice: Math.round(avg * 100) / 100,
        potentialSavings: best ? Math.round((avg - best.price) * material.quantity * 100) / 100 : 0,
        source,
        laborEstimate: labour,
        matrix,
        tenderCategory,
        bccei: bcceiForMaterial(material),
        indicativeEstimateZar: baseEstimate,
        estimateBasis,
    };
}

// ── Market Knowledge Resolver (no API call) ──────────────────────────────────

/**
 * Knowledge hits yield ONE indicative mid-market estimate — never a per-store
 * spread. The old implementation multiplied the midpoint by each store's
 * `pricePosition`, which deterministically crowned Cashbuild on every line
 * (the fabricated "742.35 repeating" curve). Store columns now stay N/A
 * until the price_cache pipeline has real scraped prices for them.
 */
function resolveFromKnowledge(
    material: Material,
    knowledge: ProductKnowledge,
): BatchPriceResult {
    const [minBase, maxBase] = knowledge.priceRange;
    const midBase = (minBase + maxBase) / 2;

    // Brand/grade detection still refines the single estimate.
    const nameLC = material.name.toLowerCase();
    let brandMultiplier = 1.0;
    let gradMultiplier = 1.0;

    for (const brand of knowledge.brands) {
        if (nameLC.includes(brand.name.toLowerCase())) {
            brandMultiplier = 1 + (brand.tier * 0.1);
            break;
        }
    }
    for (const variant of knowledge.variants) {
        if (nameLC.includes(variant.name.toLowerCase())) {
            gradMultiplier = variant.priceMultiplier;
            break;
        }
    }

    const raw = midBase * brandMultiplier * gradMultiplier;
    const estimate = Math.round(Math.max(minBase * 0.9, Math.min(maxBase * 1.1, raw)) * 100) / 100;
    const labour = Math.round((knowledge.laborPerUnit[0] + knowledge.laborPerUnit[1]) / 2);

    // DEMO: expand the indicative estimate into a per-store spread so the
    // comparison populates. Real cached scrapes already took priority upstream.
    if (demoEstimatesEnabled()) {
        return buildEstimatedResult(
            material,
            estimate,
            'market-knowledge',
            labour,
            `Estimated from SA market range R${minBase}–R${maxBase} (${knowledge.category}); ` +
            `per-store figures are indicative estimates, not scraped prices.`,
        );
    }

    const matrix = blankMatrix('not_found');
    for (const store of RETAIL_STORES) logMatrixNa(store, 'not_found', material.name);
    assertSymmetric(matrix);

    return {
        material,
        quotes: [],
        bestPrice: null,
        averagePrice: 0,
        potentialSavings: 0,
        source: 'market-knowledge',
        laborEstimate: labour,
        matrix,
        tenderCategory: resolveTenderCategory(material),
        bccei: bcceiForMaterial(material),
        indicativeEstimateZar: estimate,
        estimateBasis:
            `Indicative SA market range R${minBase}–R${maxBase} (${knowledge.category}); ` +
            `not store-verified — supplier columns stay N/A until the price pipeline scrapes them.`,
    };
}

// ── AI Batch Estimate (single API call for unknowns) ─────────────────────────

/**
 * One indicative mid-market estimate per unknown item — the AI is no longer
 * asked to invent a 5-store comparison (LLM store spreads were fabricated
 * data wearing a price tag). Store columns stay N/A; the estimate is
 * labelled and excluded from "Cheapest Supplier" logic everywhere.
 */
async function batchAIEstimate(materials: Material[]): Promise<Map<string, BatchPriceResult>> {
    const results = new Map<string, BatchPriceResult>();
    if (materials.length === 0) return results;

    // Build the batch prompt — pre-normalise each query so the LLM
    // sees the same canonical text the scraper sees (consistent matching).
    const itemList = materials
        .map((m, i) => `${i + 1}. "${scrapeQueryFor(m)}" (qty: ${m.quantity} ${m.unit})`)
        .join('\n');

    const prompt = `You are a South African building materials pricing expert.
For each item below, estimate ONE typical mid-market retail price in ZAR
(2024-2026 SA hardware retail). Do NOT invent per-store price differences.

Items to price:
${itemList}

Return JSON:
{
  "estimates": [
    {
      "itemIndex": 1,
      "product": "Standardized product name",
      "typicalPrice": 95.00,
      "laborEstimate": 25.00
    }
  ]
}

CRITICAL:
- typicalPrice = a single realistic mid-market ZAR float per unit.
- laborEstimate = estimated installation labor cost per unit in ZAR.
- If you cannot price an item reliably, OMIT it from "estimates".
- Return ONLY valid JSON. No markdown.`;

    let rawContent: string | null = null;
    let usedModel = '';

    // Step 1: Try DeepSeek first (Primary)
    if (checkDeepseekConfigured()) {
        try {
            console.log('Attempting batch AI estimate via DeepSeek (Primary)...');
            const client = getDeepseekClient();
            const res = await client.chat.completions.create({
                messages: [{ role: 'system', content: prompt }],
                model: 'deepseek-chat',
                temperature: 0.1,
                response_format: { type: 'json_object' },
            });
            rawContent = res.choices[0]?.message?.content || null;
            usedModel = 'deepseek';
        } catch (err: any) {
            console.warn('DeepSeek batch estimate failed, falling back to Groq:', err.message);
        }
    }

    // Step 2: Try Groq if DeepSeek failed or was not configured (Secondary/Fallback)
    if (!rawContent && isGroqConfigured) {
        try {
            console.log('Attempting batch AI estimate via Groq (Secondary)...');
            const res = await groqClient.chat.completions.create({
                messages: [{ role: 'system', content: prompt }],
                model: 'llama-3.3-70b-versatile',
                temperature: 0.1,
                response_format: { type: 'json_object' },
            });
            rawContent = res.choices[0]?.message?.content || null;
            usedModel = 'groq';
        } catch (err: any) {
            console.error('Groq fallback batch estimate failed:', err.message);
        }
    }

    if (!rawContent) {
        console.warn('Both Groq and DeepSeek AI estimators failed or were unconfigured.');
        return results;
    }

    try {
        const parsed = JSON.parse(rawContent);
        const estimates = Array.isArray(parsed.estimates) ? parsed.estimates : [];

        for (const est of estimates) {
            const idx = (est.itemIndex || 1) - 1;
            if (idx < 0 || idx >= materials.length) continue;

            const material = materials[idx];
            const estimate = typeof est.typicalPrice === 'number' && est.typicalPrice > 0
                ? Math.round(est.typicalPrice * 100) / 100
                : null;
            if (estimate == null) continue;

            const labour = typeof est.laborEstimate === 'number' ? est.laborEstimate : 0;

            if (demoEstimatesEnabled()) {
                results.set(
                    material.id,
                    buildEstimatedResult(
                        material,
                        estimate,
                        'ai-batch-estimate',
                        labour,
                        `Estimated from a single AI mid-market figure (${usedModel}); ` +
                        `per-store figures are indicative estimates, not scraped prices.`,
                    ),
                );
            } else {
                const matrix = blankMatrix('not_found');
                for (const store of RETAIL_STORES) logMatrixNa(store, 'not_found', material.name);
                assertSymmetric(matrix);

                results.set(material.id, {
                    material,
                    quotes: [],
                    bestPrice: null,
                    averagePrice: 0,
                    potentialSavings: 0,
                    source: 'ai-batch-estimate',
                    laborEstimate: labour,
                    matrix,
                    tenderCategory: resolveTenderCategory(material),
                    bccei: bcceiForMaterial(material),
                    indicativeEstimateZar: estimate,
                    estimateBasis:
                        `Single AI mid-market estimate (${usedModel}); not store-verified — ` +
                        `supplier columns stay N/A until the price pipeline scrapes them.`,
                });
            }

            // Store in cache
            const cacheKey = normalizeMaterialName(material.name);
            AI_RESOLVED_CACHE.set(cacheKey, {
                estimateZar: estimate,
                laborEstimate: labour,
                timestamp: Date.now(),
            });
        }

        if (estimates.length > 0) {
            saveCacheToFile();
        }
    } catch (err) {
        console.error(`Failed to parse AI batch results (source: ${usedModel}):`, err);
    }

    return results;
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
    const knowledgeResults: BatchPriceResult[] = [];
    const nonRetailResults = new Map<string, BatchPriceResult>();
    const cachedResults = new Map<string, BatchPriceResult>();
    const unknowns: Material[] = [];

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
        console.warn('price_cache lookup failed — falling back to knowledge/AI:', err);
    }

    // Phase 2: Market knowledge / in-memory AI cache for the cache-misses.
    for (const material of priceable) {
        if (cachedResults.has(material.id)) continue;

        const searchTerm = material.search_string || material.name;
        const knowledge = findProductKnowledge(searchTerm) || findProductKnowledge(material.name);

        if (knowledge) {
            knowledgeResults.push(resolveFromKnowledge(material, knowledge));
        } else {
            const cacheKey = normalizeMaterialName(material.name);
            const cached = AI_RESOLVED_CACHE.get(cacheKey);
            const now = Date.now();
            if (cached && (now - cached.timestamp < CACHE_TTL_MS)) {
                if (demoEstimatesEnabled()) {
                    knowledgeResults.push(
                        buildEstimatedResult(
                            material,
                            cached.estimateZar,
                            'ai-batch-estimate',
                            cached.laborEstimate,
                            'Estimated from a cached AI mid-market figure; ' +
                            'per-store figures are indicative estimates, not scraped prices.',
                        ),
                    );
                } else {
                    // Replay the cached single indicative estimate — store
                    // columns stay N/A, exactly like a fresh AI estimate.
                    const matrix = buildMatrixFromQuotes([], 'ai-batch-estimate', material.name);
                    knowledgeResults.push({
                        material,
                        quotes: [],
                        bestPrice: null,
                        averagePrice: 0,
                        potentialSavings: 0,
                        source: 'ai-batch-estimate',
                        laborEstimate: cached.laborEstimate,
                        matrix,
                        tenderCategory: resolveTenderCategory(material),
                        bccei: bcceiForMaterial(material),
                        indicativeEstimateZar: cached.estimateZar,
                        estimateBasis:
                            'Single AI mid-market estimate (cached); not store-verified — ' +
                            'supplier columns stay N/A until the price pipeline scrapes them.',
                    });
                }
            } else {
                unknowns.push(material);
            }
        }
    }

    // Phase 3: Batch AI estimate for unknowns (max 1 API call)
    // Limit batch size to 30 items to stay within token limits
    const aiResults = new Map<string, BatchPriceResult>();
    if (unknowns.length > 0) {
        const batches: Material[][] = [];
        for (let i = 0; i < unknowns.length; i += 30) {
            batches.push(unknowns.slice(i, i + 30));
        }

        const batchPromises = batches.map(batch => batchAIEstimate(batch));
        const allBatchResults = await Promise.all(batchPromises);
        for (const batchResults of allBatchResults) {
            for (const [id, result] of batchResults) {
                aiResults.set(id, result);
            }
        }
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

        const knResult = knowledgeResults.find(r => r.material.id === material.id);
        if (knResult) {
            allResults.push(knResult);
            continue;
        }

        const aiResult = aiResults.get(material.id);
        if (aiResult) {
            allResults.push(aiResult);
            continue;
        }

        // Neither matched — every column is N/A but labour still resolves.
        failed++;
        const matrix = buildMatrixFromQuotes([], 'ai-batch-estimate', material.name);
        const bccei = bcceiForMaterial(material);
        allResults.push({
            material,
            quotes: [],
            bestPrice: null,
            averagePrice: 0,
            potentialSavings: 0,
            source: 'ai-batch-estimate',
            laborEstimate: 0,
            matrix,
            tenderCategory: resolveTenderCategory(material),
            bccei,
        });
    }

    // Absolute zero-fabrication guard — runs over EVERY result before
    // the response leaves the resolver. In demo mode (`allowEstimates`)
    // the guard is a no-op; in strict mode any "ok" cell that didn't
    // come from a verified per-store scrape is downgraded to N/A and
    // the quotes/best/avg/savings recomputed to match. This is the
    // single seam that enforces the contract regardless of which
    // upstream branch produced the result.
    const allowEstimates = demoEstimatesEnabled();
    const guardedResults = allResults.map((r) =>
        applyIntegrityGuard(r, { allowEstimates, query: r.material.name }),
    );

    const knowledgeMatchedCount = guardedResults.filter(r => r.source === 'market-knowledge').length;
    const aiEstimatedCount = guardedResults.filter(
        r => r.source === 'ai-batch-estimate' && (r.indicativeEstimateZar ?? 0) > 0,
    ).length;

    return {
        results: guardedResults,
        stats: {
            total: materials.length,
            knowledgeMatched: knowledgeMatchedCount,
            aiEstimated: aiEstimatedCount,
            failed,
            nonRetail: nonRetailResults.size,
            cached: cachedResults.size,
        },
    };
}
