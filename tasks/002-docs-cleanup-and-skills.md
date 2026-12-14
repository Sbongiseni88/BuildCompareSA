# 002: Agents find only current truth in the repo
status: todo
owner: implementer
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
