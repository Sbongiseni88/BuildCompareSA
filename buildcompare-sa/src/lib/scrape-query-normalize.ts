/**
 * Scrape-query normalizer.
 *
 * Fires at the IMMEDIATE entry point of every web-search trigger:
 *  - URL-builders for live store searches (Builders, Cashbuild, BUCO, …),
 *  - batch resolver search-term generation,
 *  - background pipeline catalogue lookups.
 *
 * Intent: data-integrity. Retail search engines are unforgiving — a query
 * like "50 kg" vs "50kg" vs "50KG" vs "(50kg)" returns three different
 * result sets, and BoQ punctuation ("Pkt of 20", "x", "2/3") frequently
 * pollutes the search term enough to surface the wrong product. By passing
 * every query through one shared normalizer, every store sees the same
 * canonical form regardless of how the BoQ was authored.
 *
 * Rules — applied in order:
 *  1. lower-case
 *  2. strip math/formula symbols and BoQ punctuation
 *  3. collapse pack/quantity hints ("pkt of 20" → "pack20")
 *  4. canonicalise sizing metrics (kg, l/litre, mm/m/cm, m³, MPa, A, V)
 *  5. drop residual operator characters (*, +, ×, ÷, %, …)
 *  6. collapse whitespace
 *
 * NEVER invents a token. If a sizing unit isn't in the input, it isn't in
 * the output — the function does not synthesise data.
 */

export interface ParsedSizing {
  weightKg?: number;
  volumeL?: number;
  volumeM3?: number;
  lengthM?: number;
  lengthMm?: number;
  lengthCm?: number;
  pack?: number;
  ampere?: number;
  volt?: number;
  mpa?: number;
}

export interface NormalisedScrapeQuery {
  /** Final cleaned search string — safe to encodeURIComponent directly. */
  query: string;
  /** Sizing tokens detected in the input. */
  sizing: ParsedSizing;
}

// Numeric prefix, supporting both '12.5' and the European '12,5' form.
const N = '(\\d+(?:[.,]\\d+)?)';

// Order matters: more specific units (mm, cm, m³) run BEFORE the bare 'm'
// so the latter doesn't eat their prefixes.
const PATTERNS: { name: keyof ParsedSizing; re: RegExp; canonical: (n: number) => string }[] = [
  { name: 'weightKg', re: new RegExp(`${N}\\s*(?:kg|kgs|kilogram[s]?)\\b`, 'gi'), canonical: (n) => `${n}kg` },
  { name: 'volumeL',  re: new RegExp(`${N}\\s*(?:l|lt|ltr|litre[s]?|liter[s]?)\\b`, 'gi'), canonical: (n) => `${n}l` },
  // m³ / m3 / m^3 / m cubed — m and unit must be ADJACENT (no whitespace),
  // otherwise "1.5m, 3 concrete" would false-positive as 1.5m³.
  { name: 'volumeM3', re: new RegExp(`${N}\\s*m(?:³|3|cubed?)\\b`, 'gi'), canonical: (n) => `${n}m3` },
  { name: 'lengthMm', re: new RegExp(`${N}\\s*(?:mm|millimetre[s]?|millimeter[s]?)\\b`, 'gi'), canonical: (n) => `${n}mm` },
  { name: 'lengthCm', re: new RegExp(`${N}\\s*(?:cm|centimetre[s]?|centimeter[s]?)\\b`, 'gi'), canonical: (n) => `${n}cm` },
  { name: 'lengthM',  re: new RegExp(`${N}\\s*(?:m|metre[s]?|meter[s]?)\\b`, 'gi'), canonical: (n) => `${n}m` },
  { name: 'mpa',      re: new RegExp(`${N}\\s*mpa\\b`, 'gi'), canonical: (n) => `${n}mpa` },
  { name: 'ampere',   re: new RegExp(`${N}\\s*(?:amps?|ampere[s]?|a)\\b`, 'gi'), canonical: (n) => `${n}a` },
  { name: 'volt',     re: new RegExp(`${N}\\s*(?:volt[s]?|voltage|v)\\b`, 'gi'), canonical: (n) => `${n}v` },
];

const PACK_RE = /(?:pkt(?:\s+of)?|pack(?:\s+of)?|set\s+of|carton\s+of|box\s+of|case\s+of)\s*(\d+)/gi;

// Characters that confuse store search engines or carry formula semantics.
const BRACKET_OPS_RE = /[(){}\[\]<>=^|]/g;
const SLASHY_PUNCT_RE = /[/\\;]/g;
const COLON_COMMA_RE = /[:,]/g;
const RESIDUAL_OPS_RE = /[*+×÷·%]/g;

function toNumber(s: string): number {
  return parseFloat(s.replace(',', '.'));
}

/**
 * Canonicalise a raw BoQ description into a retail-search query string.
 *
 * @example
 *   normalizeScrapeQuery("(50kg) PPC Cement CEM II 42.5N").query
 *   // → "50kg ppc cement cem ii 42.5n"
 */
export function normalizeScrapeQuery(raw: string): NormalisedScrapeQuery {
  const sizing: ParsedSizing = {};
  if (typeof raw !== 'string' || raw.trim() === '') {
    return { query: '', sizing };
  }

  let s = raw.toLowerCase();

  // 2 — strip dangerous symbols BEFORE pattern matching so they can't
  // anchor false matches.
  s = s.replace(BRACKET_OPS_RE, ' ');
  s = s.replace(SLASHY_PUNCT_RE, ' ');
  s = s.replace(COLON_COMMA_RE, ' ');

  // 3 — pack / pkt / set of N. Done before sizing so the inner number
  // doesn't get re-read as an unrelated metric.
  s = s.replace(PACK_RE, (_m, n: string) => {
    const num = parseInt(n, 10);
    if (Number.isFinite(num) && num > 0) {
      if (sizing.pack === undefined) sizing.pack = num;
      return ` pack${num} `;
    }
    return ' ';
  });

  // 4 — canonicalise each sizing metric. First occurrence per kind wins
  // for the structured `sizing` map; every textual occurrence is rewritten.
  for (const { name, re, canonical } of PATTERNS) {
    s = s.replace(re, (_m, n: string) => {
      const num = toNumber(n);
      if (!Number.isFinite(num)) return ' ';
      if (sizing[name] === undefined) {
        sizing[name] = num;
      }
      return ` ${canonical(num)} `;
    });
  }

  // 5 — residual math/formula operators that survived (e.g. ×, %, ÷).
  s = s.replace(RESIDUAL_OPS_RE, ' ');

  // 6 — final whitespace collapse + trim.
  s = s.replace(/\s+/g, ' ').trim();

  return { query: s, sizing };
}
