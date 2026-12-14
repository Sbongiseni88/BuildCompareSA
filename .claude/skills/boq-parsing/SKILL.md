---
name: boq-parsing
description: How BuildCompareSA turns a South African Bill of Quantities (Excel, CSV or text PDF) into line items with description, qty, unit and one of the 8 tender categories. Use when touching src/lib/boq-engine.ts, src/lib/tender-categories.ts or /api/analyze, when building BoQ upload (task 006), when a BoQ classifies or parses wrongly (everything Preliminaries, wrong trade, wrong quantities), or when writing the AI extraction prompt.
---

# BoQ parsing

A BoQ line becomes a row a supplier quote can be matched to. Parsing extracts **structure only**:
item ref, description, qty, unit, category. It never produces a price (Law 1). Written against the code
on main at task 002 (2026-12-14); line numbers drift, re-check them.

## Where the code is

| Piece | File |
|---|---|
| Upload route (auth, 15 MB cap, format routing) | `src/app/api/analyze/route.ts` |
| Sanitising, structural/narrative detection, direct Excel parse, AI-row mapping, AI prompt | `src/lib/boq-engine.ts` |
| 8 categories, keyword classifier, section-heading context, line-item validation | `src/lib/tender-categories.ts` |
| The category type and list | `src/lib/bccei/labour-defaults.ts` (`BoqCategory`, `BOQ_CATEGORIES`) |
| Tests | `src/lib/__tests__/boq-engine.test.ts`, `boq-tender-contract.test.ts`, `tender-categories.test.ts` |

Nothing is persisted yet: `/api/analyze` returns the lines to the browser. Task 006 stores them per project.

## Flow in `/api/analyze`

1. **Excel/CSV** (`isSpreadsheetFile`: extension, MIME or the `PK\x03\x04` zip header):
   `tryDirectBoQParse()` first, deterministic, no AI. If it finds no usable columns, the sheet is
   flattened to CSV text (capped at 30,000 chars) and sent to the AI chain.
2. **PDF**: `extractPdfText()` is a naive `Tj`/`TJ` text-operator scraper, capped at 12,000 chars.
   Compressed or image PDFs yield < 50 chars and get a "please upload Excel" error. Then the AI chain.
3. **Anything else** (images): rejected. No OCR in v1 (L-18).
4. AI output goes through `normaliseParsed()` then `materialsFromParsedRows()`, which enforces the same
   contract as the direct parser and drops bad rows with a reason.

The caps mean a large BoQ only parses fully on the direct path. The 2,961-row SAPS Welkom BoQ must go
through `tryDirectBoQParse`, not the AI fallback.

## Direct parse (`tryDirectBoQParse`)

Per sheet:
1. **Header detection**: scan the first 50 rows for a cell containing a description alias
   (`description`, `desc`, `material`, `particulars`, ...). On that row, take the first cell matching a
   qty alias and the first matching a unit alias.
   - `'item'`/`'items'` are deliberately **not** description aliases: SA BoQs have an "Item No" column of
     bare refs, and using it made every description a number.
2. If no header row: a heuristic picks the description column (longest average text), qty column (most
   numeric cells) and unit column (most cells matching common units).
3. **Each row**: `sanitizeBoqText()` first (LaTeX `\times`, unicode `×`, dashes, smart quotes, NBSP and
   zero-width chars, multi-spaces), before any rule sees the text. Then skip: empty, starts with
   total/summary, under 3 chars, a bare number or `item N`.
4. `detectSectionContext()` turns headings into a trade context and drops the heading row.
   `isStructuralSummaryLine()` drops carried/brought-forward lines, totals, bare preamble markers,
   Haylett-formula notes.
