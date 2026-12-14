# 006: Contractor uploads a BoQ into a project and sees its parsed, categorised lines
status: todo
owner: implementer
branch: slice/006-boq-upload
depends-on: 004, 005

## Why
Step one of the v1 flow. Lines must be stored per project so quotes can be matched to them later (009).

## Acceptance (observable behaviour)
- [ ] Inside a project, upload a text PDF, Excel or CSV BoQ; see every line with item ref, description, qty, unit and one of the 8 tender categories.
- [ ] Lines persist (migration, RLS: owner only); reloading the page shows them.
- [ ] Preliminaries/structural/preamble lines flagged as not needing a supplier price.
- [ ] Scanned/image-only file shows "Scanned documents aren't supported yet. Upload a text PDF, Excel or CSV."
- [ ] Progress is visible during parsing; parsing failures name the problem.
- [ ] No price appears anywhere at this stage.

## Proven on real data
- [ ] The real SAPS Welkom BoQ (2,961 rows): row count matches, Preliminaries is a minority, and a sample of 30 lines checked against the source doc is correct. (Old BCSA-20 "Preliminaries-lock" is proven or reopened here.)

## Notes / log
