# 010: The priced BoQ shows one column per quoting supplier, the cheapest, and "N/A · Awaiting quote"
status: todo
owner: implementer
branch: slice/010-priced-view
depends-on: 009

## Why
The heart of the demo (L-06, L-12): every priced cell traces to a quote line; every gap is honest.

## Acceptance (observable behaviour)
- [ ] Project view: a column per supplier that quoted; cell = that supplier's matched unit price × BoQ qty, with quote ref on hover/click (file, page/row, date, VAT basis, validity).
- [ ] Cheapest supplier and price per line, comparing like-for-like VAT basis.
- [ ] Unmatched physical-trade lines show "N/A · Awaiting quote"; Preliminaries show their own status, not a price.
- [ ] Coverage figure shown: % of physical-trade lines priced (the v1 bar is 80%).
- [ ] Expired quotes are marked and excluded from Cheapest.
- [ ] Reads only the new price store (not `price_cache`).

## Proven on real data
- [ ] SAPS Welkom + available quotes: 20 priced cells traced back to their source quote line by hand; all correct.

## Notes / log
