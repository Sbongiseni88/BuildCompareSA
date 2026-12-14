# BuildCompareSA

B2B tool for South African SME contractors bidding on government tenders: BoQ + supplier quotes in,
tender-ready sourcing file out. **Prices come only from supplier quotes** (never AI, never a rate book).

**At the start of every session, load the `buildcompare-owner` skill** (`.claude/skills/buildcompare-owner/`).
It holds the two pricing laws, the locked decisions, the autonomy rules and the task loop.

## Layout (git root)
- `buildcompare-sa/`: the Next.js 16 app (code only). Becomes `apps/web` + `packages/*` in task 017.
- `tasks/`: `BOARD.md` (what's next), `DECISIONS.md` (log + open questions), one file per slice.
- `docs/ARCHITECTURE.md`: the current system. `docs/POPIA.md`: privacy for stored contractor data.
- `.claude/skills/`: `buildcompare-owner`, plus domain skills `boq-parsing`, `bccei-labour`, `quote-pricing`.
- `README.md`: for humans (product, setup, run).

No other planning, handoff or notes `.md` files: they go in `tasks/` or `docs/`, or nowhere.

## Run and check (from `buildcompare-sa/`)
```bash
npm ci                 # first time / after lockfile changes
npm run dev            # http://localhost:3000 (needs .env.local, see README)
npx tsc --noEmit       # typecheck
npm test               # Jest
npx eslint src/        # lint real code (plain `npm run lint` also walks local venv/ dirs)
npm run build          # production build
npm audit --omit=dev   # no new critical/high
```
All six must pass before a PR. CI (`.github/workflows/ci.yml`) runs them on every PR.

## Rules you will trip over
- Every API route handler starts with `requireUser()` from `src/lib/api-auth.ts`.
- AI chain: DeepSeek, then Groq, then throw (`src/lib/ai-chain.ts`). AI never produces a ZAR value.
- BCCEI wages live only in `src/lib/bccei/wages.ts`.
- Comments in `src/` that cite `.agent/...` or `team_standards.md` point at deleted docs; the rules now
  live in the skills above.
