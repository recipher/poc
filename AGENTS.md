# poc

SST v4 monorepo on AWS (`eu-west-2`): the Shell and the Apps it frames, plus shared packages. npm workspaces, Node 24.

- **Vocabulary**: use the terms in the glossaries `GLOSSARY-MAP.md` lists.
- **Changing how the Shell and Apps fit together** (framing, sign-in, sign-out, Isolation, permissions (FGA), the theme): read the ADRs in `docs/adr/` first.
- **Working in a package**: read its `README.md` first (`shell`, `auth`, `fga`, `frame`, `chrome`, `ui`, `access`, `worker`, `account`, `service`, `inbox`, `settings`, `notifications`, `db`, `history`, `events`, `nudge`, `stub`, `e2e`).
- **Working in an External App** (`external/<slug>/`, e.g. `external/holidays`): it has its own SST app, lockfile and checks, run from its directory. Read its `README.md` and ADRs 0023–0030 first.
- **Running locally, Isolation, databases, or setting up a stage or Auth0 tenant**: `docs/development.md`.

## Checks

Run from the root before calling work done: `npm run typecheck`, `npm run lint`, `npm test`, `npm run format:check`. Run the e2e suite on demand with `npm run e2e` (see `packages/e2e/README.md`), and coverage with `npm run test:coverage` (see `docs/development.md`). `npm test` and `npm run e2e` need Docker running, for the local Postgres.

The root checks don't cover `external/`: run an External App's own checks from its directory (see its `README.md`).

## Conventions

- Shared UI goes in `packages/ui`, the navigation and header in `packages/chrome`; app-specific components go in that app's `app/components`. Import shared pieces as `@poc/ui/components/<name>`, `@poc/ui/lib/utils` and `@poc/ui/globals.css`.
- Add a shadcn component from any app: `npx shadcn add <name> -c packages/shell`. The app's `components.json` routes it into `packages/ui`.
- Icons are Heroicons (`@heroicons/react`): `16/solid` at `size-4`, `20/solid` at `size-5`. shadcn generates `lucide-react` imports: swap them for Heroicons in anything `shadcn add` brings in.
- Loaders read data only through the App's `app/data` factory, from the router context (`context.get(workerDataContext)`), never through Kysely. See `packages/db/README.md`.
- Apps keep `vitest.config.ts` separate from `vite.config.ts`, because the React Router Vite plugin doesn't run under Vitest. Tests sit beside the code.

## Gotchas

- TypeScript is pinned to `~6.0.3` because typescript-eslint supports only `<6.1.0`. Upgrade both together.
- Deploying (`npm run dev` runs `sst dev`, `npm run deploy` runs `sst deploy`) creates real AWS resources: leave it to the user.
- Migrations run automatically on every deploy, before the App's new server, so each must stay backwards-compatible with the code one deploy behind: expand now, contract in a later deploy ([ADR 0012](docs/adr/0012-migrations-run-on-deploy-and-stay-backwards-compatible.md)). Never edit an applied migration: add another.
- External Apps run vendored `@poc/*` snapshots against the live Shell, so change `@poc/frame`'s contract list additively or by expand and contract ([ADR 0024](docs/adr/0024-the-shell-app-contract-changes-by-expand-and-contract-guarded-by-a-deploy-time-floor.md)). Never edit `external/*/vendor/` by hand: re-vendor with the External App's `npm run vendor`.

## Agent skills

### Issue tracker

Issues live in GitHub Issues on `recipher/poc`, worked with the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default labels, each named for its role: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Multi-context: `GLOSSARY-MAP.md` at the root lists a glossary per context, in `docs/glossary/`; the ADRs are system-wide, in `docs/adr/`. See `docs/agents/domain.md`.
