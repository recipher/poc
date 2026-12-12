# Time

Time is the third **External App**: a React Router App the Shell frames at `/time`, built, checked and deployed on its own, as another team's App would be ([ADR 0025](../../docs/adr/0025-an-external-app-deploys-from-its-own-sst-app-and-rebuilds-the-platforms-links-from-ssm.md)), as [Holidays](../holidays/README.md) and [Entities](../entities/README.md) are. It will frame **Workers** for leave, absence and timesheets, read-only. Its Users are exactly Worker's: a **Worker** themself, an **Account Owner**, a **Workforce manager** and an **Administrator**, but not a **Payroll manager** ([ADR 0065](../../docs/adr/0065-an-app-can-share-another-apps-viewers-through-a-fixed-tuple.md)). It lives outside the platform's npm workspaces, with its own `package.json`, lockfile and checks.

So far it's a scaffold: sign-in, the App gate, Shell mode and Isolation. Its `/` is a placeholder until the Worker list lands. It has no database yet.

## Setup

From a clean checkout, with Node 24 (`.nvmrc`) and AWS credentials for the platform's account:

```sh
cd external/time
# Its postinstall runs `sst install`: SST's platform types and providers,
# which `npm run typecheck` needs. It deploys nothing.
npm ci
cp .env.example .env
```

Then, once per tenant, set the secrets (below), and run the platform's stage first ([Shell mode](#shell-mode)).

