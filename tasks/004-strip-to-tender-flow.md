# 004: After login, the contractor sees only the tender workflow
status: todo
owner: implementer
branch: chore/004-strip-to-tender-flow
depends-on: 001, 003

## Why
Decisions L-09, L-10, L-20: delete consumer features, the scraper, SANS badges and Landed Cost so the demo
shows one focused product and agents have less code to misread.

## Acceptance (observable behaviour)
- [ ] Deleted with their routes, libs, tests and DB usage: price search hub/compare, visual search/analyze, market ticker, price-drop alerts + `supabase/functions/price-drop-notify`, PWA install prompt, splash, floating action button, ad-style banners, SANS badges, Landed Cost, `DEMO_ESTIMATED_PRICES`, `/api/boq/process` (no caller).
- [ ] `scraper/` and `.github/workflows/price-pipeline.yml` deleted.
- [ ] Navigation shows only: Projects, Account (and the project workspace once inside a project). Dashboard kept only if it serves the tender flow; otherwise removed.
- [ ] BCCEI labour, CIDB grade, markup and RFQ code is kept (used by 011 and 013).
- [ ] Unused dependencies removed from `package.json`.
- [ ] `docs/ARCHITECTURE.md` updated.

## Proven on real data
- [ ] Playwright walk-through: login → projects → open a project, with no dead links and no console errors. Screenshot in the PR.

## Notes / log
- 2026-12-14 PM: from 001 testing: `MarketTicker.tsx` shows hardcoded invented prices on the dashboard (Law 2; already on the delete list, make sure it goes); `/images/pattern.svg` 404s; manifest `logo.png` size mismatch.
