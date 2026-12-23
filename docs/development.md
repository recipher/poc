# Running locally, and setting up a stage

## Hostnames

Each package is served at the root of its own origin, and the Shell frames each App's origin at `/<slug>/*`.

- **`qa`**: `<name>.poc.qa.testglobal.net` (the Shell is `platform`), in the zone `infra/domain.ts` looks up.
- **The MCP gateway** has a hostname there too, `mcp`, and only there ([A stage's External agents](#a-stages-external-agents)).
- **Other deployed stages**: their CloudFront URLs. They have no Shell URL, so they set no `frame-ancestors` and get no Auth0: the Shell can't show the Apps there ([ADR 0003](adr/0003-framing-is-allow-listed-and-fails-closed.md)), and their packages refuse every page.
- **Dev**: a hostname per package under `poc.localhost`, on a fixed port (`devUrl` in `infra/domain.ts`).
- **External Apps** follow the same convention (Holidays is `holidays`, on port 5180), computed on both sides: by the platform, for the Shell, and by the External App's own SST app, for itself ([External Apps](#external-apps)).

Each package gets its own hostname so each keeps its cookies to itself. On one shared `localhost`, every request carried every package's Auth0 Session and went over the dev servers' 16 KB header limit (a 431).

Chrome and Firefox resolve `*.localhost` themselves. Safari needs `npm run dev:hosts` (`-- remove` takes the entries out again). Node doesn't resolve them, so server-side code and Playwright's request API can't reach these hostnames.

## Isolation

`npm run dev:isolated -w @poc/<app>` runs one App without the Shell ([ADR 0006](adr/0006-an-isolated-app-runs-without-the-shell-and-signs-itself-out.md)). It takes its links from your personal stage through `sst shell`, so `sst dev` must have deployed that stage once. It uses the App's usual port, so it can't run alongside `sst dev`'s copy of the App. `POC_ISOLATED` is honoured only on a dev server: a production build ignores it.

An App with a database reads the local one through those links, so the container must be up ([Databases](#databases)). Isolation doesn't start it: run `npm run db:up` if `sst dev` hasn't since Docker last restarted.

An Isolated App's writes still publish their Events, to your personal stage's Bus, but it receives none: its subscriber runs only under `sst dev`, so its Copies don't move ([Events](#events)). Its pages still hear Nudges for its own records, but not for its Copies ([Nudges](#nudges)).

## Impersonation

An Administrator can act as another User, from "Sign in as…" in the Shell's user menu, or an Isolated App's ([ADR 0015](adr/0015-impersonation-is-a-dev-only-record-keyed-by-sid.md)). List who can be impersonated, by email, comma-separated, in `POC_IMPERSONATE` in a `.env` at the repo root (gitignored; copy `.env.example`):

```sh
cp .env.example .env
# then in .env:
POC_IMPERSONATE=bob@example.com,carol@example.com
```

`npm run dev` reads `.env` in its infra (`sst dev` doesn't load it into the config itself), and each App's `npm run dev:isolated` loads it through `sst shell`. A value set on the command line wins over it: `POC_IMPERSONATE=bob@example.com npm run dev`.

- **Dev only.** It's honoured only on a dev server, so a production build ignores it. Its `ImpersonationTable` table (linked as `ImpersonationRecord`) and `ImpersonationLookup` Auth0 client (read-only, `read:users` on the Management API) are created on every stage but `qa`, and linked to the Shell and every App, which may only read the record; without them the Shell offers nothing.
- **Only an Administrator, as FGA says**, can start one: `administrator` on `platform:poc` in your local `dev` store, which `POC_ADMINISTRATORS` grants (see [FGA](#fga)), asked of you, never the User you're Impersonating. If FGA can't answer, "Sign in as…" isn't offered, and starting one fails with an error.
- **Only Users in the dev tenant** can be impersonated, and not a blocked User: the dialog shows those listed emails disabled, saying why ("not in the dev tenant", "blocked"). It leaves out your own email, if it's listed. Another Administrator can be. The Impersonation ends when you switch back, sign out, or the Session expires.
- **Every App treats you as the Impersonated User**: its loaders read their data, FGA is asked as them, so the Shell's navigation and every App's gate show what they see (ADR 0036), and what you write records them as its Author. `sst dev` hands each App `POC_IMPERSONATE` too. An App under the Shell only honours an Impersonation: you start and end it from the Shell header.
- **In Isolation**, an App offers it as the Shell does: "Sign in as…" lands on the App's own `/`, and "Switch back" stays on the page. It reads `POC_IMPERSONATE` from the same `.env`, which `sst shell` passes on. It needs the links, so `sst dev` must have deployed the stage since Impersonation arrived. The record is keyed by the Session's `sid`, so any other package on the same Session follows it too.

## Maintenance locally

Set `POC_MAINTENANCE` to the switch's JSON to see an App, or the whole suite, under Maintenance without AWS ([ADR 0048](adr/0048-maintenance-is-a-runtime-switch-in-ssm-checked-before-sign-in-with-subscribers-paused-behind-sqs.md)): `{"apps":{"worker":{"since":"2026-12-10T09:00:00Z","until":"2026-12-10T11:00:00Z","message":"…"}}}`, or `{"suite":{"since":"…"}}`. Each server reads it as it starts, so set it on the command line of `npm run dev` or `npm run dev:isolated`. The Shell marks a shut App in its navigation and frames its maintenance page; under the suite's entry the Shell shows the page itself. To see Planned Maintenance announced ([ADR 0054](adr/0054-planned-maintenance-is-announced-in-the-switch-under-its-own-key-and-never-starts-by-itself.md)), put it under `planned`, in the same shape with `at` for `since`: `{"planned":{"suite":{"at":"2026-12-15T18:00:00Z","until":"2026-12-15T20:00:00Z","message":"…"}}}`, and the Shell shows its banner above the frame, shutting nothing. An App in Isolation shows the suite's and its own (under `planned.apps.<slug>`) above its page.

`POC_MAINTENANCE` and `npm run maintenance` don't mix: use one or the other. A server started with `POC_MAINTENANCE` never reads the switch's parameter, so `on` and `off` change nothing it serves, and `status`, which reports the parameter, can't show it. To reopen an App you shut this way, stop `npm run dev` (or `dev:isolated`) and start it again without `POC_MAINTENANCE`. The maintenance page says when `POC_MAINTENANCE` shut it.

## Maintenance on a stage

On a deployed stage, or one under `sst dev`, the switch is the SSM parameter `/poc/<stage>/platform/maintenance`, which every package's server reads, named by its `POC_MAINTENANCE_PARAMETER`, and caches for 30 s; `POC_MAINTENANCE`, when set, wins. The deploy creates it empty and never changes its value, so only `npm run maintenance` turns Maintenance on or off, with your own AWS credentials:

- `npm run maintenance -- announce <app>|suite --stage <stage> --at <time> [--until <time>] [--message <text>]` announces Planned Maintenance ([ADR 0054](adr/0054-planned-maintenance-is-announced-in-the-switch-under-its-own-key-and-never-starts-by-itself.md)): within 5 minutes the Shell shows a banner saying when it starts, when it's expected to end and why. It shuts nothing and touches no subscriber: Maintenance starts only when you run `on`. `--at` must be ahead and `--until` after it, in the same format as `on`'s `--until`. Run again, it replaces the whole announcement, `--until` and `--message` included. You may announce an App's next Planned Maintenance while it's under Maintenance: it says so, and the banner shows once the App comes out.
- `npm run maintenance -- unannounce <app>|suite --stage <stage>` withdraws the announcement.
- `npm run maintenance -- on <app>|suite --stage <stage> [--until <time>] [--message <text>]` puts an App, by slug, or the whole suite under Maintenance. `--until` and `--message` show on the page. Starting, it clears the target's announcement in the same write (only the suite's, for `suite`) and takes its `--until` and `--message` unless you give them anew, so the page says what the banner said. `--until` must be ahead, an ISO 8601 date and time with its offset, `Z` or `±HH:MM` (`2026-12-10T12:00Z`, `2026-12-10T12:00+01:00`; seconds optional): a date alone, a time with no offset, or a looser format is refused. It's stored in UTC, and the page shows it in the reader's time zone. Run again, it keeps when Maintenance started, and the `--until` and `--message` already set unless you give them anew, an `--until` since past included, so repeating an interrupted run with the bare command changes nothing. To clear them, run `off`, then `on`. It writes the switch first, so Users stop writing, then pauses the App's buffered subscribers (every App's, for `suite`) by disabling their event source mappings; batches already running finish. A batch that reaches a subscriber all the same goes back on its queue as a fresh copy, 15 minutes off, so it never counts towards the 5 receives that send an Event to `<App>FailedEvents`.
- `npm run maintenance -- off <app>|suite --stage <stage>` resumes the subscribers first, so the App's Copies catch up on the Events that waited, then clears the switch to let Users back in. It leaves paused any App still under Maintenance by another entry: an App's own while the suite comes out, or the suite's while an App does.
- `npm run maintenance -- status --stage <stage>` prints the switch, warning of any entry over 7 days old, then each announcement, warning of one whose `at` has passed without `on`, and noting one whose target is under Maintenance now, and every buffered subscriber's mapping, flagging any that disagrees with the switch and saying which command to run again.

Each keeps the other entries, writes nothing to the switch or a mapping already as it would leave it, and prints the switch and mappings it leaves (`announce` and `unannounce` only the switch), so a run that stopped halfway is fixed by repeating it. The script finds each mapping on the stage by its `poc:stage` and `poc:subscriber` tags (`mappingTags` in `@poc/auth/infra`), and the subscribers by the map from each App to its writers in `infra/writers.ts`. That map has the External Apps' rows too, marked `external`: Entities' `EntitiesSubscriber`, a mapping in Entities' own SST app tagged the same way, and `EntitiesOutboxSweep`; Time's `TimeSubscriber` and Track's `TrackSubscriber`, likewise; Holidays has none. A mapping the script can't find is deployed with the platform, or, for an External App's subscriber, by re-vendoring that App and deploying it. An External App honours Maintenance once it re-vendors `@poc/auth` and gives what it runs the read grant from `platformMaintenance()` (its README's "Maintenance"). Your credentials need `ssm:GetParameter` and `ssm:PutParameter` on the switch, and `lambda:ListEventSourceMappings`, `lambda:ListTags` and `lambda:UpdateEventSourceMapping`. Unbuffered writers (Service's subscriber, the NudgeForwarder) and the scheduled jobs have no mapping: they read the switch themselves and drop or skip.

Events wait in each subscriber's `<Name>Events` queue while it's paused, for 14 days at most, so take an App out within 14 days: `status` warns after 7.

### Runbook: work that isn't backwards-compatible

For a migration that can't expand and contract (ADR 0012), an Aurora upgrade, or an Auth0 or FGA cutover:

1. **Announce.** Ahead of the work, `npm run maintenance -- announce <app>|suite --stage <stage> --at <time> --until <time> --message "<what's happening>"`, so Users can finish and save. `status` lists it. To move it, announce again; to cancel it, `unannounce`.
2. **Switch on, at the time.** `npm run maintenance -- on <app>|suite --stage <stage>`, which takes the announcement's `--until` and `--message` and clears its banner. Nothing starts by itself: once `at` has passed, the banner says Maintenance is due now and `status` warns until you run `on`. Wait 30 s for every server's cache to pick it up.
3. **Check.** `npm run maintenance -- status --stage <stage>` shows the entry, and every subscriber it should pause as `disabled` (or `disabling`) with nothing flagged. Open the App: it shows the maintenance page with a 503.
4. **Deploy.** `npm run deploy -- --stage <stage>`, or do the work. A deploy leaves the switch and the mappings as they are.
5. **Check again.** `status` still shows the entry and the subscribers paused, with nothing flagged.
6. **Switch off.** `npm run maintenance -- off <app>|suite --stage <stage>`, then `status` to see the subscribers `enabled` and nothing flagged. The App opens within 30 s.

If any run stops halfway, or `status` flags a mapping, run the same command again.

## Databases

Worker, Account, Home, Settings and Service each have their own Postgres database ([ADR 0010](adr/0010-each-app-owns-its-database.md)). On deployed stages, each is its own Aurora cluster ([below](#deployed-stages)). Locally every App's database lives in one Docker container, `postgres:17` on port 5433, defined by `@poc/db` ([README](../packages/db/README.md)).

- **Docker is a prerequisite** for `npm run dev`, `npm test` and `npm run e2e` (and, for `npm run dev` and e2e, runs the local Novu and the local OpenFGA too: [Notifications](#notifications), [FGA](#fga)). Packages without data (the Shell, UI, chrome, frame, Access) test without it.
- **`npm run dev` brings it up**: a `Databases` pane in `sst dev` runs `db:dev`, which runs `db:up`, `db:migrate` and `db:seed`. If it fails, its pane says why; `npm run db:dev` runs the same steps by hand. The container keeps running after `sst dev` exits, for tests, Isolation and e2e, until `npm run db:down`. `npm run db:down -- -v` deletes its data too.
- **When the container is down**, an App's page says to run `npm run db:up`. That's the fix.
- **DynamoDB Local runs beside it**, from the same Compose file, on port 8100: the Shell keeps the Assistant's Conversations there in e2e, with the fake model ([ADR 0040](adr/0040-the-shell-keeps-conversations-in-dynamodb-keyed-by-the-auth0-user-id.md), [`@poc/assistant`'s README](../packages/assistant/README.md)). `db:up` starts both, and `@poc/assistant`'s tests need it, as `npm test` does Postgres. Under `sst dev` the Assistant is real: your personal stage's own table, and Claude Haiku on Bedrock through `poc-assistant-haiku`, with your credentials. The stage's deploy fails until that profile exists in the account ([the checklist](../packages/assistant/README.md#made-by-hand)).

### Scripts

Each runs against the local container with the committed credentials, not `sst shell`, so it needs no personal stage and no AWS credentials.

| Script            | Does                                                                    |
| ----------------- | ----------------------------------------------------------------------- |
| `db:dev`          | `db:up`, `db:migrate`, then `db:seed`: what `sst dev` runs (root only)  |
| `db:up`           | starts the container and provisions each App's roles and database       |
| `db:down`         | stops the container and OpenFGA (`-- -v` deletes their data)            |
| `db:migrate`      | runs the role step, then every pending migration                        |
| `db:seed`         | reseeds: puts back the seed's rows, changing only those that differ     |
| `db:reset`        | drops the database, then creates, migrates and seeds it again           |
| `db:types`        | regenerates the App's `db/types.ts` from its migrations, without Docker |
| `db:migrate:down` | reverts the latest migration (per App only)                             |

At the root, each fans out to every App with a database. In an App, `npm run db:<script> -w @poc/worker` acts on that App alone.

### Roles

- **The owner**, named after the App (`worker`, password `worker`), owns the database, migrates and seeds it.
- **`<app>_app`** (`worker_app`, password `worker_app`) is what the App connects as, in `sst dev`, Isolation, tests and e2e, and on deployed stages. It can read, insert and update, but never create tables or delete, except the published rows of its own `outbox` ([Events](#events)), so a missing grant shows up locally.
- **A delete role**, such as Service's `service_retention` (password `service_retention`), may only delete from one table: Service's retention job and erasure script use it ([Service's README](../packages/service/README.md#retention-and-erasure)).

The passwords are committed: they're local only, never SST secrets.

### Test and e2e databases

- **`npm test`** gives each test file its own copy of a migrated, seeded template, `<app>_test_…`, dropped when the run ends. Copies left by a crashed run are dropped by a later run after an hour.
- **`npm test` is one Vitest run** (the root `vitest.config.ts`): every package's `vitest.config.ts` is a project in it, sharing one pool of workers, and each App's global setup builds its own template. Two things run before it: `@poc/fga`'s model tests, in Docker, and `@poc/db`'s own tests, on their own, since they drop databases and each `drop database` waits on a checkpoint that, beside the Apps' copies, takes longer than a test's timeout. `npm test -w @poc/<name>` runs one package's, as does `npx vitest run --project @poc/<name>` at the root for any but `@poc/db`.
- **`npm run e2e`** drops and recreates `<app>_e2e`, migrated and seeded, on every run, so it never touches your dev data.

### Writing a migration

1. Add `packages/<app>/db/migrations/<timestamp>_<what>.ts` (such as `2026120500_create_workers.ts`), exporting `up` and `down` on `Kysely<any>`, and list it in `migrations/index.ts` (a test fails if you don't).
2. Run `npm run db:migrate -w @poc/<app>`, and `db:migrate:down` to step back while you work on it.
3. Run `npm run db:types` and commit `db/types.ts`. `npm run typecheck` fails until you do.
4. Update `db/seed.ts` if the seeded rows change.

Never edit a migration once it's merged: add another. Migrations run on every deploy, before the App's new server, so each must work with the code one deploy behind: expand now, and drop or rename only in a later deploy ([ADR 0012](adr/0012-migrations-run-on-deploy-and-stay-backwards-compatible.md)).

### Deployed stages

Each App with a database gets its own Aurora Serverless v2 cluster, `<App>Cluster`, in the stage's private subnets ([ADR 0011](adr/0011-aurora-serverless-over-pg-in-a-vpc-with-docker-locally.md)). On every deploy `<App>Migrator` migrates it, and seeds it everywhere but production. A failed migration or seed fails the deploy and leaves the old server running. Off production a cluster pauses after 30 minutes idle, so the first page after that takes about 15 s.

To rotate an App's `<app>_app` password, bump `rotation` in its `<App>DatabasePassword` keepers in the App's infra module (such as `infra/worker.ts`) and deploy.

### Reaching a deployed cluster

The clusters are private to the stage's subnets, in the account's default VPC. A stage builds that network itself, since the account can't create VPCs ([ADR 0011](adr/0011-aurora-serverless-over-pg-in-a-vpc-with-docker-locally.md)): `infra/vpc.ts` lists each deployed stage's two subnet ranges, so add a new stage there before its first deploy. The stage's NAT instance runs the SSM agent, so Session Manager forwards a local port through it to a cluster:

1. Once per machine: install the AWS CLI's [Session Manager plugin](https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager-working-with-install-plugin.html).
2. Find the stage's NAT instance, tagged `poc-<stage>-nat`: `aws ec2 describe-instances --region eu-west-2 --filters Name=tag:Name,Values=poc-<stage>-nat Name=instance-state-name,Values=running --query "Reservations[].Instances[].InstanceId" --output text`.
3. Read the connection from the stage's links: `npx sst shell --stage <stage> -- printenv SST_RESOURCE_WorkerDatabase` (as `worker_app`), or `SST_RESOURCE_WorkerCluster` for the master user, `postgres`.
4. Forward a port to the cluster's host, and leave it running: `aws ssm start-session --region eu-west-2 --target <instance id> --document-name AWS-StartPortForwardingSessionToRemoteHost --parameters host=<host>,portNumber=5432,localPortNumber=15432`.
5. Connect through it with TLS, for example `psql "host=localhost port=15432 dbname=worker user=worker_app sslmode=require"`. The certificate names the cluster's host, not `localhost`, so use `sslmode=require` rather than `verify-full`.

Treat production's data with care: connect as `<app>_app` (from `<App>Database`) to look, not as the master user.

## Secrets

`npm run secrets:set` sets the platform's SST secrets from `.env` (`scripts/set-secrets.sh`), each from its upper-case variable: `AUTH0_DOMAIN` becomes `Auth0Domain`. It sets only the secrets the stage needs, and fails, setting none, if any is missing or empty. Its arguments go on to `sst secret set`:

```sh
npm run secrets:set -- --fallback      # every personal stage
npm run secrets:set                    # your personal stage only
npm run secrets:set -- --stage qa      # qa, from .env.qa
```

| Variable                      | Secret                      | Stages                       |
| ----------------------------- | --------------------------- | ---------------------------- |
| `AUTH0_DOMAIN`                | `Auth0Domain`               | all                          |
| `AUTH0_CLIENT_ID`             | `Auth0ClientId`             | all                          |
| `AUTH0_CLIENT_SECRET`         | `Auth0ClientSecret`         | all                          |
| `OWNER_DEFAULT_PASSWORD`      | `OwnerDefaultPassword`      | all but `qa` (dev tenant)    |
| `NOVU_SECRET_KEY`             | `NovuSecretKey`             | `qa`, `production`           |
| `NOVU_APPLICATION_IDENTIFIER` | `NovuApplicationIdentifier` | `qa`, `production`           |
| `FGA_STORE_ID`                | `FgaStoreId`                | `qa`, `production`           |
| `FGA_DEPLOY_CLIENT_ID`        | `FgaDeployClientId`         | `qa`, `production`           |
| `FGA_DEPLOY_CLIENT_SECRET`    | `FgaDeployClientSecret`     | `qa`, `production`           |
| `FGA_WRITER_CLIENT_ID`        | `FgaWriterClientId`         | `qa`, `production`           |
| `FGA_WRITER_CLIENT_SECRET`    | `FgaWriterClientSecret`     | `qa`, `production`           |
| `FGA_READER_CLIENT_ID`        | `FgaReaderClientId`         | `qa`, `production`           |
| `FGA_READER_CLIENT_SECRET`    | `FgaReaderClientSecret`     | `qa`, `production`           |
| `FGA_INBOX_CLIENT_ID`         | `FgaInboxClientId`          | `qa`, `production`           |
| `FGA_INBOX_CLIENT_SECRET`     | `FgaInboxClientSecret`      | `qa`, `production`           |
| `NOVU_SES_ACCESS_KEY_ID`      | `NovuSesAccessKeyId`        | `qa`, `production`, optional |
| `NOVU_SES_SECRET_ACCESS_KEY`  | `NovuSesSecretAccessKey`    | `qa`, `production`, optional |
| `NOVU_SES_FROM`               | `NovuSesFrom`               | `qa`, `production`, optional |

The `NOVU_SES_*` three are for a stage that sends email by an existing SES identity ([A stage's Novu](#a-stages-novu)). They're set together, when any of them is in the file, and then it fails if one is missing.

With `--stage <stage>`, it reads `.env.<stage>` instead of `.env` if that exists, so a deployed stage's values never mix with the dev tenant's. Without `.env.<stage>`, it reads `.env`. Values go to `sst` on stdin, so they don't show in the process list.

## Link types

`Resource`'s links are typed by a hand-kept `sst-resource.d.ts`: the root's, which each package that reads `Resource` includes in its `tsconfig.json`, and each External App's own. It types every stage's links, including those only some stages have (`Novu`, FGA `credentials`).

SST's own `sst-env.d.ts` files are gitignored and left out of every typecheck. `sst dev` and `sst deploy` rewrite them each time they run, from the links of that one stage, in every directory with a `package.json` under the SST app (`sst install`, and so `npm ci`, leaves them alone). The root app skips `external/` (`types.ignore` in `sst.config.ts`), so an External App's comes from its own app.

When `infra/` adds a link, add its block to the `sst-resource.d.ts` the code reading it type-checks against: copy it from the `sst-env.d.ts` your next `sst dev` writes, or write it from the link's properties.

## Events

Worker and Account announce each change to their records as an Event, Worker, Account and Home keep Copies from them, and Access makes Worker and Account Owners' Users from them ([ADR 0014](adr/0014-apps-share-data-by-events-into-copies.md), [`@poc/events`](../packages/events/README.md)).

- **Under `npm run dev`** Events go through your personal stage's real Bus. Account's and Worker's local servers publish to it, and its rules forward each Event back to `sst dev`, where Worker's, Account's and Home's subscribers run on your laptop against Docker Postgres, and Access's against the dev tenant. A Copy follows its owning App within a second or two.
- **With `sst dev` off**, the Bus still takes Events (a reseed's, or an Isolated App's) but drops them as delivered, so local Copies drift from their owning Apps. Reseeding brings the seeded rows back: `db:seed`, which `npm run dev` runs on start, puts each owning App's changed rows back to the seed and announces them, and those Events go out with the next write's drain, or the sweep, while `sst dev` runs. A record added while `sst dev` was off stays missing from the Copies until it changes again.
- **An Isolated App** publishes but receives nothing ([Isolation](#isolation)).
- **Holidays in Entities' Copy are the seed's** (real ones for the seeded Countries, 2026 to 2028, at version 0, PT for next year left out) until Entities' `sst dev` runs while Holidays announces, as its writes or its `npm run announce` do ([ADR 0055](adr/0055-holidays-announces-each-country-year-as-a-snapshot-that-replaces-entities-copy-of-it.md)). The first snapshot of a Country-year replaces the seed's.
- **Account's Copy of Holidays is empty** until the platform's `sst dev` runs while Holidays announces: run Holidays' `npx sst shell -- npm run announce` (from `external/holidays/`) to fill it ([ADR 0063](adr/0063-a-legal-entity-account-or-payroll-provider-has-closures-and-worked-holidays-of-its-own.md), `packages/account/README.md`'s "Holidays"). The seed writes none.
- **`npm test`** needs no AWS: the factories publish to an in-memory fake.
- **`npm run e2e`** needs no AWS either: its stub fakes EventBridge and calls the receiving Apps' real subscriber handlers ([e2e README](../packages/e2e/README.md#events)).

## Nudges

When a Worker or Account changes, each App sends its open pages a Nudge, and a page showing that kind of record fetches its data again, with no reload ([ADR 0016](adr/0016-pages-hear-nudges-over-realtime-each-app-nudging-its-own.md), [`@poc/nudge`](../packages/nudge/README.md)). Pages hear them over your stage's `Realtime` (AWS IoT Core), each on its App's topic, `poc/<stage>/<app>`.

- **Under `npm run dev`** every App's page connects to your personal stage's real `Realtime`, through the authoriser deployed there. `NudgeForwarder`, also in AWS, nudges the owning Apps' pages (Worker's Workers, Account's Accounts) off the Bus. Worker's, Account's and Home's subscribers, which run on your laptop, nudge the pages that show their Copies once a Copy changes, publishing with your AWS credentials.
- **The authoriser and the forwarder are `dev: false`**: they run as deployed Lambdas even under `sst dev`, so a change to either (`packages/nudge/src/server/authorizer.ts` or `forwarder.ts`, their `handlers/`, or `infra/realtime.ts`) reaches your stage only when `sst dev` next deploys it: restart `npm run dev`. A running `sst dev` doesn't reload them as it does the rest. Don't use `npm run deploy` on a personal stage: it has no private subnets, which only deployed stages get (`infra/vpc.ts`).
- **The links**: each App's server links `Realtime` (the endpoint and authoriser name it hands the browser), `Nudges` (the stage's topic prefix) and `NudgesSecret` (the generated per-stage secret its tokens are signed with). The authoriser links `Nudges` and `NudgesSecret`. Publishers, the forwarder and Worker's, Account's and Home's subscribers, link only `Realtime` and `Nudges`: they never see the secret. `infra/realtime.ts` exports them as `nudgeLinks.server` and `nudgeLinks.publisher`.
- **An Isolated App** ([Isolation](#isolation)) connects through the links `sst shell` gives it, and hears Nudges for its own records: its writes publish their Events to the Bus, and the deployed forwarder nudges its topic, with or without `sst dev`. It hears none about its Copies, since it receives no Events. In the Isolated Worker, a Worker's Account name stays as it was until its Copy moves under `sst dev`, and a reload doesn't change that.
- **An App without the `Realtime`, `Nudges` and `NudgesSecret` links** renders normally and doesn't connect: its token route answers 404, and the page stops there.
- **`npm test`** needs no AWS: receivers are tested with an in-memory Nudger, and the browser core with a fake connection.
- **`npm run e2e`** needs no AWS either: its stub runs a local MQTT broker standing in for IoT, and a forwarder step that nudges each Event's owning App after delivering it ([e2e README](../packages/e2e/README.md#nudges)). The Isolated Worker gets the same faked links as the framed Apps, so `nudges.spec.ts` checks it hears its own writes too.

## Notifications

Novu makes, stores and delivers Notifications ([ADR 0020](adr/0020-notifications-go-through-novu-cloud-in-the-eu.md)). Deployed stages with Novu use Novu Cloud in the EU; `npm run dev` and e2e use a Novu running in Docker on your machine ([ADR 0022](adr/0022-local-dev-and-e2e-run-novu-in-docker.md)). The Shell's server, the Inbox's, Settings' and `InboxSubscriber` reach it through the `Novu` link: an environment's secret key, its application identifier, its API and socket URLs, and `email`, whether it sends email (`infra/novu.ts`).

Notifications reach a User in the app and, where their Notification preferences turn Email on, by email ([ADR 0032](adr/0032-notification-preferences-live-in-novu-one-workflow-per-app.md)). Novu sends the email too: to Mailpit, on your machine, locally and in e2e, and, on a stage that has [turned email on](#a-stages-novu), through Novu Cloud's demo email integration (`qa`, [ADR 0046](adr/0046-qa-sends-email-by-novu-clouds-demo-email-integration.md)) or Amazon SES in `eu-west-2`. Email is opt-in per stage. Stages without Novu send no email.

### The local Novu

Novu's community Docker Compose, without its dashboard, in `packages/inbox/compose.yaml`: its api on port 3000, ws on 3002, and a worker, MongoDB and Redis inside Docker; and Mailpit, which catches the email it sends, with its web UI on port 8025. The images are about 1.2 GB. One instance per machine holds two organisations: `dev`, for `npm run dev`, and `e2e`, for the e2e suite.

- **`npm run dev` sets it up first**: its `predev` runs `novu:dev`, which starts the containers (about 40 s from cold), registers the `dev` and `e2e` organisations on a fresh Novu (or signs in to them), sets each one's Development environment up (HMAC on, email by SMTP to Mailpit, and every workflow created or updated), and writes their keys and URLs to `.novu-keys.json` at the repo root (gitignored). Running it again changes nothing. The containers keep running after `sst dev` exits, as Postgres does, until `npm run novu:down`.
- **`sst dev` builds the `Novu` link from that file**: the `dev` organisation, at `http://localhost:3000` and `http://localhost:3002`. Without the file it stops, saying to run `npm run novu:dev`, which is the fix. So does a plain `npx sst dev` on a fresh machine, which skips `predev`.
- **A fresh volume has new keys.** After `npm run novu:down -- -v` (which deletes Novu's data), `novu:dev` registers the organisations again and rewrites the file; restart `sst dev` to pick the new keys up.
- **`npm test` needs no Novu**: tests fake Novu's API in-process (`packages/inbox/testing/novu.ts`). `npm run e2e` uses the `e2e` organisation of the real local Novu, which `npm run e2e` sets up as `novu:dev` does (see `packages/e2e/README.md`).
- **`InboxSubscriber` runs under `sst dev`** as any subscriber does: the personal stage's rule forwards each Event to the laptop, where it triggers the local Novu's `dev` organisation.
- **Email goes to Mailpit.** Turn Email on for an App in Settings' Notifications tab, make a Change that tells you, and read the email at `http://localhost:8025`. Nothing leaves your machine: Mailpit accepts mail for any address and sends none on. It holds the `dev` and `e2e` organisations' email alike, the latest 5000, until `npm run novu:down` removes its container. e2e reads it through Mailpit's API (`packages/e2e/tests/mailpit.ts`).

| Script      | Does                                                                    |
| ----------- | ----------------------------------------------------------------------- |
| `novu:dev`  | `novu:up`, sets both organisations up, and writes `.novu-keys.json`     |
| `novu:up`   | starts the containers and waits until they're healthy                   |
| `novu:down` | stops the containers (`-- -v` deletes their data, and with it the keys) |

### A stage's Novu

`qa` uses Novu Cloud's Dev environment (EU), and production its Prod environment once production has a Shell. Each gets the `Novu` link from two SST secrets, set by whoever sets the stage up, from the environment's API Keys page in Novu's dashboard (`https://eu.dashboard.novu.co`):

```sh
npx sst secret set NovuSecretKey '<secret key>' --stage qa
npx sst secret set NovuApplicationIdentifier '<application identifier>' --stage qa
```

Every other deployed stage gets no `Novu` link, and so no Notifications. `sst dev` never reads these secrets: it uses the local Novu.

**Email is opt-in per stage**: on `qa`, by Novu's demo integration, and off on production for now. A stage with Novu sends email only once `infra/novu.ts`' `emailStages` lists it, as `"novu-demo"`, `"ses-existing"` or `"ses"`. Until then it has no SES resources, the deploy leaves its Novu environment's email integrations alone, and its `Novu` link's `email` is `false`, so:

- Settings' Notifications tab shows the Email column off and disabled, saying email isn't set up here;
- Settings' Email change is disabled, saying why, since its confirmation email can't be sent;
- `InboxSubscriber` still moves a User's subscriber on `Email changed`, but doesn't email the old address.

To turn email on for a stage, add it to `emailStages` (`{ qa: "novu-demo" }`, `"ses-existing"` or `"ses"`) and deploy.

**Email by Novu's demo integration** (`"novu-demo"`, [ADR 0046](adr/0046-qa-sends-email-by-novu-clouds-demo-email-integration.md)). Every Novu Cloud environment starts with a demo email integration (`novu-email`). The deploy makes it active and the email Channel's primary one, and fails if the environment has none. It creates no AWS resources and needs no domain. It has two limits, so treat it as a smoke test of email, not email testers can read:

- **It emails only the Novu account's own address**, the one that owns the environment in Novu's dashboard. Novu logs email to anyone else as failed. To see an email on `qa`, sign in as a User with that email, turn Email on for an App in Settings, and make a Change that tells you. An Email change's confirmation arrives only if the new address is that one.
- **At most 300 emails a month.** Past that, Novu fails the email steps. In-app Notifications carry on.

Email comes from Novu's demo sender. Switching the stage to `"ses-existing"` or `"ses"` later makes our SES integration primary on its next deploy, and the demo one is left, unused.

**Email by an existing SES identity** (`"ses-existing"`, [ADR 0047](adr/0047-qa-never-makes-ses-resources-and-can-send-by-an-existing-ses-identity.md)). How `qa` sends real email, since it never makes SES resources of its own. Nothing is made in AWS: Novu's SES integration gets the access key of an IAM user that already exists, and an address on an SES identity that already exists, both made outside this repo. To switch a stage to it:

1. Find an SES identity in `eu-west-2`, in an account whose SES is out of the sandbox, and an IAM user allowed only `ses:SendEmail` and `ses:SendRawEmail` on it, never a person's or an administrator's key. Pick a sending address on its domain that says it's the stage's, e.g. `qa-notifications@<domain>`.
2. Put them in `.env.<stage>` as `NOVU_SES_ACCESS_KEY_ID`, `NOVU_SES_SECRET_ACCESS_KEY` and `NOVU_SES_FROM`, and run `npm run secrets:set -- --stage <stage>`.
3. Set the stage to `"ses-existing"` in `emailStages` and deploy. The deploy creates or updates our SES integration (`poc-email-ses`) from the secrets and makes it primary. Email is sent as `Pock <NOVU_SES_FROM>`.

To rotate the key, set the two key secrets again and deploy.

**Email by SES** (`"ses"`). The stage makes its own SES identity and IAM user, so never on `qa` ([ADR 0047](adr/0047-qa-never-makes-ses-resources-and-can-send-by-an-existing-ses-identity.md)): listing `qa` as `"ses"` stops the deploy. The stage needs a domain of its own to send from (a stage listed without one stops the deploy, saying so). The deploy makes SES Novu's primary email integration, and the stage also gets, from `infra/novu.ts`:

- an SES sending identity for its domain (`sst.aws.Email` `NotificationsEmail`), whose DKIM records, and a DMARC record of `v=DMARC1; p=none;`, go in the stage's own zone, so SES verifies the domain by itself, a few minutes after the deploy;
- an IAM user, `NovuSesUser`, allowed only `ses:SendEmail` and `ses:SendRawEmail` on that identity (and its configuration set), and an access key for it, which the setup step hands Novu's SES integration. Novu Cloud keeps the key; it never goes in an SST secret.

Email is sent as `Pock <notifications@<domain>>`. Production has no domain yet, so it needs one, as for its Shell, before it sends email.

**SES's production access.** The account's SES in `eu-west-2` has production access, out of SES's sandbox, so it sends to any address without verifying it first. Bounces and complaints aren't handled yet.

**Every deploy of a stage with Novu sets its environment up**, on the deploying machine, before anything that links `Novu`: HMAC on for its in-app integration; on a stage that sends email, its email integration made active and the email Channel's primary one (the demo integration, or our SES integration created or updated with the IAM user's key); every workflow (`holidays-sync-finished`, `worker-changed`, `account-changed`, `time-off`, `email-changed` and `email-change-confirmation`) created or updated, and the retired `record-changed` deleted (`setUpNovu`, `packages/inbox/novu/setup.ts`). Novu's API can switch HMAC on but can't report it to an API key, so setting it on every deploy is the only guarantee. If Novu refuses, the deploy fails there. `sst diff` doesn't run it.

**Prod, unchecked.** Novu's docs say a Production environment is view-only for workflows: they're made in Development and published to Production. Novu's open-source API has no such guard on `/v2/workflows`, but Novu Cloud may. Whether Cloud lets the setup step create the workflows directly with Prod's key is untested until production gets a Shell. If it refuses, the production deploy fails at the setup step, and the fix is to publish from Dev instead: with Dev's secret key, `PUT /v2/workflows/<workflow>/sync` (for each workflow) with `{ "targetEnvironmentId": "<Prod's _id>" }` (Prod's `_id` is in `GET /v1/environments`). HMAC can be set directly with Prod's key either way, since integrations belong to each environment.

## FGA

FGA decides what a User may see and do ([ADR 0033](adr/0033-fga-knows-a-user-by-email-and-answers-every-permission-as-a-relation.md)). How it's asked and written, its local OpenFGA and its `fga:*` scripts are in [`@poc/fga`'s README](../packages/fga/README.md); which server gets which link is `fgaLinks(app)` in `infra/fga.ts`. `qa` and production use Auth0 FGA ([ADR 0039](adr/0039-qa-and-production-use-auth0-fga-made-by-hand-everything-else-runs-openfga-locally-and-the-deploy-writes-the-model.md), [A stage's FGA](#a-stages-fga)); every other deployed stage has none, so its gated Apps answer 503, and a stage that gets FGA later needs the reconcile ([Repairing drift](#repairing-drift)).

### The local OpenFGA

`npm run dev`, Isolation and e2e use OpenFGA in Docker, set up by `npm run fga:dev` (which `npm run dev` and `npm run e2e` run first) and kept in the local Postgres.

- **Your Administrators come from `.env`**: list the emails, comma-separated, in `POC_ADMINISTRATORS` (see `.env.example`), and rerun `npm run fga:dev`. To remove them all, leave it empty: a checkout without the setting at all (a second worktree with no `.env`, running `npm run e2e`) shares the `dev` store and leaves its Administrators alone.
- **`sst dev` stops without `.fga-keys.json`**, and says to run `npm run fga:dev`. So do `db:migrate` and `db:seed`, which drain Worker's and Account's tuples to the `dev` store.
- **After `npm run db:down -- -v`** the stores come back with new ids: rerun `npm run fga:dev`, then restart `sst dev`.
- **`npm test` needs no OpenFGA.**

### A stage's FGA

`qa` has its own Auth0 FGA store, on the Free Trial. Production uses one on Enterprise, made the same way when production gets a Shell. Each is in the EU jurisdiction (API `https://api.eu1.fga.dev`, token issuer `auth.fga.dev`, constants in `infra/fga.ts`). Neither SST nor any API can make a store or its clients, so whoever sets the stage up makes them by hand, once:

1. **The store.** In Auth0 FGA's dashboard (`https://dashboard.fga.dev`), signed in to the account in the EU jurisdiction, create a store named after the stage (`qa`). Copy its store id from its Settings.
2. **Eight clients**, in the store's Settings, under Authorized Clients, each with the narrowest permissions it needs. Copy each client's id and secret as it's made: the secret is shown once.

   | Client     | Permissions                                                    | Used by                                                           |
   | ---------- | -------------------------------------------------------------- | ----------------------------------------------------------------- |
   | `deploy`   | Read and query; write and delete tuples; read and write models | the deploying machine, and the hand-run scripts                   |
   | `writer`   | write and delete tuples                                        | Worker's, Account's and Access's drains, sweeps and receivers     |
   | `reader`   | Read and query                                                 | the Shell's and every App's checks and ListObjects                |
   | `inbox`    | Read and query                                                 | `InboxSubscriber`'s ListUsers alone (ADR 0072)                    |
   | `holidays` | Read and query                                                 | Holidays alone: a secret in its own SST app, set by its own setup |
   | `entities` | Read and query                                                 | Entities alone: a secret in its own SST app, set by its own setup |
   | `time`     | Read and query                                                 | Time alone: a secret in its own SST app, set by its own setup     |
   | `track`    | Read and query                                                 | Track alone: a secret in its own SST app, set by its own setup    |

3. **The secrets.** Put the store id and the `deploy`, `writer`, `reader` and `inbox` clients' ids and secrets in `.env.<stage>` (`FGA_STORE_ID`, `FGA_DEPLOY_CLIENT_ID`, …: see `.env.example` and [Secrets](#secrets)), and set them with `npm run secrets:set -- --stage <stage>`. Give the `holidays` client's to Holidays, as its `FgaHolidaysClientId` and `FgaHolidaysClientSecret` secrets, the `entities` client's to Entities, as its `FgaEntitiesClientId` and `FgaEntitiesClientSecret` secrets, the `time` client's to Time, as its `FgaTimeClientId` and `FgaTimeClientSecret` secrets, and the `track` client's to Track, as its `FgaTrackClientId` and `FgaTrackClientSecret` secrets ([An External App's FGA](external-apps.md#fga)).
4. **Deploy.** Every deploy of a stage with FGA sets its store up, on the deploying machine, as the `deploy` client, before anything that links `Fga`: it writes the model (`packages/fga/model/model.fga`) only if its meaning changed, writes the fixed tuples (`fixedTuples` in `packages/fga/src/model.ts`), and pins the model id in the `Fga` and `FgaWriter` links. If FGA refuses, the deploy fails there; `sst diff` doesn't run it, using the model id the last deploy published. The platform then publishes the store's API URL, issuer, store id and model id under `/poc/<stage>/platform/fga/…` (`api-url`, `issuer`, `store-id`, `model-id`: `platformFgaParameters(stage)` in `@poc/auth/infra`) for the External Apps. A model change follows expand and contract ([ADR 0012](adr/0012-migrations-run-on-deploy-and-stay-backwards-compatible.md)): servers one deploy behind still ask under the old model's id.
5. **The first Administrators.** Straight after the stage's first deploy with FGA, make its first Administrators, by the email each signs in with:

   ```sh
   npm run fga:administrator -- --stage qa ada@example.com bob@example.com
   ```

   It runs itself through `sst shell --stage <stage>`, as the `deploy` client (the `FgaDeploy` link, which no App links), and writes `platform:poc#administrator@user:<email>` for each, lowercasing the email. It refuses them all if any has `#` or `:`, and running it again changes nothing. It only grants: an Administrator removes another in Access. Local stores get their Administrators from `POC_ADMINISTRATORS` instead.

#### Repairing drift

Worker and Account keep their records' tuples in line as they write ([ADR 0034](adr/0034-each-app-writes-its-records-tuples-from-an-outbox-by-their-current-state.md)), so FGA drifts from their databases only through a hand edit or a bug. When it has, run the reconcile against the stage. Nothing schedules it.

1. Open a tunnel to each of Worker's and Account's clusters, on two local ports, as in [Reaching a deployed cluster](#reaching-a-deployed-cluster) (steps 1 to 4, with `SST_RESOURCE_WorkerDatabase` and `SST_RESOURCE_AccountDatabase`), and leave them running.
2. Run it, giving each tunnel's local port:

   ```sh
   npm run fga:reconcile -- --stage qa --worker-port 15432 --account-port 15433
   ```

It runs itself through `sst shell --stage <stage>`, as the `deploy` client (the `FgaDeploy` link), and connects to each database as `<app>_app` through its tunnel (TLS, unverified, as `sslmode=require`). For each of Worker and Account it enqueues every record again, Archived ones included, in the App's tuple outbox and drains it, so every record's tuples and its Owner's `app:<type>#member` are written as its row says now. Then it Reads the `app:worker` and `app:account` member tuples and deletes those of Users who own nothing of that type, as the owning App's database says, under the same lock per email as the drains. It prints how many records it wrote and memberships it removed. Running it again changes nothing. It doesn't touch Administrators, or the tuples of a record deleted from the database.

## The Assistant's Tools

An App offers the Assistant Tools from two endpoints that accept only the credential the Shell's server signs ([`@poc/tools`](../packages/tools/README.md), [ADR 0091](adr/0091-the-shell-proves-the-user-to-an-app-with-a-signed-assertion-carrying-its-auth0-id-token.md)), so neither a browser nor `curl` can call one.

### Running a Tool by hand

To see what a Tool returns while building it, run it as a given User, without the Shell:

```sh
npm run tool -w @poc/worker -- find_workers '{"query":"kenji"}' --as alice@example.com
```

Account has the same script: `npm run tool -w @poc/account -- find_accounts '{"query":"brightside"}' --as alice@example.com`. So has an External App that offers Tools, run from its own directory, as its README shows.

- **It prints what the Shell would get**, the result or the refusal, then the endpoint's status and the result's size in bytes against the most a result may be (`@poc/tools`' `resultLimitBytes`).
- **It reads the local database** as the App's read-only role, and **asks the local OpenFGA's `dev` store** as the User with that email, through the tool gate as the endpoint does: a User without `can_use_tools` on the App gets its 403. So it needs `npm run db:dev` and `npm run fga:dev` to have run, and no personal stage or AWS credentials. After a change to the model, run `npm run fga:dev` again: until then the store doesn't know the new relation and the script says FGA didn't answer.
- **The input is optional**, and without arguments it lists the App's Tools.
- **A Tool that acts takes `--step propose` or `--step do`**, and `do` really does it ([`@poc/tools`](../packages/tools/README.md#running-a-tool-by-hand)).
- **The User needs no Auth0 account**: FGA knows a User by their email. Who holds what in the `dev` store follows the seed and `POC_ADMINISTRATORS` ([The local OpenFGA](#the-local-openfga)).

## Test coverage

`npm run test:coverage` runs `npm test`'s suites with coverage, on demand, one package at a time rather than in `npm test`'s single run (under Vitest's projects, coverage settings are the whole run's, not each package's): it's not one of the checks, and it reports without failing on low numbers. Like `npm test`, it needs Docker. `npm run test:coverage -w @poc/<name>` runs one package's.

- **One report per package**, in `packages/<name>/coverage/`: open `index.html`, or point an editor at `lcov.info`. The terminal shows a summary table for each. `infra/`'s lands in `coverage/` at the root.
- **Every source file counts**, tested or not: each package's `vitest.config.ts` passes its source globs to `coverage()` in the root's `vitest.coverage.ts`, which holds the settings they share. Generated output and test scaffolding are left out, and so is code that isn't ours to measure:
  - **`infra/`'s SST resource declarations**, which only run under SST. Its modules with logic of their own count: those the test beside them imports.
  - **shadcn's components in `@poc/ui`**, listed in its `vitest.config.ts`, except those we've added behaviour to and test. Add a component there when `npx shadcn add` brings one in.
- The e2e suite isn't covered.

## `qa`'s tenant is shared

No other stage of ours uses `qa`'s Auth0 tenant, `acting-dev-safeguard`, but other teams' systems do, with their own clients, login Actions and custom domain. So tell its owners before a deploy that changes anything tenant-wide:

- **Tenant settings.** `qa`'s deploy sets the session lifetimes, and what MCP clients need, for every client on the tenant.
- **The custom domains.** `qa`'s is `auth.poc.qa.testglobal.net` ([ADR 0004](adr/0004-each-package-signs-in-as-its-own-auth0-client.md)), beside another team's, which is the tenant's primary one. The two have clashed on a shared tenant before: that team's pipeline assumed the only custom domain was theirs.
- **Login Actions.** Every Action in the tenant's Login flow runs for every client, ours included. Add one with `auth0.TriggerAction`, never `auth0.TriggerActions`, which would take over the whole flow and remove theirs.

### A stage's External agents

Only `qa` has the MCP gateway ([ADR 0101](adr/0101-external-agents-reach-every-apps-tools-through-one-mcp-gateway-that-swaps-their-token-at-auth0.md)), at `https://mcp.poc.qa.testglobal.net/mcp`. Every other stage shares the dev tenant, which can hold only one import of Claude, and runs the gateway against the stub ([`@poc/gateway`'s README](../packages/gateway/README.md#running-it-locally)).

The deploy makes nearly all of its Auth0 setup (`infra/gateway-auth.ts`): the gateway's API and client, the internal API that stands for the Apps' tool endpoints, their grants, the Action that adds the User's email to those two APIs' tokens, Claude's import with its grant and lifetimes, and the two tenant settings. One step is by hand, since `infra/` doesn't own the `Global` connection and declaring it would take over all its settings. Do this once, in order:

1. **Give the deploying client its scopes** for APIs and Actions ([its scopes](#the-deploying-clients-scopes)).
2. **Check there are no active Rules** on the tenant (Auth Pipeline, Rules). Auth0 fails every sign-in to an imported client while there's one. The tenant [is shared](#qas-tenant-is-shared), so ask its owners to keep them off, and tell them what this deploy changes.
3. **Deploy.** If it stops at `ClaudeClient` with `CIMD registration failed`, look in the tenant's Settings, Advanced, for Client ID Metadata Document Registration: Auth0 has it as Early Access, and the tenant may need it turned on by Auth0. Leave Dynamic CIMD Registration off, or any External agent could register itself.
4. **By hand: open the database connection to third-party clients.** In the dashboard, on `qa`'s tenant: Authentication, Database, `Global`, Settings, Advanced, turn on Promote Connection to Domain Level, and save. Without it Claude's sign-in finds no connection to use. It opens the connection to every third-party client on the tenant, other teams' included. Claude should be the only one: check for others first.
5. **Check discovery**, before opening Claude:

   ```sh
   curl -si -X POST https://mcp.poc.qa.testglobal.net/mcp
   curl -s https://mcp.poc.qa.testglobal.net/.well-known/oauth-protected-resource/mcp
   curl -s https://auth.poc.qa.testglobal.net/.well-known/oauth-authorization-server
   ```

   - The first is a 401 with a `www-authenticate` header holding `resource_metadata="https://mcp.poc.qa.testglobal.net/.well-known/oauth-protected-resource/mcp"` and `scope="read:tools"`, and no `x-amzn-remapped-www-authenticate`.
   - The second has `"resource":"https://mcp.poc.qa.testglobal.net/mcp"` and `"authorization_servers":["https://auth.poc.qa.testglobal.net/"]`.
   - The third has that same address as its `issuer`, and `"client_id_metadata_document_supported":true`.

6. **Connect Claude on the web**, as a User of `qa` without MFA and with a verified email (another team's login Action, `verify_email`, signs out anyone without one):
   1. At `https://claude.ai/customize/connectors`, choose Add, then Add custom connector. (On a Team or Enterprise plan an Owner adds it, in Organization settings, Connectors, and then each person connects.)
   2. Enter `https://mcp.poc.qa.testglobal.net/mcp` exactly, and continue. The sign-in method Claude finds is OAuth. Leave the choice of an OAuth client of your own alone.
   3. Add it, and choose Connect. The browser goes to `auth.poc.qa.testglobal.net`: sign in with the usual email and password.
   4. Read the consent screen. It should name Claude and say plainly that it can read. If the words for the permission aren't clear, add `flags: { useScopeDescriptionsForConsent: true }` to `gatewayTenantSettings`, which shows the permission's description instead, on every API of the tenant.
   5. Accept. Claude shows the connector as connected, with a tool for each lookup the Apps offer.

7. **Check what Auth0 made.** In the dashboard, under User Management, Users, the User, Authorized Applications lists Claude. In Monitoring, Logs, the sign-in and the token exchange are for the imported client.

8. **List the first Users** ([below](#who-may-use-external-agents)). Until then every call is refused, though anyone can connect.

9. **Ask Claude about a Worker and an Account**, as one of them. The answers have full links into the Shell. For each call the gateway's log has a `tool_call` line with its outcome, and a `token_swap` line where it swapped a token.

**If discovery or sign-in fails at the custom domain, stop: [ADR 0101](adr/0101-external-agents-reach-every-apps-tools-through-one-mcp-gateway-that-swaps-their-token-at-auth0.md) rests on it and must be reopened.** First rule out:

- **Unknown client.** Claude may identify itself by its other document, whose address ends in `/confidential_client`, since Auth0's metadata lists `private_key_jwt`. The sign-in address's `client_id` and the tenant's logs show which it sent.
- **A 401 after signing in.** The gateway's log has a line of JSON for each refused token, with the reason: `claims` means the issuer or audience differs from the metadata's, and `scope` that the grant or the consent lacks `read:tools`.
- **Calls refused as unconfirmed by the sign-in.** The log's `token_swap` line has Auth0's status and code for the failed swap; the tenant's Logs say more.
- **Calls that aren't being counted.** A `call_uncounted` line has the AWS error's name: the call ran, but [the limit](../packages/gateway/README.md#the-limits) isn't holding.
- **An App that isn't answering.** Its own log says why it refused the credential. An External App must be re-vendored, and deployed since the platform first published the gateway's parameters.
- **Service not found.** The address entered isn't the gateway API's identifier, letter for letter.

#### Who may use External agents

Anyone can connect, but the gateway refuses each call unless FGA says the User may use External agents ([ADR 0102](adr/0102-a-connection-outlives-the-session-only-reads-and-is-kept-by-auth0.md)). A script keeps the list, by the email each signs in with. There's no screen for it, and an Administrator isn't on it unless added.

```sh
npm run fga:external-agents -- --stage qa list
npm run fga:external-agents -- --stage qa add ada@example.com bob@example.com
npm run fga:external-agents -- --stage qa remove bob@example.com
```

- **It runs itself through `sst shell --stage <stage>`**, as the `deploy` client, as `fga:administrator` does. The stage must have been deployed with the relation in its model. `--local`, in place of `--stage`, is your own `dev` store, once `npm run fga:dev` has run.
- **Removing someone stops their calls** within the seconds FGA may cache its last answer. It doesn't end their Connection, which works again if they're added back in time.
- **To open it to every User**, `add everyone`. It writes one tuple, `platform:poc#external_agent_user@user:*`, and needs no code or deploy. `remove everyone` goes back to those listed. While everyone may, removing an email stops nothing, and the script says so.
- **The list is by email**, and an Email change doesn't move it: remove the old email and add the new one.

## The dev tenant is shared

Every personal stage signs in with the same Auth0 dev tenant.

- **Access manages everyone's Users there.** Blocking a User on your stage blocks them for every developer.
- **Administrators are FGA's, not the tenant's** ([ADR 0036](adr/0036-the-check-lives-in-poc-fga-asked-live-as-the-requests-user-and-an-external-app-asks-fga-itself.md)): your local stores take them from `POC_ADMINISTRATORS` ([FGA](#fga)), so making someone an Administrator on your stage changes no one else's.

### Owners on the dev tenant

Adding a Worker or an Account, changing its Owner's email, or adding an Account member, makes that email a User on the dev tenant, through Access's `AccessSubscriber` ([ADR 0017](adr/0017-access-makes-owners-users-from-events.md), [Access's README](../packages/access/README.md#owners-users)). It runs under `sst dev`, like the other subscribers, so only while `sst dev` does.

- **A new Owner is created verified, with a shared default password**, so you can sign in as any Worker's or Account Owner's email at once. An email that's already a User is left as it was, password and all.
- **Seeded Owners are at `recipher.co.uk`**: each seeded Worker's email, and each seeded Account's Owner email, is the person's name, lower case, letters only (`sannevisser@recipher.co.uk`, Acme's `priyashah@recipher.co.uk`). Robert Fugui, one of Harbour Property Group's Workers, also owns it, so `robertfugui@recipher.co.uk` is one User for both, and Priya Shah owns Granite & Co as well as Acme, so `priyashah@recipher.co.uk` Owns two Accounts. Granite & Co's Owner was `lucyfraser@recipher.co.uk`, so on a tenant seeded before then she is a User who owns nothing (on a newer one, invite someone in Access for that). `.env.example` suggests one of each kind for `POC_IMPERSONATE`. A reseed announces only the seeded rows it puts back ([`@poc/db`'s README](../packages/db/README.md#the-per-app-pattern)), so each seeded Owner's User is made once, and later reseeds make none. On a deployed stage the migrator publishes those Events after the seed. Under `npm run dev`, `db:seed` doesn't publish: the Events wait in the App's outbox until its next write drains it, or the sweep, which runs daily on a personal stage. So edit any Worker or Account, with `sst dev` running, to make the seeded Owners' Users for that App. An Event that reaches the Bus while `sst dev` is off is dropped, and that Owner gets a User when their row next changes.
- **Seeded Account members are at `recipher.co.uk` too** ([ADR 0062](adr/0062-account-roles-are-relations-on-the-account-and-entities-filters-by-account.md)): Acme's Payroll manager, `paulagrant@recipher.co.uk`, and its Workforce manager, `wendycole@recipher.co.uk`. The seed adds them with no Event, and Access makes a member's User from their Account's Events, so edit Acme, with `sst dev` running, to make their Users.
- **The password is the `OwnerDefaultPassword` secret**, set once for every personal stage, and never in the repo. It must meet the database connection's password policy, or creating each Owner fails and their Events land in `AccessFailedEvents`:

  ```sh
  npx sst secret set OwnerDefaultPassword '<password>' --fallback
  ```

  Ask another developer for the one in use: every Owner already on the dev tenant has it. `qa` doesn't have this secret: its new Owners get Auth0's Change Password email instead, caught by Mailtrap, to set their own.

- **No stage manages the Change Password email template.** On every tenant it's set in the Auth0 dashboard, since the deploying client can't overwrite an existing one. On `qa`, word it to suit all three Users who get it: a new Owner Access welcomes, one who chose "Forgot password", and one who asked from Settings' Password tab (`packages/settings/README.md`). Elsewhere, word it for the last two.
- **No new scopes for Access.** Its Management API client already has `read:users`, which the lookup by email needs, `create:users`, which also sets a new User's `app_metadata`, and `update:users`, which clears the mark on a `qa` Owner once their email is sent. The Change Password email is an Authentication API call, which needs no scope, only a client enabled on the connection (Access's sign-in client).

## The deploying client's scopes

The deploying client is the machine-to-machine application whose id is the `Auth0ClientId` secret. On each tenant it needs these Management API scopes:

- `read:clients`, `create:clients`, `update:clients`, `delete:clients`
- `read:client_keys`, `update:client_keys` (reading each client's secret back, and setting how it authenticates)
- `read:connections`, `update:connections` (looking `Global` up, and enabling each client on it)
- `read:tenant_settings`, `update:tenant_settings`
- `read:custom_domains`, `create:custom_domains`, `update:custom_domains`, `delete:custom_domains` (on `qa`)
- on `qa`, for its External agents ([A stage's External agents](#a-stages-external-agents)): `read:resource_servers`, `create:resource_servers`, `update:resource_servers`, `delete:resource_servers`, and `read:actions`, `create:actions`, `update:actions`, `delete:actions`, `read:triggers`, `update:triggers`
- `read:actions`, `delete:actions`, `read:triggers`, `update:triggers`, and on `qa` `read:roles`, `delete:roles`: only while a stage on the tenant still has its roles Action, which its deploy deletes, with its binding and `qa`'s `administrator` role ([The Auth0 roles' leftovers](#the-auth0-roles-leftovers))
- `read:client_grants`, `create:client_grants`, `update:client_grants`, `delete:client_grants` (for Access's, Settings' and Service's Management API clients, and Impersonation's, and on `qa` the gateway's and Claude's)

An External App deploys its own Auth0 client with its own deploying client, `poc-<slug>-deploy`, scoped to the clients, client keys and connections scopes above only ([An External App's deploy client](external-apps.md#the-deploy-client)).

## The Auth0 roles' leftovers

FGA decides what a User may see and do ([ADR 0036](adr/0036-the-check-lives-in-poc-fga-asked-live-as-the-requests-user-and-an-external-app-asks-fga-itself.md)), and nothing reads Auth0 roles. A stage's deploy deletes its post-login Action (`poc-<stage>-roles-claim`) and its binding, if it still has them, and on `qa` the `administrator` role. The dev tenant's `administrator` role belongs to no stage, and a personal stage that doesn't deploy keeps its Action. So:

- [ ] On `qa`, when its Action is gone: take the roles scopes off its deploying client, but not the Actions and triggers ones, which its External agents need ([its scopes](#the-deploying-clients-scopes)).
- [ ] On the dev tenant, when no live personal stage still has its Action (Actions, Library): delete the `administrator` role (User Management, Roles); delete every `poc-<stage>-roles-claim` Action left, taking it out of the Login flow first if it's still bound; and take the same scopes off its deploying client.

## AWS IAM role names

The AWS accounts deny creating any IAM role whose name contains `admin` or `Admin`. SST names a component's roles after the component, so no SST name may contain it.

## Unmigrated Applications

An Unmigrated Application is listed in the Shell's sidebar as a link that leaves the Shell ([ADR 0041](adr/0041-unmigrated-applications-are-listed-as-links-that-leave-the-shell.md)). Payroll is the first.

### Adding an Unmigrated Application

1. **The list**: add its entry to `unmigratedApplications` in `packages/chrome/src/apps.ts` (a slug no App takes, label, a Heroicon, `gated` if FGA decides who sees it, and `after`), and cover it in `apps.test.ts`.
2. **The address**: add a function giving its address on each stage to `infra/unmigrated.ts`, with its `sst dev` address as a constant, and cover it in `infra/unmigrated.test.ts`.
3. **The link**: declare an `sst.Linkable` named after it, with that function's `url`, in `infra/<slug>.ts` (see `infra/payroll.ts`), and link it to the Shell only, in `infra/shell.ts`. Add its link to `unmigratedLinks` in `packages/shell/app/lib/apps.server.ts`, and its type to the root `sst-resource.d.ts` ([Link types](#link-types)).
4. **The e2e**: give the Shell its link at the `sst dev` address, as `SST_RESOURCE_<Name>` in `packages/e2e/playwright.config.ts`'s Shell environment.
5. **FGA**, if it's gated: add its slug to `gatedUnmigratedApplications` in `packages/fga/src/model.ts`, and its fixed tuples to `fixedTuples` there (its `platform`, and whatever decides who views it, as Payroll's `account_app`), covered in `model.test.ts` and `model/model.fga.yaml`'s scenarios.

## External Apps

An External App is an App the Shell frames that deploys from its own SST app, in `external/<slug>/`, outside the npm workspaces ([ADR 0025](adr/0025-an-external-app-deploys-from-its-own-sst-app-and-rebuilds-the-platforms-links-from-ssm.md)). Holidays is the first. This section is the platform's side of one; the App's own side, from its setup to its checks, is [docs/external-apps.md](external-apps.md).

### Admission

One reviewed platform change admits an External App ([ADR 0023](adr/0023-external-apps-are-admitted-into-the-platforms-static-list-of-apps.md)). It has to merge and deploy before the External App first vendors `@poc/*`, so its slug type-checks there:

1. **The list**: add its entry to `apps` in `packages/chrome/src/apps.ts` (slug, label, a Heroicon, `gated` if FGA decides who sees it, and any `placement`), and cover it in `apps.test.ts`. Nothing marks it as External, and `AppSlug` stays strict.
2. **The hostname**: add its slug to `ExternalApp` in `infra/domain.ts`, and its label and dev port (the next free one) to the hostname table there.
3. **The link**: declare an `sst.Linkable` named after it, with `url: hostUrl("<slug>")`, in `infra/<slug>.ts` (see `infra/holidays.ts`), and link it to the Shell in `infra/shell.ts`. Add its case to `appUrl` in `packages/shell/app/lib/apps.server.ts`, and its type to the root `sst-resource.d.ts` ([Link types](#link-types)).
4. **Safari**: add `<slug>.poc.localhost` to `names` in `scripts/dev-hosts.sh`.
5. **FGA**, if it's `gated`: add its slug to `gatedApps` in `packages/fga/src/model.ts`, which gives it the fixed tuple `platform:poc` as `platform` on `app:<slug>`, so an Administrator may view it, and add that tuple and its assertions (who may view it, and who may not) to `packages/fga/model/model.fga.yaml`. The model doesn't change. Each stage with FGA needs a client of the External App's own, made by hand (see [A stage's FGA](#a-stages-fga)).
6. **The e2e Shell**: give it the External App's link with no URL in `packages/e2e/playwright.config.ts`, as on a stage without a domain, since the suite doesn't run it, and list it in the navigation specs (`isolation.spec.ts`, `who-sees-what.spec.ts`).

On a deployed stage without a domain it has no URL, so the Shell leaves it out of `frame-ancestors` and answers its Shell URLs with a 404 ([ADR 0003](adr/0003-framing-is-allow-listed-and-fails-closed.md)). Until the External App itself is deployed, its frame fails to load.

### The platform's stage first

An External App rebuilds the platform's links from values the platform publishes to SSM, once per stage, under `/poc/<stage>/platform/…` (`infra/platform.ts`): the `Auth0` link's domain and Shell client id, the `SignOutRecord` table's name, the public keys an App checks the Shell's credential by ([ADR 0091](adr/0091-the-shell-proves-the-user-to-an-app-with-a-signed-assertion-carrying-its-auth0-id-token.md)), on a stage with the MCP gateway what an App checks the gateway's by ([ADR 0101](adr/0101-external-agents-reach-every-apps-tools-through-one-mcp-gateway-that-swaps-their-token-at-auth0.md)), off `qa` the `ImpersonationRecord` table's name and the `ImpersonationLookup` client (its secret a `SecureString`), and the Contract floor. On deployed stages it also publishes its private network under `/poc/<stage>/platform/network/…`: the VPC id, the two private subnet ids (a `StringList`) and the NAT instance's security group id, which an External App reads with `platformNetwork()` to put its own cluster in those subnets behind its own security group ([ADR 0026](adr/0026-an-external-app-owns-an-aurora-cluster-in-the-platforms-private-subnets.md)); `sst dev` publishes no network. `@poc/auth/infra`'s `platformParameters(stage)` and `platformNetworkParameters(stage)` name them, for both sides.

On every stage, personal ones included, it also publishes its Bus's name and ARN under `/poc/<stage>/platform/bus/…` (`platformBusParameters(stage)`), which an External App's `platformBus()` rebuilds into a `Bus` link granting only `events:PutEvents`, for whatever announces on it ([ADR 0028](adr/0028-an-external-app-announces-on-the-platforms-bus-with-shapes-from-poc-events.md)). Under `sst dev` that's your personal stage's real Bus, so an External App's announcements reach your `sst dev`'s subscribers.

So the platform's stage comes first: run the platform's `npm run dev` on your personal stage (once is enough, since the parameters stay until the stage is removed), or deploy it, before the External App's `npm run dev` or deploy on the same stage. Both default to the same personal stage name. Until then, the External App's deploy fails, telling you to run the platform's `sst dev` on that stage first. A deployed stage without a domain publishes only its Bus.

### Shell mode

An External App runs framed by the Shell under `sst dev` in **Shell mode**: the platform's `npm run dev`, then the External App's own `npm run dev`, which runs its own `sst dev`, in **its own terminal**, not a pane of the platform's `sst dev` multiplexer. Each `sst dev` runs its own multiplexer and its own dev servers. Both default to the same personal stage, and the Shell frames the External App at `platform.poc.localhost:5173/<slug>` from its fixed `devUrl`. Sign-in, sign-out, the theme, navigation and Impersonation work as for a Platform App. Its `npm run dev:isolated` runs it in [Isolation](#isolation) with no platform process. See [docs/external-apps.md](external-apps.md#shell-mode).

### Raising the Contract floor

The Contract level (`contract`, from `@poc/frame/contract`) and the Contract floor (`contractFloor`, in `infra/platform.ts`) guard the Shell–App contract ([ADR 0024](adr/0024-the-shell-app-contract-changes-by-expand-and-contract-guarded-by-a-deploy-time-floor.md)). A breaking change to it goes in three steps:

1. **Expand**: the Shell serves both shapes, and the change raises `contract` in `@poc/frame`. Deploy the platform.
2. **Re-vendor**: each External App runs `npm run vendor` and deploys on each stage. Its deploy publishes its vendored level at `/poc/<stage>/apps/<slug>/contract`.
3. **Contract**: drop the old shape and raise `contractFloor` to the new level.

The platform's deploy reads every `/poc/<stage>/apps/*/contract` before it publishes the floor, and fails when the new floor is above any of them, naming each External App that's behind. Re-vendor and deploy those first. An External App not deployed on the stage has no level there, so it adds no constraint. Keeping the floor where it is always passes.

### Packing

An External App vendors `@poc/frame`, `@poc/chrome`, `@poc/auth` and `@poc/ui`, `@poc/db` if it has a database, `@poc/history` (which needs `@poc/db`) if it keeps History, `@poc/events` (which needs both) if it announces on the platform's Bus ([ADR 0028](adr/0028-an-external-app-announces-on-the-platforms-bus-with-shapes-from-poc-events.md)), and `@poc/fga` (which needs `@poc/db`) to ask FGA who may see it ([ADR 0036](adr/0036-the-check-lives-in-poc-fga-asked-live-as-the-requests-user-and-an-external-app-asks-fga-itself.md)), and `@poc/tools` (which needs `@poc/auth` and `@poc/fga`) if it offers the Assistant Tools, as `npm pack` tarballs, and `@poc/stub` for its e2e as a dev dependency ([ADR 0029](adr/0029-an-external-app-runs-its-e2e-in-isolation-against-a-vendored-poc-stub.md)), all from one platform commit. Pack them with:

```sh
npm run pack:poc -- <out-dir>
```

- It refuses a dirty working tree, so the snapshot names exactly the commit `HEAD` points at.
- Each tarball is `poc-<name>-0.1.0-<sha>.tgz`, with the full 40-character commit sha, and each package pins its `@poc/*` dependencies to that same exact version, so they install together and only together.
- They hold raw `.ts` and `.tsx` source, with no build step: each package's `files` list in its `package.json` picks the source and leaves out tests and test helpers. A file a vendored package needs at runtime has to be in that list.
- Each package is staged in a temporary directory and packed there, so the working tree is unchanged and the workspace versions stay `0.0.0`.

An External App runs it through its own `npm run vendor`, which also rewrites its `file:vendor/…` specifiers and reinstalls.
