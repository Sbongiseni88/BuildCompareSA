/**
 * Sourcing calibration — 10-line cross-trade ingress contract.
 *
 * Maps ten raw BoQ-style lines across the five trades a SA tender most
 * commonly bills — Preliminaries, Masonry, Plumbing, Electrical, Concrete —
 * and verifies the full pre-scrape pipeline parses each one cleanly:
 *
 *   1. `guessTenderCategory`   — lands the line in the right BCCEI category
 *      (and never collapses a real material to the low-confidence
 *      Preliminaries default).
 *   2. `shouldBypassRetailPricing` — routes P&G / preamble lines away from
 *      retail pricing while keeping every priced material in scope.
 *   3. `normalizeScrapeQuery`  — lowercases, strips BoQ punctuation and
 *      math symbols, and extracts the sizing tokens that drive product
 *      matching.
 *   4. `priceCacheKey` of the normalised query is deterministic and stable
 *      across calls.
 *
 * Regression-locks the "raw line in → store-search-ready query out"
 * contract. A change that starts pricing a Preliminaries narrative, drops
 * a sizing token, or breaks classification on a common BoQ phrasing will
 * fail this file.
 */

import { guessTenderCategory } from '@/lib/tender-categories';
import { shouldBypassRetailPricing } from '@/lib/boq-engine';
import { normalizeScrapeQuery, type ParsedSizing } from '@/lib/scrape-query-normalize';
import { priceCacheKey } from '@/lib/price-cache';
import type { BoqCategory } from '@/lib/bccei/labour-defaults';

interface CalibrationLine {
  raw: string;
  expectedCategory: BoqCategory;
  /** True for P&G / preamble lines that must never receive retail prices. */
  bypassRetail: boolean;
  expectsSizing?: Partial<ParsedSizing>;
}

const CALIBRATION_LINES: CalibrationLine[] = [
  // ── Preliminaries ─────────────────────────────────────────────────
  {
    raw: 'Allow for site establishment including office, ablutions and storage',
    expectedCategory: 'Preliminaries',
    bypassRetail: true,
  },
  {
    raw: 'Provisional sum for unforeseen site conditions and contingencies',
    expectedCategory: 'Preliminaries',
    bypassRetail: true,
  },

  // ── Masonry ───────────────────────────────────────────────────────
  {
    raw: '230mm NFP clay stock brick 7MPa wall, including mortar bedding',
    expectedCategory: 'Masonry',
    bypassRetail: false,
    expectsSizing: { lengthMm: 230, mpa: 7 },
  },
  {
    raw: 'Cement stock bricks 222 x 106 x 73mm, Pkt of 500',
    expectedCategory: 'Masonry',
    bypassRetail: false,
    expectsSizing: { lengthMm: 73, pack: 500 },
  },

  // ── Plumbing ──────────────────────────────────────────────────────
  {
    raw: '110mm PVC drainage pipe class 34, complete with fittings',
    expectedCategory: 'Plumbing',
    bypassRetail: false,
    expectsSizing: { lengthMm: 110 },
  },
  {
    raw: '25mm copper water supply pipe soft drawn 6m lengths',
    expectedCategory: 'Plumbing',
    bypassRetail: false,
    expectsSizing: { lengthMm: 25, lengthM: 6 },
  },

  // ── Electrical ────────────────────────────────────────────────────
  {
    raw: '20 A single pole MCB circuit breaker, B-curve',
    expectedCategory: 'Electrical',
    bypassRetail: false,
    expectsSizing: { ampere: 20 },
  },
  {
    raw: '2.5mm 3-core surfix cable 100m roll',
    expectedCategory: 'Electrical',
    bypassRetail: false,
    expectsSizing: { lengthMm: 2.5, lengthM: 100 },
  },

  // ── Concrete ──────────────────────────────────────────────────────
  {
    raw: 'Ready-mix 30MPa concrete delivered to site, 6m3',
    expectedCategory: 'Concrete',
    bypassRetail: false,
    expectsSizing: { volumeM3: 6, mpa: 30 },
  },
  {
    raw: 'PPC OPC 42.5N Portland Cement 50kg bag',
    expectedCategory: 'Concrete',
    bypassRetail: false,
    expectsSizing: { weightKg: 50 },
  },
];

