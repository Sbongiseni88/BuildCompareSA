# 012: The contractor downloads a sourcing file that matches the screen and cites every price
status: todo
owner: implementer
branch: slice/012-export
depends-on: 011

## Why
The deliverable a contractor puts in their tender (L-12).

## Acceptance (observable behaviour)
- [ ] "Download Sourcing File" produces .xlsx: summary block at top (totals, coverage %, Awaiting-quote count, date), then Item Ref, Description, Category, Qty, Unit, one column per quoting supplier, Cheapest Supplier, Cheapest Price, Labour, Status, Quote reference.
- [ ] A sources sheet lists every quote used (supplier, file, date, validity, VAT basis).
- [ ] Every number in the file equals the screen; no price without a quote reference.
- [ ] Opens cleanly in Excel and LibreOffice.
- [ ] Old fixed 15-column export code removed.

## Proven on real data
- [ ] SAPS Welkom export opened in LibreOffice; totals and 10 random rows match the screen.

## Notes / log