Time has its own SST app, `poc-time`, in `sst.config.ts` and `infra/`: the platform's AWS account, `eu-west-2`, Auth0 tenants and stage names, with its own pinned `sst` version. It declares Time's site, `Time`, its own Auth0 client, linked as `TimeAuth`, and where it asks FGA, linked as `TimeFga` ([FGA](#fga)), and it links the platform's `Auth0`, `SignOutRecord`, and off `qa` `ImpersonationRecord` and `ImpersonationLookup`, which `platformLinks()` rebuilds from what the platform publishes to SSM. The site gets `SHELL_URL` and `APP_URL` from the platform's hostname convention, repeated in `infra/domain.ts` (label `time`, dev port 5183), `POC_IMPERSONATE` from `impersonationEnvironment()`, and the Maintenance switch's name and read grant from `platformMaintenance()` ([Maintenance](#maintenance)).

The AWS resources a deploy creates are Time's server (the `Time` site's Lambda and its assets) and, on `qa`, its certificate, DNS record and CloudFront distribution. In Auth0 it creates Time's client, its credentials and its enablement on the database connection.

### The deploy client

Time's Auth0 client is deployed by its own `poc-time-deploy` machine-to-machine client on each tenant, which deploys Time's Auth0 client and nothing else.

| Secret              | Value                                       |
| ------------------- | ------------------------------------------- |
| `Auth0Domain`       | the tenant's canonical `*.auth0.com` domain |
| `Auth0ClientId`     | `poc-time-deploy`'s client id               |
| `Auth0ClientSecret` | `poc-time-deploy`'s client secret           |

Create `poc-time-deploy` in the tenant's dashboard (Applications → Create Application → Machine to Machine), authorized for the Auth0 Management API with only these scopes, as `poc-entities-deploy` is:

- `read:clients`, `create:clients`, `update:clients`, `delete:clients`
- `read:client_keys`, `update:client_keys` (reading the client's secret back, and setting how it authenticates)
- `read:connections`, `update:connections` (looking `Global` up, and enabling the client on it)

Set the secrets for every personal stage with `--fallback`:

```sh
npx sst secret set Auth0Domain <tenant>.auth0.com --fallback
npx sst secret set Auth0ClientId <client id> --fallback
npx sst secret set Auth0ClientSecret <client secret> --fallback
```

Time's client, in `infra/auth.ts`, is declared as the platform declares a Platform App's in its `infra/auth.ts`, and as Entities declares its own: `regular_web`, named `poc-<stage>-time`, RS256 pinned, `/auth/callback`, a logout URL back to its own `/` everywhere but `qa` ([ADR 0006](../../docs/adr/0006-an-isolated-app-runs-without-the-shell-and-signs-itself-out.md)), `initiateLoginUri` on `qa`, `ClientCredentials`, a random cookie secret, and one `ConnectionClient` on the database connection. When the platform changes how it declares its Apps' clients, change Time's to match.

### FGA

Time asks FGA itself, with its own `time` client, read-only on the platform's store, so it can be revoked or rotated without touching anyone else's. `infra/fga.ts` links it to the site as `TimeFga`, in `@poc/fga`'s `FgaLink` shape, and `app/lib/fga.server.ts` builds an asker from it for each request, as the request's User, the Impersonated one while an Impersonation runs ([ADR 0036](../../docs/adr/0036-the-check-lives-in-poc-fga-asked-live-as-the-requests-user-and-an-external-app-asks-fga-itself.md)):

- **Under `sst dev`** (Shell mode and Isolation), it asks the local OpenFGA's `dev` store, with no credentials, reading the store's ids from the platform's `.fga-keys.json` at the repo root, which the platform's `npm run dev` writes. Without that file, `npm run dev` stops and says so.
- **On `qa` and production**, it asks the stage's Auth0 FGA store, reading what the platform publishes under `/poc/<stage>/platform/fga/…`, as the `time` client, from two secrets:

| Secret                | Value                      |
| --------------------- | -------------------------- |
| `FgaTimeClientId`     | the `time` client's id     |
| `FgaTimeClientSecret` | the `time` client's secret |

**Stage setup.** On each stage with FGA, make the `time` client by hand in Auth0 FGA's dashboard (Settings → Authorized Clients), with only the "Read and query" permission, beside the platform's `deploy`, `writer` and `reader`, Holidays' `holidays` and Entities' `entities` (the platform's docs/development.md, "A stage's FGA"). Set its secrets for the stage alone:

```sh
npx sst secret set FgaTimeClientId <client id> --stage qa
npx sst secret set FgaTimeClientSecret <client secret> --stage qa
```

Personal stages need neither.

**The gate.** The root's last middleware, the vendored `appGate`, checks `can_view` on `app:time`. The platform's model gives `app:time` the viewers of `app:worker` through one fixed tuple, `app:time#viewers_of@app:worker` ([ADR 0065](../../docs/adr/0065-an-app-can-share-another-apps-viewers-through-a-fixed-tuple.md)), so whoever may use Worker may use Time. Anyone else sees Not permitted with Worker's reason, "There are no workers here for you to see.", and when FGA doesn't answer, Time answers 503 with "Time couldn't check your access" and Try again, never a refusal. `/auth/*` goes through without asking.

### Setting them from `.env`

`npm run secrets:set` sets them from `.env` (`scripts/set-secrets.sh`), each from its upper-case variable, listed in `.env.example`: the deploy client's three on every stage, and the `time` FGA client's two only with `--stage qa` or `--stage production`:

| Variable                 | Secret                |
| ------------------------ | --------------------- |
| `AUTH0_DOMAIN`           | `Auth0Domain`         |
| `AUTH0_CLIENT_ID`        | `Auth0ClientId`       |
| `AUTH0_CLIENT_SECRET`    | `Auth0ClientSecret`   |
| `FGA_TIME_CLIENT_ID`     | `FgaTimeClientId`     |
| `FGA_TIME_CLIENT_SECRET` | `FgaTimeClientSecret` |

It fails, setting none, if any it needs is missing or empty, and passes its arguments on to `sst secret set`, so `npm run secrets:set -- --fallback` sets every personal stage's. With `--stage <stage>` it reads `.env.<stage>` instead of `.env`, if that exists.

### `.env`

`.env` (gitignored, from `.env.example`) holds the secrets' values for `npm run secrets:set`, and `POC_IMPERSONATE`, the emails an Administrator may impersonate ([ADR 0015](../../docs/adr/0015-impersonation-is-a-dev-only-record-keyed-by-sid.md)). Who is an Administrator, and so may start one in Isolation, FGA says, through `TimeFga` (`timeAdministratorCheck` in `app/lib/fga.server.ts`). In Shell mode, list the same emails as the platform's `.env`, so Time honours the Impersonations the Shell starts.

## Shell mode

Time framed by the Shell at `http://platform.poc.localhost:5173/time`, with each on your personal stage. Both default to the same stage name, so they find each other with no configuration.

1. In the platform's checkout, `npm run dev`, as usual. Its first run on a stage publishes the values Time rebuilds its links from, and it sets the local OpenFGA up and writes `.fga-keys.json`. Who may use Time is then whoever may use Worker in FGA's `dev` store.
2. In **its own terminal** (a new window or tab, not a pane of the platform's `sst dev` multiplexer), from `external/time/`:

   ```sh
   npm run dev
   ```

   It runs `sst dev`, which deploys Time's Auth0 client and links, then runs `react-router dev` at `http://time.poc.localhost:5183`, on a strict port.

Sign-in, sign-out, the theme, navigation and Impersonation then work as for Entities. Time's own URL, opened directly, puts you back in the Shell through its Bridge.

## Isolation

```sh
npm run dev:isolated
```

It runs Time alone, without the Shell and with no platform process running ([ADR 0006](../../docs/adr/0006-an-isolated-app-runs-without-the-shell-and-signs-itself-out.md)): `sst shell --target Time` hands it its links, then `react-router dev` runs with `POC_ISOLATED=1`. It draws the navigation and header itself, its sidebar showing the Apps FGA says the User sees, and signs itself in and out. It uses the same port as `npm run dev`, so it can't run alongside it.

`sst shell` hands out the links your stage had when `npm run dev` last deployed it, so on a new stage, or whenever a change adds a link, run `npm run dev` until it's up, then stop it, before `npm run dev:isolated`. Otherwise it fails on its first request with `"TimeFga" is not linked in your sst.config.ts`, naming whichever link is missing.

## Per stage

The platform deploys first, with Time's Admission (its navigation entry, the FGA model's `viewers_of` and the fixed tuples), then Time.

## `qa`

On `qa`, Time runs at `https://time.poc.qa.testglobal.net`, framed by the Shell at `https://platform.poc.qa.testglobal.net/time`. Its site declares that hostname on the `qa` zone (`poc.qa.testglobal.net`), with its own certificate, DNS record and CloudFront distribution, which SST creates and removes with Time's stage. On `qa` its Auth0 client has no logout URL, since only the Shell signs out there, and has `initiateLoginUri`. It links no Impersonation records: Impersonation is dev-only.

1. **The secrets**: create `poc-time-deploy` on the `qa` tenant, with the scopes [above](#the-deploy-client), and the `time` FGA client on `qa`'s store ([FGA](#fga)), then set their five secrets for `qa` alone, by hand or from `.env.qa` with `npm run secrets:set -- --stage qa`:

   ```sh
   npx sst secret set Auth0Domain <qa tenant>.auth0.com --stage qa
   npx sst secret set Auth0ClientId <client id> --stage qa
   npx sst secret set Auth0ClientSecret <client secret> --stage qa
   npx sst secret set FgaTimeClientId <client id> --stage qa
   npx sst secret set FgaTimeClientSecret <client secret> --stage qa
   ```

2. **Deploy in the [order above](#per-stage)**: the platform (`npm run deploy:qa` in its checkout), then Time (`npm run deploy:qa` here).

## Maintenance

Time honours **Maintenance** ([ADR 0048](../../docs/adr/0048-maintenance-is-a-runtime-switch-in-ssm-checked-before-sign-in-with-subscribers-paused-behind-sqs.md)) through the vendored `@poc/auth`. The platform's `npm run maintenance -- on time --stage <stage>`, or `on suite`, shuts it, and `off` reopens it: the root's maintenance middleware, first in its chain, answers every request, `/auth/*` included, with a 503 and the maintenance page, before Isolation and sign-in, framed, at its Own URL and in Isolation. The site reads the switch, `/poc/<stage>/platform/maintenance`, with `ssm:GetParameter` on it alone, from the vendored `platformMaintenance()` (`infra/maintenance.test.ts` holds it to that). In Isolation and tests, set `POC_MAINTENANCE` to the switch's JSON instead. **Planned Maintenance** ([ADR 0054](../../docs/adr/0054-planned-maintenance-is-announced-in-the-switch-under-its-own-key-and-never-starts-by-itself.md)) shuts nothing: in Isolation the root loader hands `plannedFor("time")` to `isolationData`, so the vendored chrome shows the suite's banner and Time's own above the page. Time has no background writers yet: its row in the platform's `infra/writers.ts` is empty, and the platform's `writers.test.ts` holds that row to `infra/`.

## Checks

Run these from `external/time/` before calling work done. The platform's root checks don't cover `external/`; CI runs them in its `time` job.

| Script                 | Runs                                             |
| ---------------------- | ------------------------------------------------ |
| `npm run typecheck`    | `react-router typegen && tsc`, twice             |
| `npm run lint`         | `eslint .`                                       |
| `npm test`             | `vitest run`                                     |
| `npm run format`       | `prettier --write .`                             |
| `npm run format:check` | `prettier --check .`                             |
| `npm run vendor`       | re-vendors `@poc/*`, then runs the rest          |
| `npm run e2e`          | the Playwright suite, in Isolation ([e2e](#e2e)) |

- TypeScript and its strictness match the platform's (`~6.0.3`, `strict`, `verbatimModuleSyntax`, `isolatedModules`), because `tsc` type-checks the vendored `@poc/*` source as well as Time's own. The SST app is type-checked apart, with `tsc -p tsconfig.sst.json`, which needs `.sst/platform`: `npm ci`'s postinstall installs it with `sst install`.
- `vitest.config.ts` is kept separate from `vite.config.ts`, because the React Router Vite plugin doesn't run under Vitest. Tests sit beside the code: `app/root.test.tsx` the root gate (a User FGA lets in sees the page, anyone else Not permitted with Worker's reason and no page's loader run, FGA not answering a 503 with Try again, `/auth/*` let through) and the Isolated sidebar's Apps; `app/routes.test.ts` which paths `app/routes.ts` serves; `app/maintenance.test.ts` the maintenance page with a 503 under Time's entry or the suite's, framed, at its Own URL and in Isolation, `/auth/*` included; `infra/maintenance.test.ts` that the site can read the switch; `app/lib/fga.server.test.ts` the Administrator check; `infra/fga-link.test.ts` the `TimeFga` link's properties; and `app/routes/not-found.test.ts` that any other path is a 404.

### e2e

A small Playwright suite of Time's own, in Isolation, against the vendored `@poc/stub` standing in for Auth0 and the sign-out record ([ADR 0029](../../docs/adr/0029-an-external-app-runs-its-e2e-in-isolation-against-a-vendored-poc-stub.md)), as Entities' is. It needs no AWS and no Auth0, but it needs Docker, for the local OpenFGA. Run it on demand:

```sh
npx playwright install chromium   # first time
npm run e2e
```

- **Its servers** (`playwright.config.ts`, with ports, URLs, the client and Users in `e2e/config.ts`): the stub at `https://localhost:5385` (`e2e/stub.ts`), with a self-signed certificate `npm run e2e` makes first, and Time as `dev:isolated` runs it at `http://time.poc.localhost:5384`. Ports of their own, so it runs alongside `npm run dev`, the platform's e2e, Holidays' and Entities'.
- **Its FGA store** is `time-e2e`, in the local OpenFGA beside the platform's, Holidays' and Entities'. `npm run e2e` runs `e2e/fga.ts` first, which makes it up to date with the platform's model and fixed tuples, empties it and seeds it with alice its only Administrator and paula a Payroll manager of Acme Construction, as the Account App would write her, then writes its ids to git-ignored `e2e/.fga.json`. Run the suite through `npm run e2e`: Playwright alone fails without that file.
- **Its Users**: `alice`, an Administrator, signs in by default; `bob`, with no tuples, with `test.use({ user: "bob" })`; `paula`, a Payroll manager, with `test.use({ user: "paula" })`.
- **Its specs** (`e2e/tests/`): `sign-in.spec.ts`, alice gets in and signs out back to the stub's sign-in, and bob and paula see Not permitted with Worker's reason.

## The vendored `@poc/*` packages

Time depends on `@poc/frame`, `@poc/chrome`, `@poc/auth`, `@poc/ui`, `@poc/db`, `@poc/history`, `@poc/events` and `@poc/fga`, and, as a dev dependency, `@poc/stub`, as `npm pack` tarballs in `vendor/`, referenced as `file:vendor/poc-<name>-0.1.0-<sha>.tgz`, all from one platform commit that admits Time, whose full sha is in their names. They hold raw `.ts` and `.tsx` source with no build step: Vite inlines them, and the lockfile's integrity hashes pin them.

- **Never edit `vendor/` by hand**, and never install a `@poc/*` package another way. Re-vendor instead.
- **Styles:** the root imports `@poc/ui/globals.css`, whose `@source` lines find the classes in the vendored `@poc/ui` and `@poc/chrome` as well as Time's own.

### Re-vendoring

```sh
npm run vendor
```

It runs the platform's `npm run pack:poc` in the platform checkout (`POC_PLATFORM`, by default `../..`), which refuses a dirty tree, so commit there first; replaces the tarballs in `vendor/`; rewrites the `file:vendor/…` specifiers in `package.json`; then runs `npm install`, `typecheck`, `lint`, `test` and `format:check`. Commit `vendor/`, `package.json` and `package-lock.json` together.

Re-vendor when the platform raises the Contract floor above the Contract level you vendored, or when you want a newer `@poc/*`. The Shell–App contract changes only additively or by expand and contract ([ADR 0024](../../docs/adr/0024-the-shell-app-contract-changes-by-expand-and-contract-guarded-by-a-deploy-time-floor.md)), so a snapshot keeps working with the live Shell until then.
