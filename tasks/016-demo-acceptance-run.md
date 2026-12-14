# 016: v1 is demo-ready, proven on production with real quotes
status: blocked: real quotes
owner: tester
branch: none
depends-on: 015 + real supplier quotes from the founder

## Why
The v1 definition of done (skill section 1).

## Acceptance (observable behaviour)
- [ ] On production: real SAPS Welkom BoQ + real supplier quotes, full flow with no errors in under 5 minutes.
- [ ] ≥ 80% of physical-trade lines priced from real quotes.
- [ ] Every priced cell traces to a quote line (spot-check 30).
- [ ] Every other line is "N/A · Awaiting quote" and in an RFQ.
- [ ] Zero fabricated numbers: grep of the export, API responses and UI for any price without a quote reference finds none.
- [ ] A screen recording of the full run.

## Proven on real data
- [ ] Evidence (coverage %, timings, recording link) recorded here and reviewed with the founder.

## Notes / log
