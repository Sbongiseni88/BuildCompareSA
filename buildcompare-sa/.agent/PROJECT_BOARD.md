# 🏗️ BuildCompareSA — Project Board

> **The PM-layer Jira board.** This file tracks *what we're building, why, in what order, and what's actually proven*. It sits above `.agent/tender_pivot_plan.md` (which is Claude Code's execution log) and above the three skills in `.agent/skills/`.
>
> **Last updated:** 2026-06-23 · **Owner (strategy/PM):** Middle-Man PM · **Executor:** Claude Code (Fable)

---

## 🎯 The Mission (one paragraph)

BuildCompareSA turns a raw government Bill of Quantities (BoQ) into a **priced, compliant, tender-ready sourcing file** for South African SME contractors. A contractor drops in a messy 2,000+ row BoQ; the platform classifies every trade line, prices it against **real, sourced data**, attaches BCCEI labour + SANS/SABS compliance, and exports a submission-ready spreadsheet. **The product only has value if the prices are real.** Everything on this board serves that one truth.

---

## 🧭 North-Star Architecture (the target we build toward)

```
Live supplier APIs  ┐
Supplier QUOTE uploads (PDF/Excel/CSV) ┤
Scrapers (best-effort top-up) ┘
        │
        ▼
  STRUCTURED PRICE DATABASE  ◀── single source of truth (provenance, VAT, validity, confidence)
        │
        ▼
  BoQ MATCHING + PRICING ENGINE  ◀── AI MATCHES lines to materials; AI NEVER sets a price
        │
        ▼
  SOURCE-TRAILED ESTIMATE  ──▶  Assistant/chatbot EXPLAINS it (later)
```

**Two laws that govern every ticket:**
1. **The AI matches, the database prices.** No LLM ever generates, offsets, or guesses a ZAR value.
2. **Real data or honest N/A.** A missing price is never copied, scaled, mirrored, or fabricated from another store.

---

## ✅ Definition of Done (read before moving any ticket to 🟢)

A ticket is **DONE only when its outcome is demonstrated on the REAL artifact / REAL data.**
- Green `npm run build` + `npx tsc --noEmit` + `npm test` are a **floor, not proof.**
- The recurring failure on this project is *"tests pass, the live app is still broken."* (The Preliminaries-lock bug was "fixed" 6+ times while the founder still saw all-N/A.) The board exists to stop that.
- If a real artifact can't be tested (e.g. no sample supplier quote), the ticket is **🔴 BLOCKED — needs founder input**, never silently closed.

---

## 🚦 NOW / NEXT / LATER

| | Ticket | Why now |
|---|---|---|
| **🔵 NOW** | **BCSA-1** — Establish pricing-loop truth (Brief #1) | Nothing else is real until we know *why* prices are N/A. Hardcoded demo values are currently masking the truth. |
| **🟡 NEXT** | **BCSA-2 / BCSA-3** — Decouple AI from pricing + deterministic resolver (Brief #1) | The cleanup the whole architecture assumes. Flows from BCSA-1's verdict. |
| **⚪ LATER** | **EPIC 1** — Structured price DB + quote ingestion (Brief #2) | The real-data foundation. Fires once Brief #1 closes. |

**Critical path to monetization:** `BCSA-1 (truth)` → `BCSA-2/3 (decouple)` → `EPIC 1 (real prices flow)` → **only then** can Tier 1/2/3 charge money, because the core finally works.

---

## 🗂️ Status legend

`⚪ BACKLOG` · `🟡 TODO (ready)` · `🔵 IN PROGRESS` · `🟣 IN REVIEW` · `🟢 DONE (proven)` · `🟢* CLAIMED (live-unverified)` · `🔴 BLOCKED`
Priority: **P0** crisis · **P1** core · **P2** important · **P3** later

---

## EPIC 0 — 🚨 Data-Integrity Crisis (P0) · *Brief #1*

> The app currently shows hardcoded demo prices; before that it was **always N/A**. This epic establishes truth and enforces the two laws. **This is the only thing that matters this week.**

| ID | Ticket | Status | DoD (proven on real SAPS doc) |
|---|---|---|---|
| **BCSA-1** | Quarantine hardcoded demo values + probe cache state (is `price_cache` populated? has the pipeline ever warmed it?) | 🔵 IN PROGRESS | Truth report classifying every no-price row into: misclassification / cache-empty / cache-unread. Founder confirms it matches live behaviour. |
| **BCSA-2** | AI layer = structural extraction ONLY (item_ref, clean description, category, qty, unit). Remove every price-guessing prompt/param at *any* call site. | 🟡 TODO | No LLM call emits a ZAR value anywhere; grep + behaviour proven. |
| **BCSA-3** | Deterministic retail resolver + no-fabrication invariant (Preliminaries → N/A bypass; physical trades → strict cache/scrape lookup; missing → honest N/A) | 🟡 TODO | Resolver never mirrors a store value; ≥1 real price OR explicit "cache empty" verdict on the real doc. |

**Decision gate after BCSA-1:** cache-empty → fire EPIC 1 · cache-unread → fix read path · "prices already surface" → EPIC 0 closes the crisis.

---

## EPIC 1 — 💧 Real-Price Foundation (P1) · *Brief #2 (redraft)*

> Structured price DB as source of truth; **supplier-quote upload is the first trustworthy real-data source** (faster + more accurate than scraping for B2B construction).

| ID | Ticket | Status | DoD |
|---|---|---|---|
| **BCSA-10** | Author `supplier_quote_ingestion` skill (exact capture, full provenance, VAT, validity, safe-match, privacy-default) | ⚪ BACKLOG | Skill file documented before any ingestion code. |
| **BCSA-11** | Stand up structured price database (materials / suppliers / supplier_prices + provenance, VAT, validity, confidence, **reserved visibility/ownership column**). Coexists with `price_cache`. | ⚪ BACKLOG | New store works; existing scraped path not regressed. |
| **BCSA-12** | Quote-ingestion vertical slice: upload real PDF/Excel/CSV → extract → match to canonical material → store with provenance | ⚪ BACKLOG | A **real** quote ingested; rows match the document exactly. |
| **BCSA-13** | Pricing engine read logic + freshness state machine (fresh→use / stale→refresh / missing→flag) | ⚪ BACKLOG | Status per line: LIVE VERIFIED / NEEDS REFRESH / QUOTE VERIFIED / AWAITING QUOTE. |
| **BCSA-14** | Source trail in results UI (price · supplier · VAT · last-checked · validity · status badge) | ⚪ BACKLOG | Each priced line shows its full provenance. |
| **BCSA-15** | Reconcile 7-store matrix as a *projection* of the DB (not a separate truth) | ⚪ BACKLOG | `retail_matrix_normalization` updated; matrix derived from stored prices; no-mirror invariant intact. |

---

## EPIC 2 — 📄 BoQ Ingestion & Matching (P1)

> Classification correctness + turning messy lines into canonical material identities the pricing engine understands.

| ID | Ticket | Status | DoD |
|---|---|---|---|
| **BCSA-20** | Preliminaries-lock: prove fixed on the founder's **real 2,961-row SAPS WELKOM doc** (not fixtures) | 🟢* CLAIMED (live-unverified) | Real-doc category distribution: Preliminaries a minority; trade boundaries switch correctly. Stays open until proven live. |
| **BCSA-21** | Canonical material matching (BoQ line → material identity for DB price lookup) | ⚪ BACKLOG | "25MPa concrete surface bed" → ready-mix 25MPa; AI assists match, never prices. |
| **BCSA-22** | LaTeX / multiplier / multi-space sanitization at row entry | 🟢* CLAIMED | `sanitizeBoqText` covers `813\times2032mm` etc. — re-verify on real doc. |

---

## EPIC 3 — ⚖️ Compliance & Export (P1) · *mostly built — maintenance*

| ID | Ticket | Status | DoD |
|---|---|---|---|
| **BCSA-30** | BCCEI labour estimate traceable to published Task Grade (`bccei_gazette_labor_mapper`) | 🟢* CLAIMED | Every line's labour carries an audit `basis` string. |
| **BCSA-31** | SANS/SABS compliance badges (deterministic, not LLM) | 🟢* CLAIMED | Reproducible badge on relevant lines. |
| **BCSA-32** | CIDB grading + Reg-25 tender-value compliance flag | 🟢* CLAIMED | Over-limit BoQ flagged against grade. |
| **BCSA-33** | 7-store sourcing-file export (cols + rows 1–5 summary + ⭐ cheapest) | 🟢* CLAIMED | Opens clean in Excel/LibreOffice; matches `team_standards`. |
| **BCSA-34** | Landed Site Cost (delivery + heavy-mass surcharge + distance) | 🟢* CLAIMED | "Best Landed Cost" crowned with basis trail. |

---

## EPIC 4 — 🤖 Assistant Layer (P2) · *Brief #3 (proposed)*

| ID | Ticket | Status | DoD |
|---|---|---|---|
| **BCSA-40** | "Tender & Compliance Audit Assistant" — explains the estimate + source trail, flags anomalies, verifies BCCEI/SANS. High-contrast collapsible panel. | ⚪ BACKLOG | Assistant reads the DB, never sets prices. Fires after EPIC 1. |
| **BCSA-41** | Strip residual consumer/advertising UI ("Need Cement?" banners, floating widgets) | ⚪ BACKLOG | Deferred off the Sev-1 pass; bundle here. |

---

## EPIC 5 — 💰 Monetization (P2/P3) · *gated on the core working*

| ID | Tier | Ticket | Status |
|---|---|---|---|
| **BCSA-50** | Tier 1 | Pay-per-BoQ token system (per-document extraction fee) | ⚪ BACKLOG |
| **BCSA-51** | Tier 2 | B2B subscription: project folders, CIDB margin slider, landed-cost engine | 🟢*/⚪ partial — margin slider & landed cost built; subscription gating not |
| **BCSA-52** | Tier 3 | Supplier RFQ automation (blank-price RFQ PDF → routed to trade desks → quote returns → ingested) | 🟢*/⚪ RFQ PDF built; routing + return-ingestion loop not |

> **Strategic note:** Tier 3's RFQ→quote-return loop is the *same pipe* as EPIC 1's quote ingestion. Build them aware of each other — the monetization feature fills the database.

---

## EPIC 6 — 🛡️ Platform Hardening (P1/P2) · *open items from the execution log*

| ID | Ticket | Status | Note |
|---|---|---|---|
| **BCSA-60** | Server-side auth on API routes | 🔴 OPEN | Top June-2026 audit finding. P1 before paid launch. |
| **BCSA-61** | Replace `xlsx` (unpatched CVEs) + `npm audit fix` jsPDF | 🔴 OPEN | Security debt. |
| **BCSA-62** | Distributed rate limiting | ⚪ BACKLOG | |
| **BCSA-63** | BUCO / Build it scraper selector tuning | ⚪ BACKLOG | Demoted with scraping (see DEC-2). |
| **BCSA-64** | Rotate Supabase anon key (was in git history) | 🔴 OPEN | If repo goes public. |

---

## 🔱 Strategic Decisions — *NEED FOUNDER INPUT*

> These change the schema and the product. Reserve for them now; decide deliberately — don't let them drift.

| ID | Decision | Options | Status | Impact |
|---|---|---|---|---|
| **DEC-1** | Uploaded-quote visibility | **A) Private-to-tenant** (safe, simple) vs **B) Pooled market intelligence** (huge moat, POPIA/confidentiality risk) | ⏳ OPEN — default A, column reserved | Schema + core value prop |
| **DEC-2** | Role of scraping | **A) Headline 7-store matrix** vs **B) Best-effort top-up** behind quotes/APIs | ⏳ OPEN — leaning B | Export format, `retail_matrix_normalization`, scraper investment |
| **DEC-3** | Price-DB migration scope | **A) New normalized store coexists with `price_cache`** vs **B) Full migration** | ⏳ OPEN — recommend A (incremental, non-big-bang) | Risk + timeline |

