/**
 * @jest-environment node
 */
/**
 * Regression guard for the two pricing laws.
 *
 *   Law 1: the AI matches; the database prices. No prompt sent to an AI
 *          provider may ask for a price, cost, rate, rand or ZAR amount.
 *   Law 2: real data or honest N/A. A Preliminaries line coming out of the
 *          /api/prices/boq-batch resolver carries no number in any price slot.
 *
 * The prompt scan parses every non-test source file under src/ with the
 * TypeScript compiler and inspects its string and template literals, so a
 * new prompt cannot slip past it by living in a new file.
 */

import fs from 'fs';
import path from 'path';
import ts from 'typescript';

// The resolver imports the Supabase client for the price_cache read; return
// no rows so every line is resolved without network.
jest.mock('@supabase/supabase-js', () => ({
    createClient: () => ({
        from: () => ({ select: () => ({ in: () => Promise.resolve({ data: [], error: null }) }) }),
    }),
}));

import { resolveBatchPrices } from '../batch-price-resolver';
import { RETAIL_STORES } from '../retail-matrix';
import type { Material } from '@/types';

// ── Prompt discovery ─────────────────────────────────────────────────────────

const SRC_ROOT = path.resolve(__dirname, '..', '..');

/** A file that talks to an AI provider (directly or via the shared chain). */
const AI_CALLER = /ai-chain|\/deepseek'|\/groq'|chat\.completions\.create|runBoqCompletion/;

/** A literal that reads like an LLM instruction, wherever it lives. */
const PROMPT_LIKE =
    /\bYou are\b|Return (?:ONLY )?(?:a )?(?:valid )?JSON|ONLY RETURN VALID JSON|Respond with ONLY|OUTPUT CONTRACT/i;

function listSourceFiles(dir: string): string[] {
    const out: string[] = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            if (entry.name === '__tests__' || entry.name === 'node_modules') continue;
            out.push(...listSourceFiles(full));
        } else if (/\.(ts|tsx)$/.test(entry.name) && !/\.(test|spec)\.tsx?$/.test(entry.name)) {
            out.push(full);
        }
    }
    return out;
}

/** Every string / template literal in a file, template holes as `${}`. */
function literalsOf(file: string): string[] {
    const text = fs.readFileSync(file, 'utf8');
    const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
    const found: string[] = [];
    const visit = (node: ts.Node) => {
        if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
            found.push(node.text);
        } else if (ts.isTemplateExpression(node)) {
            found.push(
                node.head.text + node.templateSpans.map((s) => '${}' + s.literal.text).join(''),
            );
        }
        ts.forEachChild(node, visit);
    };
    visit(sf);
    return found;
}

interface Prompt {
    file: string;
    text: string;
}

function discoverPrompts(): Prompt[] {
    const prompts: Prompt[] = [];
    for (const file of listSourceFiles(SRC_ROOT)) {
        const source = fs.readFileSync(file, 'utf8');
        const isAiCaller = AI_CALLER.test(source);
        for (const lit of literalsOf(file)) {
            // In AI-calling files every sentence-sized literal may reach the
            // model; elsewhere only literals that read like an instruction.
            if ((isAiCaller && lit.length >= 40) || PROMPT_LIKE.test(lit)) {
                prompts.push({ file: path.relative(SRC_ROOT, file), text: lit });
            }
        }
    }
    return prompts;
}

// ── The rule ────────────────────────────────────────────────────────────────

const MONEY = String.raw`(?:prices?|pricing|costs?|rates?|ZAR|rands?|amounts?|fees?|R\s?\d)`;

/** Patterns that ask a model to produce (not copy) a money value. */
const ASKS_FOR_A_PRICE: RegExp[] = [
    // "estimate a realistic price", "typical mid-market retail price", "calculate labour cost"
    new RegExp(
        String.raw`\b(?:estimat\w*|guess\w*|predict\w*|approximat\w*|calculat\w*|realistic|typical|mid-market|benchmark\w*|infer\w*|suggest\w*)\b[^.\n]{0,60}\b` +
            MONEY,
        'i',
    ),
    // "price ... estimate", "cost estimate"
    new RegExp(String.raw`\b` + MONEY + String.raw`\b[^.\n]{0,30}\bestimat\w*`, 'i'),
    // Any request phrased in a currency
    /\bin ZAR\b|\bSouth African Rands?\b|\bin rands?\b/i,
    // JSON keys that only exist to carry a model-made money value
    /"(?:basePrice|typicalPrice|estimatedPrice|priceEstimate|costEstimate|laborCostEstimate|laborEstimate|labourEstimate|unitRate)"\s*:/i,
];

