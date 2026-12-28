# @poc/db

Each App's own Postgres database ([ADR 0010](../../docs/adr/0010-each-app-owns-its-database.md)), reached through Kysely and the `pg` driver: the connection, the migrate and seed runners, the deployed migrator, the local container and its scripts, and the test harness. Running it locally is in [docs/development/databases.md](../../docs/development/databases.md).

## Entry points

`package.json`'s `exports` lists them; each export is documented where it's defined.

- **`@poc/db`**, for an App's server and `db/` code. `createDb` maps camelCase in TypeScript to snake_case in the database, and returns `date` columns as `'YYYY-MM-DD'` strings (`timestamptz` stays a `Date`).
- **`@poc/db/paging`**, the paging helpers for browser code: it imports nothing, which keeps `pg` out of the bundle. Its `pageOf` and `sizeOf` take only plain decimal digits.
- **`@poc/db/local`** and **`@poc/db/local/constants`**, for the `db:*` scripts, e2e and `infra/`. The constants import nothing at run time, so `infra/` builds the dev links and the deployed `<app>_app` user from them.
- **`@poc/db/migrator`**, the deployed migrator's handler ([below](#the-migrator)).
- **`@poc/db/testing`**, the test harness ([below](#the-test-harness)).

## Migrations

Migrations run automatically on every deploy, before the App's new server, so **each must stay backwards-compatible with the code one deploy behind: expand now, contract in a later deploy** ([ADR 0012](../../docs/adr/0012-migrations-run-on-deploy-and-stay-backwards-compatible.md)).

- **Never edit an applied migration.** Add a new one, and regenerate the types (`npm run db:types`).
- **Migrations import no app code**, so a `CHECK` lists its values as literals even where TypeScript has a union for them.

## The migrator

On deployed stages, each App's `<App>Migrator` Lambda (`migratorHandler`, exported as `handler` from the App's `db/migrator.ts`) runs on every deploy, before the App's server updates. It connects as the cluster's master user, waiting up to 60 s for a paused cluster to resume, and runs `migrate`, then `runSeed` only if `SEED` is set. It never looks at the stage: infra sets `SEED` only off production. A migration or seed error fails the deploy, and a failed migration seeds nothing. It returns the latest migration's name, which infra hands the App's server as `<APP>_DATABASE_MIGRATION`.

- **`@poc/db` doesn't depend on `sst`**: the App passes its links in, so they're type-checked against its `Resource`. `<App>Cluster` exists only on deployed stages, so `sst dev`'s `sst-env.d.ts` lacks it, and each App declares it in `db/cluster-link.d.ts`, matching SST's generated type.
- **Publishing after the seed**: an App that publishes Events (Account, Worker) passes `publish`, so its migrator links the Bus. It sends what the reseed announced. A failure is logged and doesn't fail the deploy: the Events wait in the outbox for the App's sweep. Locally, `db:seed` never publishes, so a local reseed's Events wait for the next write's drain or the sweep.
- **Draining after the migrations**: an App that writes FGA tuples (Account, Worker) passes `drain`, seeding or not, so a backfill migration's or the seed's tuples get written ([ADR 0034](../../docs/adr/0034-each-app-writes-its-records-tuples-from-an-outbox-by-their-current-state.md)). A failure is logged and doesn't fail the deploy: the rows wait for the App's sweep. Locally a `LocalApp`'s `drain` runs on `db:migrate`, `db:seed` and `recreateDatabase` (`db:reset`, e2e's rebuild), where a failure throws; the test harness's templates never drain.

## Roles

- **The owner** migrates and seeds: locally the `<app>` role (password `<app>`), which provisioning creates with `CREATEROLE`; on Aurora the master user.
- **`<app>_app`** is what the App connects as. **It reads and writes but never deletes a record: no App does.** The role step, which every path that migrates runs first, creates it or resets its password and grants `SELECT`, `INSERT` and `UPDATE` on the owner's tables, today's and later ones. The exceptions: it may `DELETE` from the App's `outbox` (`@poc/events`) and `tuple_outbox` (`@poc/fga/server`), whose drains delete what they sent, and may never `UPDATE` its `history` (`@poc/history`), which is insert-only ([ADR 0018](../../docs/adr/0018-each-app-keeps-an-insert-only-history-written-in-the-writes-transaction.md)), its `tool_keys` (`@poc/tools/keys`), where a changed row would change what a repeated call answers ([ADR 0094](../../docs/adr/0094-an-action-is-proposed-by-its-app-held-by-the-shell-and-done-once-on-the-users-confirm.md)), or its `downloads`, Files' insert-only record of who was handed which file ([ADR 0114](../../docs/adr/0114-every-download-is-recorded-apart-from-history-or-refused-and-cloudtrail-watches-the-bucket.md)). `migrate` applies the exceptions again after the migrations, in case one just created those tables. Locally its password is `<app>_app`.
- **A delete role**, such as Service's `service_retention`, is for a job that deletes what the App never does. An App lists its `DeleteRole`s in its `LocalApp` and its migrator; after the migrations, every path that migrates runs `grantDeleteRole`, which leaves it what the role lists for each table and nothing else: `DELETE`, `INSERT`, and `SELECT` and `UPDATE` on the columns named. It needs `SELECT` on whatever its deletes filter on, since Postgres lets a role filter only on columns it may read, and none on a table it only adds to, such as an `outbox`. Locally its password is its name; on deployed stages it's its own link's, which the migrator sets.
- **Always run the role step as the same role.** The role that creates `<app>_app` holds `ADMIN` on it, which it needs to change the password later.

