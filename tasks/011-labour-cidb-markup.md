# 011: BCCEI labour, the CIDB grade check and markup work on the priced BoQ
status: todo
owner: implementer
branch: slice/011-labour-cidb-markup
depends-on: 010

## Why
Features kept by L-20. They exist today on the old data model and must work on the new one.

## Acceptance (observable behaviour)
- [ ] Each line shows BCCEI labour with its audit basis (Task Grade, Gazette citation); wages only from `src/lib/bccei/wages.ts`.
- [ ] Contractor's CIDB grade (from profile) checked against the tender total; over-limit flagged clearly.
- [ ] Markup/margin control changes totals live; the supplier prices underneath never change.
- [ ] Totals: materials (quoted only), labour, markup, grand total, plus a count of Awaiting-quote lines so totals are never mistaken for complete.

## Proven on real data
- [ ] SAPS Welkom: 10 labour lines checked against the Gazette table by hand.

## Notes / log