5. **Category precedence** (first that applies):
   1. narrative preamble (`isNarrativePreambleLine`: "the contractor shall...", "view site", or a row
      with neither qty nor unit) → `Preliminaries`
   2. inside a Preliminaries section → `Preliminaries`, unless the row has qty + unit and a
      high-confidence non-P&G keyword (escape hatch so one missed heading can't swallow a sheet)
   3. the row's own keyword match, high or medium confidence
   4. the active section's trade
   5. otherwise **unset** (`tenderCategory` undefined). The low-confidence `Preliminaries` default from
      `guessTenderCategory` must never become an explicit tag, or the line gets bypassed.

## The 8 categories

`Preliminaries, Concrete, Masonry, Structural Steel, Openings, Electrical, Plumbing, Finishes`,
spelled exactly so (BCCEI labour keys on them). `"other"` is forbidden everywhere
(`validateLineItem` rejects it). Preliminaries/structural/narrative lines need no supplier price
(`shouldBypassRetailPricing`) and are excluded from the v1 coverage bar.

`guessTenderCategory()` scores keyword matches by length (≥ 6 chars = high, shorter = medium, none =
low/Preliminaries). Keywords ≤ 4 chars match on word boundaries only: raw substrings once made "Ramps"
Electrical (`amp`), "aggregate" Openings (`gate`) and earthworks Electrical (`earth`).

## Section headings (`detectSectionContext`)

Real SAPS BoQs are split into trade bills. Three shapes are headings:
1. Numbered: `Section No 2: Builders Work`, `BILL NO 4 - ELECTRICAL INSTALLATION`. A numbered heading
   whose title matches no trade **resets** the context. `Section 1 with 30% spare space...` (lowercase
   continuation, no separator) is spec prose, not a heading.
2. ALL-CAPS captions (`PLUMBING: DRAINAGE`), only when the row has no qty.
3. Mixed-case captions (`Concrete, Formwork and Reinforcement`): no qty, no unit, no digits, ≤ 7 words,
   and must match a trade rule.

Hard-won rules (each one broke the real SAPS document once):
- `PREAMBLES` / `SUPPLEMENTARY PREAMBLES` / `For preambles refer...` open every trade bill; they are
  never a section boundary.
- There is no rule for "Alterations": that bill spans every trade.
- A row keyword beats a stale section ("water supply pipes" inside Masonry is Plumbing).

## AI extraction (`BOQ_EXTRACT_PROMPT`)

Output contract: `{"materials": [{item_ref, description, qty, unit, category, brand}]}`. Rules in the
prompt: description is the literal spec (never the item ref or a heading); category from the row and
its section heading, `null` if unclassifiable (never default to Preliminaries); keep grade specs
("30MPa", "Y12", "42.5N") in the description; plain floats. **Never add price, rate or amount fields**:
`src/lib/__tests__/no-ai-pricing.test.ts` (PR #2) scans prompts for that.

`materialsFromParsedRows()` only trusts an AI "Preliminaries" label inside a P&G section or when the
row text itself is high-confidence P&G. It also attaches a BCCEI labour figure (see `bccei-labour`).

AI calls go DeepSeek → Groq → throw. Never fall back to a default value on AI failure.

## Known bugs (fix in task 006)

- **"Item No" is read as Qty.** `QTY_ALIASES` (`boq-engine.ts:246`) contains `'no'` and `'no.'`, and
  header matching uses `c.includes(alias)` with the first match winning (`boq-engine.ts:273`), so an
  "Item No" column left of "Quantity" becomes the qty column: refs 1.1, 1.2 ... become quantities.
  `'amount'` is also a qty alias, but in a BoQ "Amount" is the priced total column. Match whole header
  cells (or prefer exact `qty`/`quantity`), and add a test asserting real quantities.
- **Missing qty becomes 1** (`parsedQty || 1`, and `|| 1` in `materialsFromParsedRows`). A line with no
  quantity should stay without one, not get an invented 1.
- **Item ref is dropped** by the direct parser (only the AI path keeps `item_ref`). 006 needs it: the
  export and RFQ reference lines by it.
- Misclassification seen on SAPS: excavation and plaster land in Concrete (`plaster`, `column`,
  `foundation` are Concrete keywords); IBR roof sheeting lands in Finishes. 006 has acceptance tests.
- `deduplicateMaterials()` merges lines by normalised name and sums qty. Fine for shopping lists, wrong
  for a BoQ where every line is a separate billable item: don't use it in the tender flow.

## Proving a change

Green tests are not proof. Run the real SAPS Welkom BoQ (2,961 rows; path to be agreed in 006) and
check: row count, Preliminaries is a minority, and a hand-checked sample of 30 lines (description, qty,
unit, category) matches the source document.
