# BuildCompareSA: Task Board

> Index of all work. Rules: `.claude/skills/buildcompare-owner/SKILL.md`. Decisions: `DECISIONS.md`.
> Status: `todo · in-progress · in-review · testing · done · blocked: <reason>`. Only the Tester sets `done`.
> **v1 goal (demo-ready):** real SAPS Welkom BoQ + real supplier quotes, on production, < 5 min, ≥ 80% of
> physical-trade lines priced from quotes, every price traceable to a quote line, the rest "N/A · Awaiting quote"
> in an RFQ, zero fabricated numbers.

## Needs founder
- **Real supplier quotes** (PDF/Excel/CSV) priced against the SAPS Welkom BoQ. Aim for 4+, including an electrical
  and a plumbing specialist, to reach 80%. Blocks 016.
- **The real SAPS Welkom BoQ file** placed where agents can use it (path to be agreed in 006). Blocks proof on 006+.
- **Keep prod Supabase awake**: it paused for inactivity on 2026-12-14 (restored same day).
- **Create a free staging Supabase project** and add its keys to `.env.staging.local` when 005 asks.

## NOW
- [003](003-security-and-law-fixes.md): Remove the price-inventing `/api/estimate`, the P&G rate book (Sev-1) + patch critical/high CVEs · `in-progress`

## NEXT (foundation, in order: 003 → 002 → 004 → 017 → 005)
- [002](002-docs-cleanup-and-skills.md): Salvage + delete old docs; write CLAUDE.md, README, docs/, 3 domain skills · `todo`
- [004](004-strip-to-tender-flow.md): Delete consumer features, scraper, SANS, Landed Cost; app shows only the tender flow · `todo`
- [017](017-monorepo.md): Monorepo: apps/web, packages/core, packages/db, infra/ (npm workspaces + Turborepo) · `todo`
- [005](005-migrations-and-staging.md): Supabase CLI, versioned migrations, staging project, CI checks · `todo`

## LATER (the v1 path, roughly in order)
- [006](006-boq-upload-persisted.md): Contractor uploads a BoQ into a project and sees its parsed, categorised lines · `todo`
- [007](007-quote-upload-csv-excel.md): Contractor uploads a CSV/Excel quote, confirms rows, quote stored privately with provenance · `todo`
- [008](008-quote-upload-pdf.md): Same for text-PDF quotes (AI reads the document, user confirms) · `todo`
- [009](009-line-matching.md): AI proposes BoQ ↔ quote matches; high confidence applies, low goes to a confirm queue · `todo`
- [010](010-priced-boq-view.md): Priced BoQ view: one column per quoting supplier, cheapest, "N/A · Awaiting quote", provenance · `todo`
- [011](011-labour-cidb-markup.md): BCCEI labour, CIDB grade check and markup work on the new priced view · `todo`
- [012](012-sourcing-file-export.md): Sourcing-file export with dynamic supplier columns and quote references · `todo`
- [013](013-rfq-export.md): RFQ export per supplier for every "Awaiting quote" line · `todo`
- [014](014-retire-price-cache.md): Full migration: drop `price_cache` and the old resolver/retail-matrix paths · `todo`
- [015](015-production-hardening.md): 2,961-row BoQ under 5 min, shared rate limiting, error states, production deploy · `todo`
- [016](016-demo-acceptance-run.md): Demo acceptance run on production with real quotes (≥ 80%) · `blocked: real quotes`

## DONE
- [001](001-commit-pending-work.md): Pending work reviewed (3 rounds), tested on prod Supabase, merged (PR #1) · `done`

## After v1 (not scheduled)
- Scraping as a labelled "retail reference price" (L-24) · OCR for scanned files (L-18) · Billing tiers (L-01) · Quote pooling (L-08)
