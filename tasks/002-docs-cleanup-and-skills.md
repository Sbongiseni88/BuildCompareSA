# 002: Agents find only current truth in the repo
status: in-review
owner: reviewer
branch: chore/002-docs-cleanup
depends-on: 001

## Why
31 .md files and 13 stray scripts describe the old consumer app, the 7-store scraper and the middle-man
workflow. Agents treat any .md as instructions. Decisions L-25 to L-31.

## Acceptance (observable behaviour)
- [ ] Every listed file is read before deletion; still-true facts move into the living docs or skills.
- [ ] Living docs exist at the git root: `CLAUDE.md` (≤ 40 lines: layout, run/test commands, "load buildcompare-owner"), one `README.md` (merged from both), `docs/ARCHITECTURE.md` (current system, honestly marking what is about to change), `docs/POPIA.md`.
- [ ] Three domain skills rewritten from scratch against the current code in `.claude/skills/`: BoQ parsing, BCCEI labour (wages only in `src/lib/bccei/wages.ts`, Gazette citation kept), quote pricing (two laws, dynamic columns, N/A · Awaiting quote).
- [ ] Deleted: `buildcompare-sa/{devs/, .agent/, PROJECT_CONTEXT.md, TECHNICAL_SPEC.md, PROJECT_HANDOFF.md, API_SETUP.md, DEPLOYMENT_GUIDE.md, DEPLOYMENT_READINESS.md, POPIA_COMPLIANCE.md, README.md, COST_BREAKDOWN_PROPOSAL.txt}`, the 13 one-off `*.py` scripts in `buildcompare-sa/`, and root `{aws-gemin.md, DEMO_VIDEO_GUIDE.md, production_plan.md, push_commands.md, SUPABASE_FEEDBACK.md, SUPABASE_SETUP.md}` (SQL in the Supabase notes moves to `buildcompare-sa/supabase/` first if not already there).
- [ ] The PR description has one line per deleted file saying where its useful content went (or "nothing still true").
- [ ] Skill section 8's "until task 002" wording updated to past tense.

## Proven on real data
- [ ] `find . -name "*.md"` (excluding node_modules/venv) lists only the living docs, `tasks/` and `.claude/skills/`.
- [ ] A fresh agent asked "how are prices sourced?" answers "supplier quotes" from the repo alone.

## Notes / log
- 2026-12-14 Implementer: PR #3 (https://github.com/Sbongiseni88/BuildCompareSA/pull/3), branch `chore/002-docs-cleanup` from `3bb64a3`.
  Read every listed file, then: added `CLAUDE.md`, merged `README.md`, `docs/ARCHITECTURE.md`, `docs/POPIA.md`;
  wrote `.claude/skills/{boq-parsing,bccei-labour,quote-pricing}` from the current code (old `.agent/skills/` deleted);
  moved the feedback SQL to `buildcompare-sa/supabase/feedback.sql`; deleted all listed files; owner skill section 8 now past tense.
  The PR has the one-line-per-file salvage table. Checks: tsc clean, jest 333/333 (17 suites), eslint 0 errors (56 warnings),
  `find . -name "*.md"` lists only living docs, `tasks/`, `.claude/skills/`. No `src/` changes.
  Notes: only 12 `*.py` scripts existed (task said 13). Not on the list, left for 004 (DECISIONS row): `builders.html`,
  `cashbuild.html`, `scratch.js`, `test-lucide.js`, `test-script-skipped.js`; `src/` comments citing `.agent/` / `team_standards.md`.
  Not done here: the "fresh agent answers 'supplier quotes'" proof is for the Tester.
  Founder questions surfaced in `docs/POPIA.md` (PM to list under Open if wanted): DeepSeek (China) receiving quote text in 008,
  prod Supabase region, signup privacy notice, in-app account deletion, privacy contact address.
