# 008: Contractor uploads a text-PDF quote and confirms what the AI read
status: todo
owner: implementer
branch: slice/008-quote-pdf
depends-on: 007

## Why
Most SA supplier quotes arrive as PDFs. The AI may read printed prices (copying, not inventing, Law 1) but
misreads happen, so the 007 review table is the guard.

## Acceptance (observable behaviour)
- [ ] Text-PDF quote → AI extraction (DeepSeek → Groq → error) → the same review table as 007, with page numbers.
- [ ] Each extracted price must appear verbatim in the PDF text; rows where it doesn't are flagged red and can't be confirmed until edited.
- [ ] Where a line total is printed, qty × unit price is checked against it and mismatches flagged (a check, never a correction).
- [ ] Scanned PDF → the "not supported yet" message.
- [ ] AI failure → a clear error, never a partial or guessed price.

## Proven on real data
- [ ] A real PDF quote: every confirmed row matches the PDF; flagged rows were real ambiguities.

## Notes / log