---

## ⚠️ Risk Register

| Risk | Severity | Mitigation |
|---|---|---|
| **"Green tests, broken reality"** — work marked done that the live app contradicts | 🔴 High | Definition of Done = proven on real artifact. 🟢* tickets stay suspect until live-verified. |
| **Empty `price_cache` blocks ALL monetization** | 🔴 High | BCSA-1 confirms; EPIC 1 (quotes) is the data path that doesn't depend on scraper reliability. |
| **Fabricated / mirrored prices reach a contractor** | 🔴 High | Sev-1 invariant; a contractor bids real money — fabrication = bankruptcy/disqualification risk. |
| **POPIA / supplier-confidentiality exposure** if pooling enabled | 🟠 Med | Pooling OFF by default (DEC-1); reserved, not enabled. |
| **Scraper fragility / TOS** | 🟠 Med | Demote scraping (DEC-2); quotes + APIs as trustworthy core. |
| **Stale PWA cache serves old bundle** (historical) | 🟡 Low | CACHE_NAME bumps per shell release; verify trace runs against current HEAD. |

---

## 📋 Brief ↔ Ticket map

| Brief | Covers | Tickets |
|---|---|---|
| **Brief #1** — Decouple + truth | EPIC 0 | BCSA-1, 2, 3 |
| **Brief #2 (redraft)** — Price DB + quote ingestion | EPIC 1 | BCSA-10 → 15 |
| **Brief #3 (proposed)** — Assistant layer | EPIC 4 | BCSA-40, 41 |

---

## 🔁 How we use this board

1. **PM (me)** keeps NOW/NEXT/LATER, epics, decisions, and risks current; writes the declarative briefs.
2. **Claude Code (Fable)** executes a brief, logs *how* in `tender_pivot_plan.md`, and reports a verdict.
3. **A ticket moves to 🟢 only when proven on real data** — the founder confirms it matches live behaviour.
4. **Decisions (DEC-*)** are surfaced to the founder, never assumed.
5. One brief at a time; each earns the next.
