# poc

SST v4 monorepo on AWS (`eu-west-2`): the Shell and the Apps it frames, plus shared packages. npm workspaces, Node 24.

- **Vocabulary**: use the terms in the glossaries `GLOSSARY-MAP.md` lists.
- **Changing how the Shell and Apps fit together** (framing, sign-in, sign-out, Isolation, FGA permissions, the theme): read the ADRs in `docs/adr/` first.
- **Working in a package** (`packages/<name>/`): read its `README.md` first, where it has one.
- **Working in an External App** (`external/<slug>/`, e.g. `external/holidays`): it has its own SST app, lockfile and checks, run from its directory. Read its `README.md` and `AGENTS.md` first.
- **Running locally, Isolation, databases, or setting up a stage or Auth0 tenant**: `docs/development.md`.

## Checks

Run from the root before calling work done: `npm run typecheck`, `npm run lint`, `npm run knip`, `npm test`, `npm run format:check`; CI runs them on every pull request (`.github/workflows/ci.yml`). Run the e2e suite on demand with `npm run e2e`, one run per machine (see `packages/e2e/README.md`), and coverage with `npm run test:coverage` (see `docs/development/local.md#test-coverage`). `npm test` and `npm run e2e` need Docker running, for the local Postgres; `npm run gallery:check` needs it for the browser.

A pull request that changes how anything in `packages/ui` looks also runs `npm run gallery:check`, as CI does: it compares the shared parts with their pictures. If a picture changed on purpose, run `npm run gallery:pictures`, commit the new ones, and say in the pull request which changed and why (`packages/gallery/README.md`).

A pull request that changes the Assistant's prompt, a Tool's description or `note`, or a model id pastes the summary of `npm run assistant:checks`, the live checks: they call Bedrock with your credentials at about $2 a full run, so nothing else runs them (`packages/assistant/README.md`, Live checks).

In a Claude Code cloud session, the default Node is 22 and the Docker daemon isn't running: put Node 24 first on the path (`export PATH=/opt/node24/bin:$PATH`) and start the daemon (`dockerd` in the background) before running the checks. If `node_modules` is missing, install with `SST_STAGE=cloud npm ci`: `sst install` can't name a stage for the `root` user, and the name deploys nothing.

The e2e suite in a cloud session: run it as CI does, `CI=1 npm run e2e -- --workers=2`, since the container has CI's 4 vCPUs. It needs two things the `poc` environment's setup script provides, so check both first:

- **The browsers** at the repo's Playwright builds: `npx playwright install --with-deps chromium firefox webkit`, which downloads from `cdn.playwright.dev` (on the environment's allowed hosts).
- **The suite's hostnames in `/etc/hosts`**, each `127.0.0.1 <name>.poc.localhost`, for `platform`, `home`, `worker`, `account`, `service`, `settings`, `access` and `inbox`: Node can't resolve `*.localhost` there. `Timed out waiting … from config.webServer` means one is missing, as an App in Isolation redirects its ready check to its hostname.

The root checks don't cover `external/`: run an External App's own checks from its directory (see its `AGENTS.md`).

## Conventions

- Shared UI goes in `packages/ui`, the navigation and header in `packages/chrome`; app-specific components go in that app's `app/components`. Import shared pieces as `@poc/ui/components/<name>`, `@poc/ui/patterns/<name>` (`packages/ui/README.md` says which folder holds what), `@poc/ui/lib/utils` and `@poc/ui/globals.css`.
- **Building or changing any page or component that Users see**: read `docs/design-system.md` first, for the patterns to reuse and the choices between them.
- Add a shadcn component with `npx shadcn add <name> -c packages/shell`, which routes it into `packages/ui`, then swap its `lucide-react` icons for Heroicons: `16/solid` at `size-4`, `20/solid` at `size-5`, and add it to the coverage excludes in `packages/ui/vitest.config.ts`. Lint rejects lucide and 24px icons, and database imports outside an App's `app/data`.
- Apps keep `vitest.config.ts` separate from `vite.config.ts`, because the React Router Vite plugin doesn't run under Vitest. Tests sit beside the code.

## Gotchas

- TypeScript is pinned to `~6.0.3` because typescript-eslint supports only `<6.1.0`. Upgrade both together.
- Deploying (`npm run dev` runs `sst dev`, `npm run deploy` runs `sst deploy`) creates real AWS resources: leave it to the user (`.claude/settings.json` denies it). Adding an AWS resource or IAM principal in `infra/` needs the user's go-ahead before it's built. An `infra/` change that creates neither (an `sst.Linkable`, a link, a computed URL or environment variable) doesn't: go ahead.
- The root typecheck needs SST's generated `.sst/platform`, which `npm ci` installs: each SST app's `postinstall` runs `sst install` (providers only, nothing deployed). The `sst-env.d.ts` files `sst dev` and deploys write are gitignored and not type-checked: links are typed by the hand-kept `sst-resource.d.ts` (`docs/development/secrets-and-infra.md`, Link types).
- Migrations run automatically on every deploy, before the App's new server, so each must stay backwards-compatible with the code one deploy behind: expand now, contract in a later deploy ([ADR 0012](docs/adr/0012-migrations-run-on-deploy-and-stay-backwards-compatible.md)). Never edit an applied migration: add another.
- External Apps run vendored `@poc/*` snapshots against the live Shell, so change `@poc/frame`'s contract list additively or by expand and contract ([ADR 0024](docs/adr/0024-the-shell-app-contract-changes-by-expand-and-contract-guarded-by-a-deploy-time-floor.md)). Never edit `external/*/vendor/` by hand: re-vendor with the External App's `npm run vendor`.

## Agent skills

### Issue tracker

Issues live in GitHub Issues on `recipher/poc`, worked with the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default labels, each named for its role: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Multi-context: `GLOSSARY-MAP.md` at the root lists a glossary per context, in `docs/glossary/`; the ADRs are system-wide, in `docs/adr/`. See `docs/agents/domain.md`.
