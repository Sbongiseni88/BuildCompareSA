---
name: bccei-labour
description: How BuildCompareSA computes BCCEI-regulated labour cost per BoQ line, with an audit basis string traceable to the gazetted Wage & Task Grade agreement. Use when touching src/lib/bccei/, displaying or exporting labour figures, building task 011 (labour, CIDB, markup on the priced view), updating wage rates after a new circular, or answering how a labour number was derived.
---

# BCCEI labour

Labour is the one cost the app computes itself, because the rates are law, not a market price: the
Bargaining Council for the Civil Engineering Industry (BCCEI) publishes minimum hourly wages per Task
Grade. Every labour figure must trace to that table. Written against main at task 002 (2026-12-14).

## Source of truth

**Wage & Task Grade Collective Agreement, Gazette 54030 No. R. 7045**, given legal force per the BCCEI
Industry Circular dated 30 January 2026. **Effective 2 February 2026 until 31 August 2028.** Keep this
citation wherever labour is shown or exported (`BCCEI_PROMULGATION_NOTICE` in `labour.ts` carries it).

(Older docs cited the "BCCEI Industry Circular of 08 August 2025" (the negotiation circular). The
encoded numbers are identical; the code cites the Gazette, and so should everything else.)

**Wages live only in `src/lib/bccei/wages.ts`.** A new circular means editing that file and its tests,
nowhere else. Never hardcode a rate in a component, route, prompt or export.

## Files

| File | Holds |
|---|---|
| `src/lib/bccei/wages.ts` | `BCCEI_HOURLY_RATES` (Y1/Y2/Y3 × grades 1-9), `BCCEI_ALLOWANCES`, `currentWageYear()`, `hourlyRate()` |
| `src/lib/bccei/labour-defaults.ts` | `BoqCategory` (the 8 categories), `LABOUR_DEFAULTS` (category → grade + hours per unit), `normaliseUnit()` |
| `src/lib/bccei/labour.ts` | `estimateLabour()`, `BCCEI_PROMULGATION_NOTICE` |
| `src/lib/bccei/__tests__/labour.test.ts` | covers all categories, year switchover, allowances |

Callers today: `boq-engine.ts` (`materialsFromParsedRows`), `batch-price-resolver.ts`,
`sourcing-file.ts` (recomputes labour per export row), `ComplianceGuide.tsx` (shows the notice).

## Hourly rates (ZAR), from `wages.ts`

| Grade | Y1 (2 Feb 2026 to 31 Aug 2026) | Y2 (1 Sep 2026 to 31 Aug 2027) | Y3 (1 Sep 2027 to 31 Aug 2028) |
|---|---|---|---|
| 1 | 54.06 | 57.03 | 60.17 |
| 2 | 55.32 | 58.36 | 61.57 |
| 3 | 56.87 | 60.00 | 63.30 |
| 4 | 59.00 | 62.24 | 65.67 |
| 5 | 66.80 | 70.48 | 74.35 |
| 6 | 75.86 | 80.04 | 84.44 |
| 7 | 86.89 | 91.67 | 96.71 |
| 8 | 97.42 | 102.78 | 108.44 |
| 9 | 110.11 | 116.17 | 122.56 |

Y1 is +6.0% on the prior schedule; Y2 and Y3 each +5.5%. `currentWageYear(today)` switches on
1 September (UTC). Before Y1 it returns Y1; after 31 Aug 2028 it keeps returning Y3, so **the table goes
stale on 1 Sep 2028**: a new agreement must be encoded by then.

Allowances (`BCCEI_ALLOWANCES`): living-out R1,600 / R1,700 / R1,800 per day; sleep-out R246.95 /
R276.95 / R306.95 per night; cross-border +7% on basic; acting in a higher grade +5% on basic.

## Category defaults (`LABOUR_DEFAULTS`)

Opinionated starting points, not part of the agreement. Overridable per call.

| Category | Grade | Hours per unit | Unit hint |
|---|---|---|---|
| Preliminaries | 3 | 0.5 | unit |
| Concrete | 4 | 1.2 | m³ |
| Masonry | 5 | 1.5 | m² |
| Finishes | 5 | 1.0 | m² |
| Plumbing | 6 | 0.8 | point |
| Openings | 6 | 1.5 | unit |
| Electrical | 7 | 0.8 | point |
| Structural Steel | 7 | 0.6 | kg/100 |

## `estimateLabour(input)`

Input: `{ category, qty, unit, today?, overrideGrade?, overrideHoursPerUnit?, allowances? }` where
`allowances = { livingOutDays?, sleepOutNights?, crossBorder?, acting? }`.

Computation: `totalHours = qty × hoursPerUnit`; `basic = totalHours × rate`; acting and cross-border
multiply basic; living-out and sleep-out add per day/night; everything rounded to cents.
Throws on an unknown category (never guesses one).

Output: `{ grade, hoursPerUnit, totalHours, rateZarPerHour, basicZar, allowancesZar, totalZar, year, basis }`.

The **`basis` string is the audit trail** and must travel with the figure to the UI and the export,
e.g. `BCCEI Y1 · Task Grade 5 @ R66.80/hr · 1.5 hr/m² × 120 m2 = 180 hr`. Department of Employment and
Labour inspectors expect to be able to follow it. Show `BCCEI_PROMULGATION_NOTICE` (site-specific
agreements may supersede) wherever labour appears.

## Known issues (for task 011)

- **No unit conversion.** `hoursPerUnit` is applied to `qty` as given; the unit only appears in the
  basis text. A Structural Steel line in kg gets 0.6 hr **per kg** although the hint says per 100 kg
  (100× too high); a Concrete line billed in m² instead of m³ gets m³ hours. Convert or flag mismatches
  rather than silently multiplying.
- **Unclassified lines get Preliminaries labour.** `materialsFromParsedRows` falls back to the
  Preliminaries grade when a line has no category. 011 should show "category needed" instead.
- **Labour is computed in two places** (at parse time and again in `sourcing-file.ts`); one source per
  line is enough once lines are persisted.

## Rules

- Labour is a BCCEI computation, never an AI output and never a supplier price. It is shown separately
  from quoted material prices and never fills a missing material price.
- Totals that include labour must still count "Awaiting quote" lines so a total is never mistaken for
  complete (011 acceptance).
- Prove changes by hand-checking 10 SAPS Welkom lines against the Gazette table (011).
