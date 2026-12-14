# 017: The repo is a monorepo: screens, business logic, database and infra each live on their own
status: todo
owner: implementer
branch: chore/017-monorepo
depends-on: 004 (runs before 005)

## Why
Founder request (L-32 to L-34). Business logic separated from Next.js is easier to test, review and reuse, and
agents get clear boundaries: a slice touches `core` for rules, `db` for schema, `web` for screens.

## Target layout (git root)
```
apps/web/          Next.js app: pages, components, thin API routes (auth → call core → respond)
packages/core/     Framework-free TypeScript: BoQ parsing, quote ingestion, matching, pricing, BCCEI, CIDB, export, RFQ
packages/db/       Supabase schema + migrations + generated types + typed client (no business rules)
packages/ui/       Shared React components (only if more than one app needs them; otherwise skip)
infra/             supabase/config.toml, edge functions, vercel.json, deploy/migration scripts
tasks/  docs/  .claude/  CLAUDE.md  README.md
```
Tooling: npm workspaces + Turborepo (keeps the existing npm lockfile; Vercel supports it natively).

## Acceptance (observable behaviour)
- [ ] `buildcompare-sa/` is gone; its code lives in the layout above with git history preserved (`git mv`).
- [ ] `packages/core` imports nothing from Next.js, React or Supabase; enforced by an ESLint import rule.
- [ ] API routes contain no business logic: auth, input validation, one call into `core`/`db`, response.
- [ ] `turbo run typecheck test lint build` passes from the root; CI uses it.
- [ ] Vercel project root updated to `apps/web`; preview deploy works.
- [ ] Any AWS leftovers (ECR/ECS references, Dockerfile, deploy.sh) removed (L-33).
- [ ] `CLAUDE.md`, `docs/ARCHITECTURE.md` and the owner skill's repo-layout rule updated.

## Proven on real data
- [ ] Preview deploy: login → projects → open project works, with no console errors.

## Notes / log