describe('sourcing calibration — 10-line cross-trade sample', () => {
  it('covers exactly 10 lines spanning Preliminaries, Masonry, Plumbing, Electrical, Concrete', () => {
    expect(CALIBRATION_LINES).toHaveLength(10);
    const seen = new Set(CALIBRATION_LINES.map((l) => l.expectedCategory));
    for (const c of ['Preliminaries', 'Masonry', 'Plumbing', 'Electrical', 'Concrete'] as const) {
      expect(seen.has(c)).toBe(true);
    }
  });

  for (const line of CALIBRATION_LINES) {
    describe(`"${line.raw}"`, () => {
      it(`classifies into ${line.expectedCategory}`, () => {
        const guess = guessTenderCategory(line.raw);
        expect(guess.category).toBe(line.expectedCategory);
        // Anti-bias: a real material line must never fall into the
        // low-confidence Preliminaries default, or the pricing layer
        // bypasses it and the whole row ships as N/A.
        if (!line.bypassRetail) {
          expect(guess.confidence).not.toBe('low');
        }
      });

      it(`shouldBypassRetailPricing === ${line.bypassRetail}`, () => {
        expect(
          shouldBypassRetailPricing({ name: line.raw, tenderCategory: undefined }),
        ).toBe(line.bypassRetail);
      });

      it('normalizeScrapeQuery yields a clean lowercase query', () => {
        const { query } = normalizeScrapeQuery(line.raw);
        expect(query.length).toBeGreaterThan(0);
        expect(query).toBe(query.toLowerCase());
        // No brackets, math operators or formula characters survive
        // into the search URL.
        expect(query).not.toMatch(/[(){}\[\]<>=^|]/);
        expect(query).not.toMatch(/[*+×÷·%]/);
      });

      if (line.expectsSizing) {
        for (const [k, expected] of Object.entries(line.expectsSizing) as [
          keyof ParsedSizing,
          number,
        ][]) {
          it(`extracts sizing token ${k} = ${expected}`, () => {
            const { sizing } = normalizeScrapeQuery(line.raw);
            expect(sizing[k]).toBe(expected);
          });
        }
      }

      it('priceCacheKey of the normalised query is deterministic and stable', () => {
        const { query } = normalizeScrapeQuery(line.raw);
        const a = priceCacheKey(query);
        const b = priceCacheKey(query);
        expect(a).toBe(b);
        // The cache key strips non-alphanumerics, so it should never
        // collapse to an empty string for a real material description.
        expect(a.length).toBeGreaterThan(0);
      });
    });
  }

  it('anti-bias: the 10 normalised queries are pairwise distinct', () => {
    // The 10-line spec exists in part as a defence against the historical
    // "Cashbuild always cheapest" bias — if two lines produced the same
    // normalised query, the pricing matrix would mirror identical prices
    // across rows. This invariant pins that property at the entry point.
    const queries = new Set(
      CALIBRATION_LINES.map((l) => normalizeScrapeQuery(l.raw).query),
    );
    expect(queries.size).toBe(CALIBRATION_LINES.length);
  });

  it('normalised queries never contain BoQ math/formula characters', () => {
    // A single regression here would mean a future change to the
    // normaliser allowed `(`, `[`, `=`, `^`, `*`, `+`, `×`, `÷` or `%`
    // to escape into a retailer's search URL — empirically the leading
    // cause of zero-result responses across every store column.
    const banned = /[(){}\[\]<>=^|*+×÷·%]/;
    for (const line of CALIBRATION_LINES) {
      const { query } = normalizeScrapeQuery(line.raw);
      expect(query).not.toMatch(banned);
    }
  });
});
