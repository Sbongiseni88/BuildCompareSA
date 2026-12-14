# 009: AI proposes which quote line prices which BoQ line, and the contractor confirms the unsure ones
status: todo
owner: implementer
branch: slice/009-matching
depends-on: 006, 007

## Why
Decision L-17. Matching is the AI's only role in pricing: it picks the match; the price is the quote's.

## Acceptance (observable behaviour)
- [ ] For a project, AI proposes BoQ-line ↔ quote-line matches with a confidence score and a one-line reason; unit compatibility is checked deterministically.
- [ ] High-confidence matches apply automatically; the rest appear in a "Confirm matches" queue (accept / reject / pick another line).
- [ ] Matches persist and can be undone; re-running never overwrites a user-confirmed match.
- [ ] No ZAR value is ever passed to or returned from the model.
- [ ] Unit mismatches (e.g. m³ vs bag) never auto-apply.

## Proven on real data
- [ ] SAPS Welkom BoQ + available quotes: sample 30 auto-applied matches; record precision. If below 90%, raise the threshold and log it in DECISIONS.md.

## Notes / log
