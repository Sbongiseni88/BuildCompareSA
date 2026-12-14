# BuildCompare SA

A B2B tool for South African SME contractors bidding on government tenders.

The contractor uploads a **Bill of Quantities (BoQ)** and the **quotes their suppliers sent them**. The app
matches quote lines to BoQ lines, adds BCCEI-regulated labour, checks the contractor's CIDB grade, applies
their markup, and exports a **tender-ready sourcing file**. Any line no supplier has quoted on shows
**N/A · Awaiting quote** and goes into an **RFQ** the contractor sends out.

Every price in the product comes from a real supplier quote and can be traced back to it. The AI reads
documents and proposes matches; it never sets a price.

## Status

Being rebuilt around supplier quotes (v1 goal: demo-ready on a real SAPS BoQ with real quotes). The app
in production today still carries consumer-era screens and an old retail-price path that are being
removed. See [`tasks/BOARD.md`](tasks/BOARD.md) for what is in flight and
[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for how the system works right now.

## Stack

- **Next.js 16** (App Router), **React 19**, TypeScript, Tailwind v4, in `buildcompare-sa/`
- **Supabase**: auth (`@supabase/ssr`) and Postgres with row-level security
- **DeepSeek** (`deepseek-chat`, via the OpenAI-compatible `openai` SDK) with **Groq** as fallback, used
  only to read documents and propose matches
- **`xlsx`** (SheetJS CDN build) for spreadsheets, **`jspdf`** for the RFQ PDF
- Hosted on **Vercel** (project root directory: `buildcompare-sa`)

## Run it locally

Requirements: Node.js 20+ (CI uses 20), npm.

```bash
cd buildcompare-sa
npm ci
# create .env.local (it is gitignored) with:
#   NEXT_PUBLIC_SUPABASE_URL=https://<project>.supabase.co     required (auth + data)
#   NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon key>                   required
#   DEEPSEEK_API_KEY=<key>                                      required for BoQ reading
#   GROQ_API_KEY=<key>                                          optional fallback
npm run dev   # http://localhost:3000, then sign up / sign in
```

Without the Supabase variables every API route answers 401 (it fails closed on purpose). Without any AI
key, BoQ upload returns a clear "no AI provider" error rather than made-up data.

Database SQL currently lives as loose files in `buildcompare-sa/supabase/` (run in the Supabase SQL
editor). Task 005 replaces them with versioned migrations and a staging project.

## Commands (from `buildcompare-sa/`)

| Command | Purpose |
|---|---|
| `npm run dev` | Dev server on port 3000 |
| `npm run build` / `npm run start` | Production build / run it |
| `npm test` | Jest suite |
| `npx tsc --noEmit` | Typecheck |
| `npx eslint src/` | Lint the app code |

## Working on this repo

Development is run by Claude agents under the rules in
[`.claude/skills/buildcompare-owner/SKILL.md`](.claude/skills/buildcompare-owner/SKILL.md) (start there,
or at [`CLAUDE.md`](CLAUDE.md)). Privacy notes for stored contractor data: [`docs/POPIA.md`](docs/POPIA.md).

## Compliance notes

- BCCEI wages in `buildcompare-sa/src/lib/bccei/wages.ts` come from the Wage & Task Grade Collective
  Agreement, Gazette 54030 No. R. 7045 (effective 2 February 2026 to 31 August 2028). The UI shows the
  caveat that site-specific agreements may supersede them.
- CIDB tender-value limits in `src/lib/cidb.ts` are revised periodically; confirm before a bid.

## License

Private. All rights reserved.
