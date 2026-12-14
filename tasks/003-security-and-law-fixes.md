# 003: No route invents a price, and no critical/high vulnerability ships
status: in-progress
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
- [ ] (PM) Law 1: `batchAIEstimate` in `src/lib/batch-price-resolver.ts` (and any other prompt found by grep) no longer asks an LLM for a ZAR value.
- [ ] (PM) Law 2: the "virtualized" ZAR rate book `src/lib/pg-services.ts` (`PG_SERVICE_RATES`, `estimatePgService`) is removed; Preliminaries/P&G lines from `/api/prices/boq-batch` come back as honest N/A. The P&G spread tool stays only if it spreads a user-entered amount and invents nothing. `PriceSearchHub.tsx` "Grand Bid Estimate" compiles without the removed rate book.
- [ ] (PM) Regression test: `/api/prices/boq-batch`'s resolver returns N/A (not a number) for a Preliminaries line.
- [ ] (PM) `continue-on-error` removed from the npm audit step in `.github/workflows/ci.yml`.
- [ ] (PM, deferred from 001) `src/app/auth/callback/route.ts` validates `next` with `resolveSafeNextPath` (no open redirect via `next=@evil.com`).

## Proven on real data
- [ ] Running app on the branch: BoQ upload and export still work after the Next upgrade.

## Notes / log
