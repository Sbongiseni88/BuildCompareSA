# 015: The full flow runs on production in under 5 minutes and fails gracefully
status: todo
owner: implementer
branch: chore/015-hardening
depends-on: 012, 013, 014

## Why
v1 bar items 1 and 5: on production, fast, error-free.

## Acceptance (observable behaviour)
- [ ] 2,961-row BoQ: upload → parse → match → priced view → export under 5 minutes end to end on production (measure; fix the slowest step).
- [ ] Rate limiting shared across instances (pick a free-tier option or Postgres counter; ask the founder if it costs money).
- [ ] Every failure state (AI down, bad file, timeout) shows a human message and never a partial price.
- [ ] Error monitoring in place for production.
- [ ] Production deploy done via the 005 flow.

## Proven on real data
- [ ] Timed production run on SAPS Welkom with timings per step recorded here.

## Notes / log
