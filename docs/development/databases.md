# Databases

Worker, Account, Home, Settings and Service each have their own Postgres database ([ADR 0010](../adr/0010-each-app-owns-its-database.md)). On deployed stages, each is its own Aurora cluster ([below](#deployed-stages)). Locally every App's database lives in one Docker container, `postgres:17` on port 5433, defined by `@poc/db` ([README](../../packages/db/README.md)).

- **Docker is a prerequisite** for `npm run dev`, `npm test` and `npm run e2e` (and, for `npm run dev` and e2e, runs the local Novu and the local OpenFGA too: [Notifications](notifications.md), [FGA](fga.md)). Packages without data (the Shell, UI, chrome, frame, Access) test without it.
- **`npm run dev` brings it up**: a `Databases` pane in `sst dev` runs `db:dev`, which runs `db:up`, `db:migrate` and `db:seed`. If it fails, its pane says why; `npm run db:dev` runs the same steps by hand. The container keeps running after `sst dev` exits, for tests, Isolation and e2e, until `npm run db:down`. `npm run db:down -- -v` deletes its data too.
- **When the container is down**, an App's page says to run `npm run db:up`. That's the fix.
- **DynamoDB Local runs beside it**, from the same Compose file, on port 8100: the Shell keeps the Assistant's Conversations there in e2e, with the fake model ([ADR 0040](../adr/0040-the-shell-keeps-conversations-in-dynamodb-keyed-by-the-auth0-user-id.md), [`@poc/assistant`'s README](../../packages/assistant/README.md)). `db:up` starts both, and `@poc/assistant`'s tests need it, as `npm test` does Postgres. Under `sst dev` the Assistant is real: your personal stage's own table, and Claude Haiku on Bedrock through `poc-assistant-haiku`, with your credentials. The stage's deploy fails until that profile exists in the account ([the checklist](../../packages/assistant/README.md#made-by-hand)).

## Scripts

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

## Roles

- **The owner**, named after the App (`worker`, password `worker`), owns the database, migrates and seeds it.
- **`<app>_app`** (`worker_app`, password `worker_app`) is what the App connects as, in `sst dev`, Isolation, tests and e2e, and on deployed stages. It can read, insert and update, but never create tables or delete, except the published rows of its own `outbox` ([Events](events-and-nudges.md#events)), so a missing grant shows up locally.
- **A delete role**, such as Service's `service_retention` (password `service_retention`), deletes what the App never does, and may touch only the tables and columns it lists: Service's retention job and erasure script use it ([Service's README](../../packages/service/README.md#retention-and-erasure)). Files has two: `files_retention` ([When things end](../../external/files/README.md#when-things-end)) and `files_erasure`, which deletes nothing but may clear a title and file names from History ([Erasing](../../external/files/README.md#erasing)).

The passwords are committed: they're local only, never SST secrets.

## Test and e2e databases

- **`npm test`** gives each test file its own copy of a migrated, seeded template, `<app>_test_…`, dropped when the run ends. Copies left by a crashed run are dropped by a later run after an hour.
- **`npm test` is one Vitest run** (the root `vitest.config.ts`): every package's `vitest.config.ts` is a project in it, sharing one pool of workers, and each App's global setup builds its own template. Two things run before it: `@poc/fga`'s model tests, in Docker, and `@poc/db`'s own tests, on their own, since they drop databases and each `drop database` waits on a checkpoint that, beside the Apps' copies, takes longer than a test's timeout. `npm test -w @poc/<name>` runs one package's, as does `npx vitest run --project @poc/<name>` at the root for any but `@poc/db`.
- **`npm run e2e`** drops and recreates `<app>_e2e`, migrated and seeded, on every run, so it never touches your dev data.

## Writing a migration

1. Add `packages/<app>/db/migrations/<timestamp>_<what>.ts` (such as `2026120500_create_workers.ts`), exporting `up` and `down` on `Kysely<any>`, and list it in `migrations/index.ts` (a test fails if you don't).
2. Run `npm run db:migrate -w @poc/<app>`, and `db:migrate:down` to step back while you work on it.
3. Run `npm run db:types` and commit `db/types.ts`. `npm run typecheck` fails until you do.
4. Update `db/seed.ts` if the seeded rows change.

Never edit a migration once it's merged: add another. Migrations run on every deploy, before the App's new server, so each must work with the code one deploy behind: expand now, and drop or rename only in a later deploy ([ADR 0012](../adr/0012-migrations-run-on-deploy-and-stay-backwards-compatible.md)).

## Deployed stages

Each App with a database gets its own Aurora Serverless v2 cluster, `<App>Cluster`, in the stage's private subnets ([ADR 0011](../adr/0011-aurora-serverless-over-pg-in-a-vpc-with-docker-locally.md)). On every deploy `<App>Migrator` migrates it, and seeds it everywhere but production. A failed migration or seed fails the deploy and leaves the old server running. Off production a cluster pauses after 30 minutes idle, so the first page after that takes about 15 s.

To rotate an App's `<app>_app` password, bump `rotation` in its `<App>DatabasePassword` keepers in the App's infra module (such as `infra/worker.ts`) and deploy.

## Reaching a deployed cluster

The clusters are private to the stage's subnets, in the account's default VPC. A stage builds that network itself, since the account can't create VPCs ([ADR 0011](../adr/0011-aurora-serverless-over-pg-in-a-vpc-with-docker-locally.md)): `infra/vpc.ts` lists each deployed stage's two subnet ranges, so add a new stage there before its first deploy. The stage's NAT instance runs the SSM agent, so Session Manager forwards a local port through it to a cluster:

1. Once per machine: install the AWS CLI's [Session Manager plugin](https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager-working-with-install-plugin.html).
2. Find the stage's NAT instance, tagged `poc-<stage>-nat`: `aws ec2 describe-instances --region eu-west-2 --filters Name=tag:Name,Values=poc-<stage>-nat Name=instance-state-name,Values=running --query "Reservations[].Instances[].InstanceId" --output text`.
3. Read the connection from the stage's links: `npx sst shell --stage <stage> -- printenv SST_RESOURCE_WorkerDatabase` (as `worker_app`), or `SST_RESOURCE_WorkerCluster` for the master user, `postgres`.
4. Forward a port to the cluster's host, and leave it running: `aws ssm start-session --region eu-west-2 --target <instance id> --document-name AWS-StartPortForwardingSessionToRemoteHost --parameters host=<host>,portNumber=5432,localPortNumber=15432`.
5. Connect through it with TLS, for example `psql "host=localhost port=15432 dbname=worker user=worker_app sslmode=require"`. The certificate names the cluster's host, not `localhost`, so use `sslmode=require` rather than `verify-full`.

Treat production's data with care: connect as `<app>_app` (from `<App>Database`) to look, not as the master user.
