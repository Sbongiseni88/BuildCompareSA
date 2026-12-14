# 007: Contractor uploads a CSV/Excel supplier quote, confirms its rows, and it is stored privately with provenance
status: todo
owner: implementer
branch: slice/007-quote-csv-excel
depends-on: 005, 006

## Why
Quotes are the only price source in v1 (L-02). This creates the new price store (L-07) with privacy (L-08)
and the confirm-before-save rule (L-16).

## Acceptance (observable behaviour)
- [ ] New schema via migration: suppliers, quotes (file, supplier, quote date, validity, VAT basis, owner, reserved visibility column), quote lines (description, qty, unit, unit price, source row). RLS: tenant-private.
- [ ] Upload CSV/Excel → deterministic parse (no AI) → review table showing every extracted row next to its source row number; user can edit, delete rows, set supplier/date/VAT, then confirm.
- [ ] Nothing is written to the price tables until the user confirms.
- [ ] Prices stored exactly as in the file (incl/excl VAT recorded, never converted silently).
- [ ] Another user cannot see the quote (tested against RLS).

## Proven on real data
- [ ] A real supplier quote file (or, until one arrives, a quote in the expected format, marked as interim): every stored row matches the file exactly.

## Notes / log
