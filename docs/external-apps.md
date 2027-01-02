# Working in an External App

What every **External App** in `external/<slug>/` (Holidays, Entities, Time, Track, Files, Payroll, Expenses) shares: its SST app, setup, running it, its database, its Events, its checks and its vendored `@poc/*`. Each App's own `README.md` holds what it does and whatever is its own: its links beyond these, its extra secrets and scripts, its deploy order and its seed. The platform's side (Admission, the platform's stage first, the Contract floor, packing) is in [docs/development/apps.md](development/apps.md#external-apps).

Below, `<slug>` is the App's slug (`holidays`) and `<App>` its name in resource names (`Holidays`). Run every command from `external/<slug>/` unless it says otherwise.

## Its SST app

Each App has its own SST app, `poc-<slug>`, in `sst.config.ts` and `infra/`: the platform's AWS account, `eu-west-2`, Auth0 tenants and stage names, with its own pinned `sst` version ([ADR 0025](adr/0025-an-external-app-deploys-from-its-own-sst-app-and-rebuilds-the-platforms-links-from-ssm.md)). It declares:

- **The site**, `<App>`, which gets `SHELL_URL` and `APP_URL` from the platform's hostname convention, repeated in `infra/domain.ts` with the App's label and dev port, `POC_IMPERSONATE` from `impersonationEnvironment()`, and the Maintenance switch's name and read grant from `platformMaintenance()` ([Maintenance](#maintenance)).
- **Its own Auth0 client**, linked as `<App>Auth` ([The deploy client](#the-deploy-client)), **where it asks FGA**, linked as `<App>Fga` ([FGA](#fga)), and **its database**, linked as `<App>Database` ([The database](#the-database)).
- **The platform's links**, `Auth0`, `SignOutRecord`, `Credential` (the public keys an App that offers the Assistant Tools checks the credential by, [The Assistant's Tools](#the-assistants-tools)), `GatewayCredential` (what it checks the MCP gateway's by, empty on a stage without the gateway), `HomeCredential` (what an App that Home reads from checks Home's by, [ADR 0107](adr/0107-home-proves-the-user-to-an-app-it-reads-from-with-a-signing-key-of-its-own.md)), and off `qa` `ImpersonationRecord` and `ImpersonationLookup`, which `platformLinks()` rebuilds from what the platform publishes to SSM, and the platform's `Bus`, from `platformBus()`, granting only `events:PutEvents`, linked to whatever announces ([Announcing through an outbox](#announcing-through-an-outbox)).

Its `infra/` copies the platform's declarations, which are the reference: `infra/auth.ts` a Platform App's Auth0 client, `infra/database.ts` `declareAppDatabase`, `withRdsCertificates` and `declareOutboxSweep`, and `infra/subscriber.ts` `declareBusSubscriber`. When the platform changes one, change each App's to match.

## Setup

From a clean checkout, with Node 24 (`.nvmrc`) and AWS credentials for the platform's account:

```sh
cd external/<slug>
# Its postinstall runs `sst install`: SST's platform types and providers,
# which `npm run typecheck` needs. It deploys nothing.
npm ci
cp .env.example .env
```

Then, once per tenant, set the secrets (below), and run the platform's stage first ([Shell mode](#shell-mode)).

### The deploy client

Each App's Auth0 client is deployed by its own `poc-<slug>-deploy` machine-to-machine client on each tenant, which deploys that client and nothing else, so it can't change the tenant's settings, Actions or grants, and can be revoked on its own.

| Secret              | Value                                       |
| ------------------- | ------------------------------------------- |
| `Auth0Domain`       | the tenant's canonical `*.auth0.com` domain |
| `Auth0ClientId`     | `poc-<slug>-deploy`'s client id             |
| `Auth0ClientSecret` | `poc-<slug>-deploy`'s client secret         |

Create `poc-<slug>-deploy` in the tenant's dashboard (Applications → Create Application → Machine to Machine), authorized for the Auth0 Management API with only these scopes:

- `read:clients`, `create:clients`, `update:clients`, `delete:clients`
- `read:client_keys`, `update:client_keys` (reading the client's secret back, and setting how it authenticates)
- `read:connections`, `update:connections` (looking `Global` up, and enabling the client on it)

Set the secrets for every personal stage with `--fallback`:

```sh
npx sst secret set Auth0Domain <tenant>.auth0.com --fallback
npx sst secret set Auth0ClientId <client id> --fallback
npx sst secret set Auth0ClientSecret <client secret> --fallback
```

The client it deploys, in `infra/auth.ts`, is declared as the platform declares a Platform App's: `regular_web`, named `poc-<stage>-<slug>`, RS256 pinned, `/auth/callback`, a logout URL back to its own `/` everywhere but `qa` ([ADR 0006](adr/0006-an-isolated-app-runs-without-the-shell-and-signs-itself-out.md)), `initiateLoginUri` on `qa`, `ClientCredentials`, a random cookie secret, and one `ConnectionClient` on the database connection, looked up by name. The tenant's settings are the platform's alone.

### FGA

Each App asks FGA itself, with its own `<slug>` client, read-only on the platform's store, so it can be revoked or rotated without touching anyone else's ([ADR 0036](adr/0036-the-check-lives-in-poc-fga-asked-live-as-the-requests-user-and-an-external-app-asks-fga-itself.md)). `infra/fga.ts` links it to the site as `<App>Fga`, in `@poc/fga`'s `FgaLink` shape, and `app/lib/fga.server.ts` hands it to the vendored `@poc/fga/react-router.server`'s `routerFga`, whose `asker(email)` the root's middleware calls for each request, as the request's User (the Impersonated one, while an Impersonation runs):

- **Under `sst dev`** (Shell mode and Isolation), it asks the local OpenFGA's `dev` store, the one the platform's servers ask, with no credentials, reading the store's ids from the platform's `.fga-keys.json` at the repo root, which the platform's `npm run dev` writes (through `npm run fga:dev`). Without that file, `npm run dev` stops and says so.
- **On `qa` and production**, it asks the stage's Auth0 FGA store, reading the API URL, token issuer, store id and model id the platform publishes under `/poc/<stage>/platform/fga/…`, as the `<slug>` client, from two secrets, `Fga<App>ClientId` and `Fga<App>ClientSecret`.

On each stage with FGA, make the `<slug>` client by hand in Auth0 FGA's dashboard (Settings → Authorized Clients), with only the "Read and query" permission ([A stage's FGA](development/fga.md#a-stages-fga)), and set its secrets for that stage alone:

```sh
npx sst secret set Fga<App>ClientId <client id> --stage qa
npx sst secret set Fga<App>ClientSecret <client secret> --stage qa
```

Personal stages need neither.

**The gate.** The root's last middleware, the vendored `@poc/fga/react-router.server`'s `appGate("<slug>", rootData)`, is a live Check of `can_view` on `app:<slug>`, asked before any loader or action runs, so a page's data (`.data`, `?_routes=` included) and its actions are refused too. `/auth/*` goes through without asking. A User FGA says no to sees `NotPermitted` in place of any page, a missing one included, since a framed page can be opened by its own address. When FGA doesn't answer (it times out twice or throttles), or the App has no `<App>Fga` link, the gate answers 503 and every page offers Try again: never Not permitted. The root's error boundary shows either with the vendored chrome's `GateRefusal`, given the App's name and, if it has one, a reason. Its refusal carries the root's data, which `Layout` and the error boundary read with the vendored `@poc/frame`'s `useRootData`. In Isolation the sidebar too shows the Apps FGA says the User sees (`visibleAppsOf`, handed to the vendored chrome's `isolationData`).

**The tool gate.** An App that offers the Assistant Tools serves the two tool endpoints from the vendored `@poc/tools`, whose [README](../packages/tools/README.md) says what they accept and what they ask FGA. An External App checks the credential against the platform's `Credential` link, which `platformLinks()` rebuilds from SSM, and asks FGA through the same `<App>Fga` client as the gate above. `npm run tool` runs one Tool as a given User without the Shell ([Running a Tool by hand](development/local.md#running-a-tool-by-hand)), through `tsx`, on the App's local database and the local OpenFGA's `dev` store, from the platform's keys file.

**An App that writes tuples** has a second client, `<slug>-writer`, with only the permission to write and delete tuples, linked as `<App>FgaWriter` with its own two secrets, and writes them from a tuple outbox ([ADR 0034](adr/0034-each-app-writes-its-records-tuples-from-an-outbox-by-their-current-state.md)). Only Entities has one ([its README](../external/entities/README.md#fga-tuples)).

Who is an Administrator, and so may start an Impersonation in Isolation, FGA says too: `app/lib/auth.server.ts` passes `@poc/auth` an `isAdministrator` that asks `administrator` on `platform:poc` through `<App>Fga` (`<slug>AdministratorCheck` in `app/lib/fga.server.ts`).

### Setting them from `.env`

`npm run secrets:set` (`scripts/set-secrets.sh`) sets the secrets from `.env`, each from its upper-case variable, listed in `.env.example`: `AUTH0_DOMAIN`, `AUTH0_CLIENT_ID` and `AUTH0_CLIENT_SECRET` on every stage, any the App's README adds, and `FGA_<SLUG>_CLIENT_ID` and `FGA_<SLUG>_CLIENT_SECRET` only with `--stage qa` or `--stage production`. It fails, setting none, if any it needs is missing or empty, and passes its arguments on to `sst secret set`, so `npm run secrets:set -- --fallback` sets every personal stage's. With `--stage <stage>` it reads `.env.<stage>` instead of `.env`, if that exists: `npm run secrets:set -- --stage qa` sets `qa`'s from `.env.qa`.

### `.env`

`.env` (gitignored, from `.env.example`) holds the secrets' values for `npm run secrets:set`, and `POC_IMPERSONATE`, the emails an Administrator may impersonate ([ADR 0015](adr/0015-impersonation-is-a-dev-only-record-keyed-by-sid.md)). It's the App's own, apart from the platform's: `npm run dev` reads it in `sst.config.ts`, and `npm run dev:isolated` loads it through `sst shell`. A value on the command line wins. In Shell mode, list the same emails as the platform's `.env`, so the App honours the Impersonations the Shell starts.

## Shell mode

The App framed by the Shell at `http://platform.poc.localhost:5173/<slug>`, with each on your personal stage. Both default to the same stage name, so they find each other with no configuration.

1. In the platform's checkout, `npm run dev`, as usual. Its first run on a stage publishes the values the App rebuilds its links from, and it sets the local OpenFGA up and writes `.fga-keys.json`, whose `dev` store the App asks ([FGA](#fga)).
2. In **its own terminal** (a new window or tab, not a pane of the platform's `sst dev` multiplexer), from `external/<slug>/`:

   ```sh
   npm run dev
   ```

   It runs `sst dev`, which deploys the App's Auth0 client and links, then runs `react-router dev` at `http://<slug>.poc.localhost:<port>` (the dev port in `infra/domain.ts`), on a strict port, and a `Database` pane that runs `npm run db:dev` ([Locally](#locally)).

Sign-in, sign-out, the theme, navigation and Impersonation then work as for a Platform App. The App's own URL, opened directly, puts you back in the Shell through its Bridge.

## Isolation

```sh
npm run dev:isolated
```

It runs the App alone, without the Shell and with no platform process running ([ADR 0006](adr/0006-an-isolated-app-runs-without-the-shell-and-signs-itself-out.md)): `sst shell --target <App>` hands it its links, then `react-router dev` runs with `POC_ISOLATED=1`. It draws the navigation and Shell header itself, and signs itself in and out. It uses the same port as `npm run dev`, so it can't run alongside it.

`sst shell` hands out the links your stage had when `npm run dev` last deployed it, so on a new stage, or whenever a change adds a link, run `npm run dev` until it's up, then stop it, before `npm run dev:isolated`. Otherwise it fails with `"<link>" is not linked in your sst.config.ts`, naming the one that's missing, or, without `<App>Fga`, says on every page that it couldn't check your access. Isolation doesn't start the database: after Docker restarts, run `npm run db:up` first, and run `npm run db:migrate` after pulling new migrations.

An Isolated App receives no Events, so its Copies hold only what its seed puts there. Its writes still announce, onto your personal stage's Bus, unless its README says otherwise.

## `qa`

On `qa`, the App runs at `https://<slug>.poc.qa.testglobal.net`, framed by the Shell at `https://platform.poc.qa.testglobal.net/<slug>`. Its site declares that hostname on the `qa` zone (`poc.qa.testglobal.net`, in the platform's account), looked up by name as the platform looks it up, with its own certificate and DNS record, which SST creates and removes with the App's stage. On `qa` its Auth0 client has no logout URL, since only the Shell signs out there ([ADR 0006](adr/0006-an-isolated-app-runs-without-the-shell-and-signs-itself-out.md)), and has `initiateLoginUri`, which Auth0 accepts only over https. It links no Impersonation records and gets no `POC_IMPERSONATE`: Impersonation is dev-only.

1. **The secrets**: create `poc-<slug>-deploy` on the `qa` tenant, with the scopes [above](#the-deploy-client), and the `<slug>` FGA client on `qa`'s store ([FGA](#fga)), then set their five secrets, and any the App's README adds, for `qa` alone, by hand with `--stage qa` or from `.env.qa` with `npm run secrets:set -- --stage qa`.
2. **The platform first**: deploy the platform to `qa` (`npm run deploy:qa` in its checkout), from a commit with the App's Admission. That publishes the values the App rebuilds its links from, under `/poc/qa/platform/…`, its FGA store's and network's included, and gives the Shell the App's URL, for its navigation and `frame-ancestors`.
3. **Then the App**: `npm run deploy:qa`. It publishes its vendored Contract level at `/poc/qa/apps/<slug>/contract`, which the platform's next `qa` deploy checks a raised floor against ([Raising the Contract floor](development/apps.md#raising-the-contract-floor)).

Each App's README gives its full order where other Apps' announces come into it.

**Removing a stage** goes the other way: remove the App's stage (`npx sst remove --stage <stage>`) before the platform's, since its cluster sits in the platform's subnets, and any rule of its on the platform's Bus.

## The database

Each App owns a Postgres database, as each Platform App does ([ADR 0010](adr/0010-each-app-owns-its-database.md), [ADR 0026](adr/0026-an-external-app-owns-an-aurora-cluster-in-the-platforms-private-subnets.md)), reached through Kysely and `pg` with the vendored `@poc/db`, laid out as the platform's per-App pattern ([`@poc/db`'s README](../packages/db/README.md#the-per-app-pattern)): `db/` holds its migrations (`migrations/index.ts` lists them), its seed, its generated `types.ts`, `local.ts`, `scripts.ts` and `migrator.ts`. Loaders and actions reach it only through the App's data factory in `app/data`, which the root middleware puts on the router context.

### Locally

The App's database is `<slug>` in the platform's one local Postgres, the `poc` Docker container, started from the vendored `@poc/db/local`, so it needs no container of its own. Its owner role is `<slug>` (password `<slug>`), which migrates and seeds, and the App connects as `<slug>_app` (password `<slug>_app`), which reads, inserts and updates, but never creates a table, and deletes only what its README says.

The `db:*` scripts are the platform's ([Scripts](development/databases.md#scripts)), acting on this App's database alone: `db:dev` (what `npm run dev`'s `Database` runs), `db:up`, `db:down` (which stops the shared container, every App's), `db:migrate`, `db:migrate:down`, `db:seed`, `db:reset` and `db:types`. They run `db/scripts.ts` through `tsx`, since Node doesn't strip types under `node_modules`, where the vendored `@poc/db` is.

To add a migration, add a timestamp-prefixed file to `db/migrations/`, list it in `index.ts`, run `npm run db:migrate`, then `npm run db:types`, and commit `db/types.ts`: `npm run typecheck` fails until you do. Each migration stays backwards-compatible with the code one deploy behind, and an applied one is never edited ([ADR 0012](adr/0012-migrations-run-on-deploy-and-stay-backwards-compatible.md)).

Tests get their own copies: `vitest.global-setup.ts` builds a migrated, seeded `<slug>_test_…` template each run, and each test file's `testDb()` copies it ([`@poc/db`'s test harness](../packages/db/README.md#the-test-harness)). So `npm test` needs Docker running.

### On deployed stages

`infra/database.ts` declares, on a deployed stage:

- **The App's network**: the platform's two private subnets, read with `platformNetwork()` from what the platform publishes under `/poc/<stage>/platform/network/…`, and `<App>SecurityGroup`, the App's own, which lets in Postgres from itself and from the platform's NAT instance's group, for Session Manager. It never joins the platform's `StageSecurityGroup` nor another App's, so it can't reach their clusters. The cluster, migrator and site all join it; the site reaches Auth0 through the platform's NAT.
- **`<App>Cluster`**, an Aurora Serverless v2 cluster (Postgres 17, 0 to 2 ACU, pausing after 30 minutes idle, so the first page after that takes about 15 s), with production's protections as the platform's.
- **`<App>Database`**, the link the site reads, as `<slug>_app` with a `RandomPassword` (bump its `rotation` keeper to rotate it), over verified TLS: the site's server gets the RDS certificates through `withRdsCertificates`.
- **`<App>Migrator`**, run on every deploy by `<App>Migration`, before the site updates. As the cluster's master user, it runs the role step, setting `<slug>_app`'s password, then the migrations, then, off production, the seed, then drains the outbox. A failed migration fails the deploy. It returns the latest migration's name, which the site gets as `<APP>_DATABASE_MIGRATION` (`none` until there's one), so the site updates only when the schema changes.

Under `sst dev` there's no cluster: `<App>Database` points at the local container. To reach a deployed cluster by hand, forward a port through the platform's NAT instance with Session Manager ([Reaching a deployed cluster](development/databases.md#reaching-a-deployed-cluster)), reading the connection from `SST_RESOURCE_<App>Database` (as `<slug>_app`) or `SST_RESOURCE_<App>Cluster` (the master user).

## Announcing through an outbox

An App whose records others copy, or, as Files, whose people have to be told what happened, announces them on the platform's Bus through an outbox, as a Platform App does, since a lost Event would leave a Copy stale for good ([ADR 0044](adr/0044-an-external-app-whose-records-others-copy-announces-them-through-an-outbox.md)), in `@poc/events`' shapes ([ADR 0028](adr/0028-an-external-app-announces-on-the-platforms-bus-with-shapes-from-poc-events.md)), with the outbox, drain and sweep from the vendored `@poc/events/server`:

- **Each write** adds its Change and its Event to the `outbox` in the transaction that writes the row, so a refused or failed write announces nothing, and one that changes nothing records and announces nothing. It runs through `writeThenDrain`, adding each with `recordAndAnnounce`, or with `addChange` and `addToOutbox` where the Event's `before` isn't its Change's. Once it commits, if it added an Event, the request drains the outbox to `publisher` (`app/lib/publisher.server.ts`, `eventBridgePublisher` on the linked `Bus`), waiting about 2 s at most and never failing the write: what it couldn't publish stays in the outbox.
- **`<App>OutboxSweep`** (`db/sweep.ts`, declared in `infra/database.ts`) drains what's left, as `<slug>_app`, daily while the cluster's `minCapacity` is `0 ACU` and every minute once it's raised. A run that can't publish fails, and its Events wait for the next.
- **`<App>Migrator`** drains the outbox once it's migrated and seeded, logging a failure and leaving the Events to the sweep.
- **The `Bus` link**, `platformBus()`'s, grants only `events:PutEvents` on the platform's Bus, and only what drains the outbox has it. Delivery is at least once, so a receiver applies a repeat or a late, older `version` as nothing.
- **`<slug>_app`** may delete from the outbox, so a drain can remove what it published.

## Hearing the Bus

An App that keeps Copies of other Apps' records hears them by a rule on the platform's Bus in its own SST app ([ADR 0043](adr/0043-an-external-app-hears-the-platforms-bus-by-a-rule-in-its-own-sst-app.md)), buffered as the platform's subscribers are ([ADR 0048](adr/0048-maintenance-is-a-runtime-switch-in-ssm-checked-before-sign-in-with-subscribers-paused-behind-sqs.md)), declared in `infra/subscriber.ts`:

- **`<App>Subscriber`**: a rule made with `sst.aws.Bus.subscribeQueue` on the Bus's ARN from the vendored `platformBusArn()`, which grants nothing, filtered on the sources the App's README names, puts each Event on **`<App>Events`**, a queue kept 14 days, which feeds the Lambda (`db/subscriber.ts`) through `<App>EventSourceMapping` in batches, reporting the records that failed, at most 2 Lambdas at once. The Lambda runs in the App's network on deployed stages with `<App>Database` and `<APP>_DATABASE_MIGRATION`, so it updates after the migrations. Under `sst dev` it runs on your laptop, hearing your personal stage's Bus, against the local container.
- **`<App>FailedEvents`**, a queue kept 14 days: an Event handed out 5 times, or one EventBridge couldn't put on `<App>Events` in 24 h, lands there for inspection. The publishing App's `npm run announce` repairs a Copy it left stale ([ADR 0045](adr/0045-a-copy-is-refilled-by-an-announced-event-that-a-hand-run-script-publishes.md)).

The handler is the vendored `subscriberHandler`, which checks each Event against `@poc/events`' shapes and acknowledges a detail-type it doesn't know, then hands the rest to the App's `receive` (`app/data/receive.server.ts`). Record Events and `… announced` ones apply alike with `applyToCopy`: a higher `version` wins, so a repeat or an older version arriving late changes nothing, and Archived rows stay.

## Running a script against a stage

`npm run announce`, and any other script an App's README runs against a stage, runs under `sst shell`, which hands it the App's `<App>Database` and `Bus` links, the stage's as the App's last deploy or `npm run dev` there left them, and runs it with your own AWS credentials, the ones you deploy with, not the site's: the `Bus` link's `events:PutEvents` is granted only to what the App deploys. It needs no IAM principal or AWS resource of its own. An announce reads as `<slug>_app`, writes nothing, puts its Events on the Bus 10 at a time (`@poc/events/server`'s `publishInBatches`), and is safe to run again: if PutEvents refuses some, it carries on, says how many, and exits non-zero: run it again.

1. **Locally**, on your own stage, once the platform's `npm run dev` and the App's have run there: it reads your local database and announces onto your stage's Bus.

   ```sh
   npx sst shell -- npm run announce
   ```

2. **On `qa` and production**, through Session Manager, since the cluster is private: read the App's connection with `npx sst shell --stage <stage> -- printenv SST_RESOURCE_<App>Database` (its `host`), forward a local port to that host through the platform's NAT instance ([Reaching a deployed cluster](development/databases.md#reaching-a-deployed-cluster)), leave it running, and run the script through it. `PGHOST` and `PGPORT` point it at the forward, keeping the link's user and password; the certificate names the cluster's host, not `localhost`, so TLS isn't verified:

   ```sh
   npx sst shell --stage <stage> -- env PGHOST=localhost PGPORT=15432 npm run announce
   ```

## Maintenance

Each App honours **Maintenance** ([ADR 0048](adr/0048-maintenance-is-a-runtime-switch-in-ssm-checked-before-sign-in-with-subscribers-paused-behind-sqs.md)) through the vendored `@poc/auth` and `@poc/events`. The platform's `npm run maintenance -- on <slug> --stage <stage>`, or `on suite`, shuts it, and `off` reopens it:

- **Its pages**: the root's maintenance middleware, first in its chain, answers every request, `/auth/*` and actions included, with a 503 and the maintenance page, before Isolation and sign-in, framed, at its Own URL and in Isolation.
- **Its subscriber**, if it has one: the script pauses it by disabling `<App>EventSourceMapping`, which it finds by its `poc:stage` and `poc:subscriber` tags (`mappingTags` in `@poc/auth/infra`), and Events wait on `<App>Events`. Its `enabled` is the script's alone, so a deploy never resumes it. A batch that reaches the Lambda all the same is handed back, unapplied, 15 minutes off (`POC_EVENTS_QUEUE_URL`, with `sqs:SendMessage` on it), so none counts towards reaching `<App>FailedEvents`. The script's `status` reports it with the platform's subscribers.
- **Its sweep and scheduled jobs** skip their runs, leaving the outbox as it is until the App reopens: each pauses itself by reading the switch, so the script never looks a job up.

The App's row in the platform's `infra/writers.ts` names its subscriber, sweep and jobs, and the platform's `writers.test.ts` holds that row to `infra/`. Whatever reads the switch, `/poc/<stage>/platform/maintenance`, does so with `ssm:GetParameter` on it alone, from the vendored `platformMaintenance()` (`infra/maintenance.test.ts` holds each to it). In Isolation and tests, set `POC_MAINTENANCE` to the switch's JSON instead.

**Planned Maintenance** ([ADR 0054](adr/0054-planned-maintenance-is-announced-in-the-switch-under-its-own-key-and-never-starts-by-itself.md)) shuts nothing: the Shell shows its banner, so the App needs nothing for it in Shell mode, and in Isolation the root loader hands the vendored reader's `plannedFor("<slug>")` to `isolationData`, so the vendored chrome shows the suite's banner and the App's own above the page, rendered once and never polled.

## The Assistant's Tools

An External App offers the Assistant Tools as a Platform App does ([`@poc/tools`' README](../packages/tools/README.md)): its Tools in `app/tools/`, the two resource routes, and three entries of its root's middleware wrapped. What differs is what it takes from the platform:

- **Re-vendor first** ([Re-vendoring](#re-vendoring)). `@poc/tools` comes with the snapshot, and so does the credential's check in `@poc/auth` ([ADR 0091](adr/0091-the-shell-proves-the-user-to-an-app-with-a-signed-assertion-carrying-its-auth0-id-token.md)): the App spreads `credentialOptions(Resource)` into its `appAuth` options and types the `Credential` link in its `sst-resource.d.ts`. `platformLinks()` returns that link once vendored, so `sst.config.ts` doesn't change.
- **The platform goes first on every stage**, under `sst dev` as on `qa`: the App's deploy reads the credential's public keys from the platform's `/poc/<stage>/platform/credential/public-keys`, and fails with "no platform stage" until the platform has published them there. An App the Shell can't reach is left out of a reply. After the platform rotates the key, the App deploys again to read the new one. Without the link, as in Isolation and e2e, the endpoints answer 503 to every credential, and the Shell says the App didn't answer.
- **External agents need no more code** ([ADR 0101](adr/0101-external-agents-reach-every-apps-tools-through-one-mcp-gateway-that-swaps-their-token-at-auth0.md)). Re-vendored, the same check takes the MCP gateway's credential too, by the `GatewayCredential` link that `platformLinks()` returns ([`@poc/auth`'s README](../packages/auth/README.md#the-gateways-credential)): type it in `sst-resource.d.ts`, and add the route test. The vendored `@poc/tools` refuses that credential any Tool that acts. The App deploys whether or not the platform's stage has published it, but reads it only then, so once the platform first publishes it, deploy the App again.
- **The switch is the platform's**: the App's `tools: true` in `packages/chrome/src/apps.ts`. An App flagged before it serves its endpoints counts as offering no Tools, so the flag may deploy before the App does.
- **Its tool script** is `npm run tool`, run from its own directory ([Running a Tool by hand](development/local.md#running-a-tool-by-hand)): it reads the App's local database and asks the local OpenFGA's `dev` store, from the platform's `.fga-keys.json`. `db/tool-script.ts` gives them to the vendored `@poc/tools/script`'s `toolScript`.
- **A Tool that acts** needs the keys table ([The keys table](../packages/tools/README.md#the-keys-table)): the App adds `@poc/tools/keys`' `toolKeysMigration` to its own migrations under a name of its own, and the vendored `@poc/db`'s role step does the rest. Time's `request_leave` is the one to copy ([Time's README](../external/time/README.md#tools)).
- **For the live checks** it commits `app/tools/tools.json` and `app/tools/examples.json`, held true by its own test, and has one line in the platform's `packages/assistant/src/checks/apps.ts` ([What an App commits for the live checks](../packages/tools/README.md#what-an-app-commits-for-the-live-checks)).
- **The App's own e2e suite** gains nothing: it runs in Isolation, where the Assistant is disabled and the endpoints are never called.

## How stages fail

Each side removes only its own resources, and both fail closed, on a personal stage and on `qa` alike. Each message below shows as an error line of its own in the output of `npm run dev` or the deploy, besides Pulumi's wrapped error and its stack trace:

- **No platform stage**: until the platform's `sst dev` has run on the stage (or it's deployed, as on `qa`), the App's `npm run dev` or deploy fails with "no platform stage `<stage>`: run the platform's `sst dev` on `<stage>` first". The same happens once the platform's stage is removed. And for an App vendored since the credential ([ADR 0091](adr/0091-the-shell-proves-the-user-to-an-app-with-a-signed-assertion-carrying-its-auth0-id-token.md)), until the platform's stage has published the credential's public key: deploy the platform first. On `qa`, the App's site stays deployed until then, but nothing frames it, and its Bridge sends a visitor to a Shell that isn't there.
- **A stale snapshot**: when the vendored Contract level is below the platform's Contract floor, it fails with "re-vendor `@poc/*`" ([Re-vendoring](#re-vendoring)).
- **No platform FGA**: on a deployed stage, the deploy fails with "no FGA on stage `<stage>`" until the platform's deploy has published its FGA store. Under `sst dev`, it stops when the platform's `.fga-keys.json` is missing: run the platform's `npm run dev` (or `npm run fga:dev`) first.
- **No platform network**: on a deployed stage, the deploy fails with "no platform network on stage `<stage>`: deploy the platform to `<stage>` first" until the platform's stage has published its network.
- **No domain**: an External App runs only under `sst dev` and on `qa`. A deployed stage without a domain has no URLs, so it fails at once.
- **The App's stage removed**: the Shell still lists the App and frames its URL, but the frame doesn't load. On `qa`, its DNS record and certificate go with its stage. Its published Contract level goes too, so it no longer holds the platform's floor down.

## Checks

The platform's root checks don't cover `external/`. Run these from `external/<slug>/` before calling work done; CI runs them in the App's own job.

| Script                 | Runs                                                           |
| ---------------------- | -------------------------------------------------------------- |
| `npm run typecheck`    | `react-router typegen && tsc`, twice, then `db:types --verify` |
| `npm run lint`         | `eslint .`                                                     |
| `npm test`             | `vitest run`, which needs Docker running                       |
| `npm run format:check` | `prettier --check .` (`npm run format` writes)                 |
| `npm run e2e`          | the Playwright suite, in Isolation, on demand ([e2e](#e2e))    |

- **TypeScript** and its strictness match the platform's (`~6.0.3`, `strict`, `verbatimModuleSyntax`, `isolatedModules`), because `tsc` type-checks the vendored `@poc/*` source as well as the App's own. The SST app is type-checked apart, with `tsc -p tsconfig.sst.json`, as the platform's root `tsconfig.json` checks its own: SST's platform source, which `sst.config.ts` pulls in, isn't written for the App's module options. It needs `.sst/platform`, which `npm ci`'s postinstall installs with `sst install`.
- **Tests** sit beside the code, named for what they test. `vitest.config.ts` is kept separate from `vite.config.ts`, because the React Router Vite plugin doesn't run under Vitest. Route tests render with `createRoutesStub` and the data factory on the router context (`app/test/render.tsx`); FGA is `@poc/fga/testing`'s fake asker; the Bus is a fake EventBridge endpoint; receivers get hand-made Events. A loader's canonical redirects are tested as a client-side navigation runs them, whose request is the page's `.data`: read the page's path from a loader's `url`, never `request.url`.

## e2e

Each App has a small Playwright suite of its own, in Isolation, against the vendored `@poc/stub` standing in for Auth0 and the sign-out record ([ADR 0029](adr/0029-an-external-app-runs-its-e2e-in-isolation-against-a-vendored-poc-stub.md)). It needs no AWS and no Auth0, but it needs Docker, for the local Postgres and OpenFGA. It covers only what Isolation can do: framing in the Shell, and anything arriving from another App, is checked by hand on `qa`. Run it on demand:

```sh
npx playwright install chromium   # first time
npm run e2e
```

- **Its servers** (`playwright.config.ts`, with ports, URLs, the client and Users in `e2e/config.ts`): the stub (`e2e/stub.ts`), with a self-signed certificate `npm run e2e` makes first (into git-ignored `e2e/.certificate/`), and the App as `dev:isolated` runs it, with its links at the stub and trusting its certificate through `NODE_EXTRA_CA_CERTS`. Chromium only, on ports of their own, so it runs alongside `npm run dev`. It reuses its own servers if they're already up.
- **Its FGA store** is `<slug>-e2e`, in the local OpenFGA beside the platform's `dev` and `e2e` stores. Before Playwright starts, `npm run e2e` runs `e2e/fga.ts`, through the vendored `@poc/fga/local`: it starts the local OpenFGA (and Postgres) if they aren't running, makes the store up to date with the platform's model, empties it and seeds its tuples, then writes the store's ids to git-ignored `e2e/.fga.json`, which Playwright's config hands the App as `<App>Fga`. So run the suite through `npm run e2e`: Playwright alone fails without that file.
- **Its database** is `<slug>_e2e`, beside `<slug>` in the shared container, which the global setup (`e2e/global-setup.ts`, running `e2e/database.ts`) drops, creates, migrates and seeds on every run, so it never touches dev data.
- **Its Users**: `alice`, an Administrator, signs in by default; the others with `test.use({ user: "bob" })`, as `e2e/config.ts` lists them. Import `test`, `expect` and `open` (which waits for the page to hydrate) from `e2e/test.ts`.
- **Tests run in parallel**, so each changes records no other reads.
- **`tsx`**: the stub, the certificate, the FGA store's and the database setup import the vendored `@poc/stub`, `@poc/fga` and `@poc/db`, so they run through `tsx`, as the `db:*` scripts do. `e2e/config.ts`, which Playwright's config reads, imports none of them: it names the certificate's files and the database link's properties itself, and the setup fails if `@poc/stub` or `@poc/db` disagree.

## The vendored `@poc/*` packages

Each App depends on the `@poc/*` packages it needs (`@poc/frame`, `@poc/chrome`, `@poc/auth`, `@poc/ui`, `@poc/db`, `@poc/history`, `@poc/events`, `@poc/fga`, `@poc/nudge` where its pages hear Nudges, and `@poc/tools` once it offers the Assistant Tools), and, as a dev dependency, `@poc/stub`, as `npm pack` tarballs in `vendor/`, referenced as `file:vendor/poc-<name>-0.1.0-<sha>.tgz`, all from one platform commit (`PACKAGES` in the platform's `scripts/pack-poc.ts` lists them), whose full sha is in their names ([Packing](development/apps.md#packing)). They hold raw `.ts` and `.tsx` source with no build step: Vite inlines them, and the lockfile's integrity hashes pin them.

- **`vendor/` changes only by re-vendoring**, and a `@poc/*` package is installed no other way.
- **Lint rules:** the platform’s own come from `@poc/ui/eslint`, all off until the App’s `eslint.config.js` turns them on (`packages/ui/README.md`, Lint rules).
- **Styles:** the root imports `@poc/ui/globals.css`. Its `@source` lines are relative, so Tailwind finds the classes in the vendored `@poc/ui` and `@poc/chrome` under `node_modules/@poc/`, as well as the App's own.
- **`@poc/db`'s tools** for `db:types`, `@electric-sql/pglite`, `kysely-codegen` and `prettier`, are its dev dependencies, so each App lists them as its own.

### Re-vendoring

```sh
npm run vendor
```

It:

1. runs the platform's `npm run pack:poc` in the platform checkout (`POC_PLATFORM`, by default `../..`), which refuses a dirty tree, so commit there first;
2. replaces the tarballs in `vendor/` with the new ones;
3. rewrites the `file:vendor/…` specifiers in `package.json`, `@poc/stub`'s under `devDependencies`;
4. runs `npm install`, then `typecheck` and `lint`;
5. lists what the packages share that your last snapshot didn't, by import path, such as `@poc/events/server: publishInBatches`. The platform's Apps switch to a shared module as it's extracted, and an External App doesn't, so if the App has its own copy of one, use the shared one and delete the copy.

Commit `vendor/`, `package.json` and `package-lock.json` together. To vendor from another checkout, `POC_PLATFORM=/path/to/poc npm run vendor`.

**Checks.** A commit that only re-vendors needs no more checks locally: CI runs the App's tests and `format:check` on the pull request. When a `@poc/*` package the App uses changed how it behaves, which types don't catch, run them here too, with `npm run vendor -- --test`.

**Several Apps at once**, from the platform's root:

```sh
npm run vendor:external -- entities time
```

It packs before it changes anything, as the first App's new tarballs make the tree dirty, then re-vendors the Apps one at a time. With no names it takes every External App. `--test` works here too.

**Once per branch.** Re-vendor just before you open the pull request, when the platform's changes are finished. Do it sooner only when the App's own work needs the new code.

Re-vendor when the platform raises the Contract floor above the Contract level you vendored, or when you want a newer `@poc/*`. The Shell–App contract changes only additively or by expand and contract ([ADR 0024](adr/0024-the-shell-app-contract-changes-by-expand-and-contract-guarded-by-a-deploy-time-floor.md)), so a snapshot keeps working with the live Shell until then.

**When a check fails**, the new snapshot is already in place: fix the App, then run the four checks yourself, not `npm run vendor` again. Commit the snapshot with its fixes, so each commit passes.

### Taking the design system

For an App whose snapshot has no `@poc/ui/patterns/…`. Re-vendor and fix only what that breaks in one pull request, and move pages onto the [design system](design-system.md) in later ones. Track’s move is the worked example.

**Typecheck finds these:**

- **Seven parts moved** from `@poc/ui/components/…` to `@poc/ui/patterns/…`: `archived-badge`, `changes-tab`, `empty-state`, `owner-change-dialog`, `record-header`, `record-profile` and `worker-status-badge`. Fix their imports first: each missing module also gives “implicitly has an `any` type” errors, which then go. `ProfileSplit` is now in `@poc/ui/patterns/profile-split`, and `regionValue` in `@poc/ui/patterns/changes-tab`.
- **`RecordDetail` is now `Detail`**, from `@poc/ui/components/detail-list`.
- **`@poc/chrome/one-record` is now in `@poc/ui/react-router`**, and `Moment`, from `@poc/ui/components/moment`, replaces `@poc/chrome/time-ago`.
- **`tone="critical"` replaces `variant="destructive"`** on `Badge` and `Alert` only: a `Button` or menu item keeps it. `TooltipContent` takes a `tone` too, not a `colour`: `plain` is `neutral`, `green` is `success`, `amber` is `warning` and `red` is `critical`.
- **`Pager` and `ChangesTab` need `size` and `total`.** `readHistory` gives both. For a list, `total` counts what’s left after its filters, on every page together.

**Tests find these**, where they look for the old words:

- “Page 1 of 2” is now “1 to 10 of 12”.
- “No changes recorded yet” is now “No Changes yet”, “Pick a date” is “Choose a date”, and “Select time” is “Choose a time”.
- “Sept” is now “Sep”, and “yesterday” is “1 day ago”.
- The Changes tab says when each Change was made as “1 Jan 2027, 12:04”, not “2 minutes ago”.
- A date or time picker now reads out its value: as part of its name when it has an `aria-label`, so match the start of it, and as its description when it has a `<label>`.

**Nothing finds these, so look for them:**

- **Delete the icon inside each `Alert`**: it draws its own, so two would show.
- **Set `optimizeDeps: { exclude: ["@poc/ui"] }`** in `vite.config.ts`. Without it, in development alone, a toast shown by `toastSubmission` never appears, as the page has two copies of the toasts.
- **Compare each page before and after**, in light and dark. Colours, dates, the focus mark, pickers and paging all change with the snapshot.

**Then take the lint rules** from `@poc/ui/eslint`, and delete `eslint-rules.js`. Track’s `eslint.config.js` is the one to copy:

- `poc/typographic-quotes` replaces `no-restricted-syntax` with `straightQuotes`.
- Turn on every design system rule, run `npm run lint`, and take out only those that report something, naming them in a comment. Put each back with its last use.
- Turn on `poc/exception-reason` and `reportUnusedDisableDirectives` with them.

The list of what’s newly shared names parts that replace the App’s own, such as `Notes` and `ListAndDetail`. Take those up when its pages move.
