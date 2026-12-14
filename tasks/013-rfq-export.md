# 013: The contractor downloads an RFQ per supplier for every unpriced line
status: todo
owner: implementer
branch: slice/013-rfq
depends-on: 010

## Why
Turns gaps into the next quotes (L-21) and is how coverage reaches 80%.

## Acceptance (observable behaviour)
- [ ] From the priced view, pick a supplier (existing or new name) and the Awaiting-quote lines (all or by category) → download RFQ as PDF and Excel: item ref, description, qty, unit, blank price column, project and contractor details.
- [ ] The RFQ Excel layout can be uploaded back through 007 unchanged once the supplier fills prices (round trip).
- [ ] No prices on the RFQ.

## Proven on real data
- [ ] SAPS Welkom: RFQ for electrical lines generated; filled-in copy re-uploaded via 007 and matched in 009.

## Notes / log
