# 003: No route invents a price, and no critical/high vulnerability ships
status: todo
owner: implementer
branch: fix/003-security-and-laws
depends-on: 001

## Why
The audit found `/api/estimate` asks DeepSeek for a ZAR `basePrice` and returns a hardcoded `95` on failure: a
Law 1 + Law 2 Sev-1, live for any logged-in user, with no UI caller. `npm audit` shows 1 critical (Next.js ≤ 16.4.4)
and several high.

## Acceptance (observable behaviour)
- [ ] `/api/estimate` is deleted (no caller exists); a grep of every prompt in `src/` finds no request for a price/cost/ZAR value.
- [ ] No code path returns a hardcoded or default price on AI failure anywhere in `src/`.
- [ ] Next.js upgraded past the critical advisory; `npm audit --omit=dev` shows no critical or high.
- [ ] Check whether the `xlsx` CVE note (old BCSA-61) still applies to SheetJS 0.20.3 from the CDN; log the finding in `DECISIONS.md` and replace it only if still vulnerable.
- [ ] Regression test: a test asserts no AI prompt template asks for a price.

## Proven on real data
- [ ] Running app on the branch: BoQ upload and export still work after the Next upgrade.

## Notes / log
