# 014: The old price cache and retail-matrix pricing are gone
status: todo
owner: implementer
branch: chore/014-retire-price-cache
depends-on: 010, 012

## Why
Decision L-07 (full migration). Done after the new store serves the view and export, so nothing goes dark.

## Acceptance (observable behaviour)
- [ ] `price_cache` table dropped via migration (staging → backup prod → prod).
- [ ] Old resolver, retail-matrix, 7-store constants and their tests removed; no reference remains.
- [ ] `docs/ARCHITECTURE.md` updated.

## Proven on real data
- [ ] On production after migration: SAPS Welkom project still shows the same priced view and export as before.

## Notes / log
