# Running locally

## Hostnames

Each package is served at the root of its own origin, and the Shell frames each App's origin at `/<slug>/*`.

- **`qa`**: `<name>.poc.qa.testglobal.net` (the Shell is `platform`), in the zone `infra/domain.ts` looks up.
- **The MCP gateway** has a hostname there too, `mcp`, and only there ([A stage's External agents](external-agents.md#a-stages-external-agents)).
- **Other deployed stages**: their CloudFront URLs. They have no Shell URL, so they set no `frame-ancestors` and get no Auth0: the Shell can't show the Apps there ([ADR 0003](../adr/0003-framing-is-allow-listed-and-fails-closed.md)), and their packages refuse every page.
- **Dev**: a hostname per package under `poc.localhost`, on a fixed port (`devUrl` in `infra/domain.ts`).
- **External Apps** follow the same convention (Holidays is `holidays`, on port 5180), computed on both sides: by the platform, for the Shell, and by the External App's own SST app, for itself ([External Apps](apps.md#external-apps)).

Each package gets its own hostname so each keeps its cookies to itself. On one shared `localhost`, every request carried every package's Auth0 Session and went over the dev servers' 16 KB header limit (a 431).

Chrome and Firefox resolve `*.localhost` themselves. Safari needs `npm run dev:hosts` (`-- remove` takes the entries out again). Node doesn't resolve them, so server-side code and Playwright's request API can't reach these hostnames.

## Isolation

`npm run dev:isolated -w @poc/<app>` runs one App without the Shell ([ADR 0006](../adr/0006-an-isolated-app-runs-without-the-shell-and-signs-itself-out.md)). It takes its links from your personal stage through `sst shell`, so `sst dev` must have deployed that stage once. It uses the App's usual port, so it can't run alongside `sst dev`'s copy of the App. `POC_ISOLATED` is honoured only on a dev server: a production build ignores it.

An App with a database reads the local one through those links, so the container must be up ([Databases](databases.md)). Isolation doesn't start it: run `npm run db:up` if `sst dev` hasn't since Docker last restarted.

An Isolated App's writes still publish their Events, to your personal stage's Bus, but it receives none: its subscriber runs only under `sst dev`, so its Copies don't move ([Events](events-and-nudges.md#events)). Its pages still hear Nudges for its own records, but not for its Copies ([Nudges](events-and-nudges.md#nudges)).

## Impersonation

An Administrator can act as another User, from "Sign in as…" in the Shell's user menu, or an Isolated App's ([ADR 0015](../adr/0015-impersonation-is-a-dev-only-record-keyed-by-sid.md)). List who can be impersonated, by email, comma-separated, in `POC_IMPERSONATE` in a `.env` at the repo root (gitignored; copy `.env.example`):

```sh
cp .env.example .env
# then in .env:
POC_IMPERSONATE=bob@example.com,carol@example.com
```

`npm run dev` reads `.env` in its infra (`sst dev` doesn't load it into the config itself), and each App's `npm run dev:isolated` loads it through `sst shell`. A value set on the command line wins over it: `POC_IMPERSONATE=bob@example.com npm run dev`.

- **Dev only.** It's honoured only on a dev server, so a production build ignores it. Its `ImpersonationTable` table (linked as `ImpersonationRecord`) and `ImpersonationLookup` Auth0 client (read-only, `read:users` on the Management API) are created on every stage but `qa`, and linked to the Shell and every App, which may only read the record; without them the Shell offers nothing.
- **Only an Administrator, as FGA says**, can start one: `administrator` on `platform:poc` in your local `dev` store, which `POC_ADMINISTRATORS` grants (see [FGA](fga.md)), asked of you, never the User you're Impersonating. If FGA can't answer, "Sign in as…" isn't offered, and starting one fails with an error.
- **Only Users in the dev tenant** can be impersonated, and not a blocked User: the dialog shows those listed emails disabled, saying why ("not in the dev tenant", "blocked"). It leaves out your own email, if it's listed. Another Administrator can be. The Impersonation ends when you switch back, sign out, or the Session expires.
- **Every App treats you as the Impersonated User**: its loaders read their data, FGA is asked as them, so the Shell's navigation and every App's gate show what they see (ADR 0036), and what you write records them as its Author. `sst dev` hands each App `POC_IMPERSONATE` too. An App under the Shell only honours an Impersonation: you start and end it from the Shell header.
- **In Isolation**, an App offers it as the Shell does: "Sign in as…" lands on the App's own `/`, and "Switch back" stays on the page. It reads `POC_IMPERSONATE` from the same `.env`, which `sst shell` passes on. It needs the links, so `sst dev` must have deployed the stage since Impersonation arrived. The record is keyed by the Session's `sid`, so any other package on the same Session follows it too.

## The Assistant's Tools

An App offers the Assistant Tools from two endpoints that accept only the credential the Shell's server signs ([`@poc/tools`](../../packages/tools/README.md), [ADR 0091](../adr/0091-the-shell-proves-the-user-to-an-app-with-a-signed-assertion-carrying-its-auth0-id-token.md)), so neither a browser nor `curl` can call one.

### Running a Tool by hand

To see what a Tool returns while building it, run it as a given User, without the Shell:

```sh
npm run tool -w @poc/worker -- find_workers '{"query":"kenji"}' --as alice@example.com
```

Account has the same script: `npm run tool -w @poc/account -- find_accounts '{"query":"brightside"}' --as alice@example.com`. So has an External App that offers Tools, run from its own directory, as its README shows.

- **It prints what the Shell would get**, the result or the refusal, then the endpoint's status and the result's size in bytes against the most a result may be (`@poc/tools`' `resultLimitBytes`).
- **It reads the local database** as the App's read-only role, and **asks the local OpenFGA's `dev` store** as the User with that email, through the tool gate as the endpoint does: a User without `can_use_tools` on the App gets its 403. So it needs `npm run db:dev` and `npm run fga:dev` to have run, and no personal stage or AWS credentials. After a change to the model, run `npm run fga:dev` again: until then the store doesn't know the new relation and the script says FGA didn't answer.
- **The input is optional**, and without arguments it lists the App's Tools.
- **A Tool that acts takes `--step propose` or `--step do`**, and `do` really does it ([`@poc/tools`](../../packages/tools/README.md#running-a-tool-by-hand)).
- **The User needs no Auth0 account**: FGA knows a User by their email. Who holds what in the `dev` store follows the seed and `POC_ADMINISTRATORS` ([The local OpenFGA](fga.md#the-local-openfga)).

## Test coverage

`npm run test:coverage` runs `npm test`'s suites with coverage, on demand, one package at a time rather than in `npm test`'s single run (under Vitest's projects, coverage settings are the whole run's, not each package's): it's not one of the checks, and it reports without failing on low numbers. Like `npm test`, it needs Docker. `npm run test:coverage -w @poc/<name>` runs one package's.

- **One report per package**, in `packages/<name>/coverage/`: open `index.html`, or point an editor at `lcov.info`. The terminal shows a summary table for each. `infra/`'s lands in `coverage/` at the root.
- **Every source file counts**, tested or not: each package's `vitest.config.ts` passes its source globs to `coverage()` in the root's `vitest.coverage.ts`, which holds the settings they share. Generated output and test scaffolding are left out, and so is code that isn't ours to measure:
  - **`infra/`'s SST resource declarations**, which only run under SST. Its modules with logic of their own count: those the test beside them imports.
  - **shadcn’s components in `@poc/ui`**, listed in its `vitest.config.ts`, except those we’ve added behaviour to and test. Add a component there when `npx shadcn add` brings one in.
- The e2e suite isn’t covered.

## Worktrees

A fresh `git worktree` has no `node_modules` and no `.sst/platform`, which `npm run typecheck`, `npm run lint`, `npm run knip` and `npm test` all need.

- **Platform checks**: run `npm ci` at the worktree root (its `postinstall` runs `sst install` for `.sst/platform`, deploying nothing). If `SST_STAGE` isn’t set in a headless shell, prefix `SST_STAGE=local npm ci`.
- **External App checks**: each `external/<slug>/` has its own lockfile, `node_modules` and `.sst/platform`; run `npm ci` inside that directory before running its checks.
- **Quick doc/format checks without installing**: `node scripts/lint-docs.ts` needs no `node_modules` (Node 24 strips types natively).