## The test harness

An App's single Vitest project points `globalSetup` at `databaseSetup({ app, migrations, seed })`. It brings the container up (failing at once if Docker isn't running), drops test databases left by runs over an hour old, and builds a migrated, seeded template for this run. Each test file then gets its own copy from `testDb()`, made with `CREATE DATABASE … TEMPLATE` and connected as `<app>_app`; `testDb({ owner: true })` connects to the same copy as the owner, and `testDb({ role })` as a delete role. Call it at the top level of the file, where it registers its own `afterAll` to close the pool. It works under jsdom too, so route tests use it directly. The root's `npm test` runs every package as a project of one Vitest run, and each project runs its own global setup and `provide`s its own `pocTestDatabase`, so an App's files only ever copy its template.

**Why not PGlite**: it allows one connection, so nothing about concurrency can be tested; it's a different driver from production's `pg`; and an instance per file is slow and heavy on memory. `generateTypes` still uses it, since it only needs the schema and must run without Docker.

## The per-App pattern

Worker is the model; Account, Home, Settings and Service copy it, and Holidays, an External App, follows it with a vendored `@poc/db`.

- **`db/`** sits outside `app/`, as the deployed migrator is its own Lambda. It holds `migrations/` (timestamp-prefixed, listed in `migrations/index.ts`, which a test checks against the folder), `seed.ts`, `types.ts` (generated by `npm run db:types`, never edited; `typecheck` fails if it drifts from the migrations), `values.ts` where it has checked columns (their unions; `country` instead maps to `@poc/ui/lib/countries`' `Country` through `local.ts`'s type generation, so the codes have one TypeScript home), `migrator.ts`, `local.ts` (the App's `LocalApp`) and `scripts.ts` (behind the App's `db:*` scripts).
- **`app/data/<name>.server.ts`** is a factory, such as `createWorkerData(db, user, publisher)`, returning the App's reads and writes, with a router context, `workerDataContext`. It keeps only `{ id, name, email }` from the User, as the Author, and selects only the columns the pages show.
- **Loaders read only through the factory**: the root sets it on the router context with `@poc/auth`'s `withUser`, and loaders call `context.get(workerDataContext)`, never seeing Kysely. Route tests give `createRoutesStub` a `RouterContextProvider` holding the factory on `testDb()`.
- **`app/lib/db.server.ts`** holds the process's one `Kysely`, made on first use from `Resource.<App>Database`.
- **`infra/<app>.ts`** calls `declareAppDatabase` from `infra/database.ts`: under `sst dev` only `<App>Database`, pointing at the local container; on deployed stages `<App>Cluster`, `<App>Database` as `<app>_app`, and `<App>Migrator`, invoked on every deploy. The App's server joins the stage's private network.

### Seeds

A seed's fixture rows are authored by `SYSTEM` at `2026-01-01T00:00:00Z`, and exported as `@poc/<app>/seed` for other Apps' Copies' seeds and tests. Account's rows live apart, in `seeded-accounts.ts`, because Account's seed imports Worker's and Worker's imports Account's rows: keeping them out of `seed.ts` breaks the cycle.

- **An owning App's reseed is a write by System** (`reseed`, from `@poc/events/server`). A missing seeded row is inserted at `version 1` and announces nothing, so a fresh database has an empty outbox. A seeded row that differs from the seed in a seeded field, or is Archived, is put back and un-Archived, with its `version` bumped, an Event in the outbox and a Change in the History, in the seed's transaction. Every other row is left exactly as it is, and the seed never lowers `version`.
- **A Copy's seed** (`seedCopy`) inserts missing rows at `version 1` and updates a row only when the seed's `version` is higher, so it never rolls back a Copy that Events have moved on.

## Vendored by an External App

`pack:poc` packs `@poc/db` for an External App with a database ([ADR 0026](../../docs/adr/0026-an-external-app-owns-an-aurora-cluster-in-the-platforms-private-subnets.md)). It ships `src` without the tests, and `compose.yaml`, which `@poc/db/local` starts the shared container from. `generateTypes` imports `@electric-sql/pglite`, `kysely-codegen` and `prettier`, which are this package's dev dependencies, so an App that vendors it lists them as its own.

## Things the code won't tell you

- **DynamoDB Local shares the Compose file** (ADR 0040), on port 8100 (`DYNAMODB_PORT`, `DYNAMODB_ENDPOINT`), so `up()` starts it and waits for it too. It's `@poc/assistant`'s, not an App's database: nothing here provisions or migrates it.
- **One container for every checkout.** The Compose project is named `poc`, so every worktree shares one container and volume.
- **An idle connection the server closes is dropped, not fatal.** `createDb` handles the pool's `error` event, since e2e drops its databases `WITH (FORCE)` under running servers.
- **Role steps on different databases at once can collide** in the shared catalogs ("tuple concurrently updated"), so `grantAppRole` retries.