function asksForPrice(text: string): RegExp | null {
    return ASKS_FOR_A_PRICE.find((re) => re.test(text)) ?? null;
}

describe('Law 1: no AI prompt asks for a price', () => {
    const prompts = discoverPrompts();

    it('discovers the real prompts (the scan is not vacuous)', () => {
        const joined = prompts.map((p) => p.text).join('\n');
        // BoQ extraction contract, the BoQ generator and the scrape extractors.
        expect(joined).toMatch(/Tender-grade South African BoQ parser/);
        expect(joined).toMatch(/generate a comprehensive Bill of Quantities/);
        expect(joined).toMatch(/pricing data extractor/);
        expect(prompts.length).toBeGreaterThanOrEqual(8);
    });

    it('the rule catches the prompts that were removed in task 003', () => {
        const removed = [
            // /api/estimate
            '3. "basePrice": A realistic, highly accurate estimated price in ZAR (South African Rands) for a typical unit of this item.',
            // batchAIEstimate in batch-price-resolver.ts
            'For each item below, estimate ONE typical mid-market retail price in ZAR',
            '- laborEstimate = estimated installation labor cost per unit in ZAR.',
            // /api/prices/live
            '"laborCostEstimate": 150.0 // Estimate the installation labor cost for this item in ZAR based on SA rates',
            // /api/v1/estimator/boq
            'Calculate realistic "laborCostEstimate" in ZAR for each item based on Gauteng benchmarks (e.g., Bricklaying: ~R120/m²',
        ];
        for (const text of removed) expect(asksForPrice(text)).not.toBeNull();
    });

    it('the rule still allows copying a price printed on a document', () => {
        const allowed = [
            'Extract all relevant product prices from this text.',
            '"price" is copied from the text exactly as printed, as a float (123.45), never a string.',
            'Prices MUST be floats. No strings. No currency symbols.',
            'All numbers are plain floats: no currency symbols, no thousands separators.',
        ];
        for (const text of allowed) expect(asksForPrice(text)).toBeNull();
    });

    it('no prompt in src/ asks a model for a price, cost, rate, rand or ZAR value', () => {
        const offenders = prompts
            .map((p) => ({ ...p, rule: asksForPrice(p.text) }))
            .filter((p) => p.rule !== null)
            .map((p) => `${p.file}: /${p.rule!.source}/ matched in: ${p.text.slice(0, 160)}`);
        expect(offenders).toEqual([]);
    });
});

// ── Law 2: Preliminaries lines are N/A ───────────────────────────────────────

/** Every positive number in an object, by path, skipping given subtrees. */
function positiveNumbers(value: unknown, skip: Set<string>, at = ''): string[] {
    if (typeof value === 'number') return value > 0 ? [at] : [];
    if (value === null || typeof value !== 'object') return [];
    return Object.entries(value as Record<string, unknown>).flatMap(([k, v]) =>
        skip.has(k) ? [] : positiveNumbers(v, skip, at ? `${at}.${k}` : k),
    );
}

describe('Law 2: /api/prices/boq-batch resolver returns N/A for Preliminaries', () => {
    // The descriptions the removed P&G rate book used to price in ZAR.
    const prelims: Material[] = [
        'Allow for site establishment and offices',
        'Provide chemical toilets for the duration of the works',
        'Scaffolding to external elevations',
        'Health and Safety officer as per OHS Act',
        'Site security for the duration of the contract',
        'Allow for site supervision',
    ].map((name, i) => ({
        id: `prelim-${i}`,
        name,
        category: 'other',
        tenderCategory: 'Preliminaries',
        quantity: 6,
        unit: 'month',
    }));

    it.each(prelims.map((m) => [m.name, m] as const))('"%s" carries no price', async (_name, material) => {
        const { results } = await resolveBatchPrices([material]);
        expect(results).toHaveLength(1);
        const r = results[0];

        expect(r.tenderCategory).toBe('Preliminaries');
        expect(r.bestPrice).toBeNull();
        expect(r.quotes).toHaveLength(0);
        for (const store of RETAIL_STORES) {
            expect(r.matrix[store].priceZar).toBeNull();
            expect(r.matrix[store].status).toBe('N/A');
        }
        expect(r).not.toHaveProperty('pgService');
        expect(r).not.toHaveProperty('indicativeEstimateZar');

        // Nothing outside the input line and the BCCEI labour block (gazetted
        // wage x hours, kept by decision) may hold a positive number.
        expect(positiveNumbers(r, new Set(['material', 'bccei']))).toEqual([]);
    });
});
