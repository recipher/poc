# @poc/db

Each App's own Postgres database ([ADR 0010](../../docs/adr/0010-each-app-owns-its-database.md)), reached through Kysely and the `pg` driver: the connection, the migrate and seed runners, the local container and its scripts, and the test harness. Running it locally is in [docs/development.md](../../docs/development.md#databases).

## Exports

- **`@poc/db`**, for the Apps:
  - `createDb<DB>(connection, { max, connectionTimeoutMillis })`: a `Kysely<DB>` over a `pg.Pool` (`max` defaults to 3). `connection` is `{ host, port, database, user, password, ssl }`, the shape of an `<App>Database` link; `ssl` (verified TLS) is on for deployed clusters and off locally. It maps camelCase in TypeScript to snake_case in the database, returns `date` columns as `'YYYY-MM-DD'` strings (`timestamptz` stays a `Date`), and waits 20 s for a connection by default. When nothing answers on `localhost`, its error says to run `npm run db:up`.
  - `contains(query)`: the `ILIKE` pattern for a case-insensitive substring match, with `\`, `%` and `_` escaped, or `undefined` for a blank query, so the caller adds no condition.
  - The paging helpers, for a list shown a page at a time (offset and limit, numbered pages): `pageSize` (10), `maxPageSize` (100), `pageOf(value)`, the page in a query value such as `?page=` (1 unless it's an integer of 1 or more, in plain decimal digits), `sizeOf(value)`, the page size in a query value such as `?size=` (`pageSize` unless it's an integer of 1 or more, in plain decimal digits, and at most `maxPageSize`), `pagesOf(total, size)`, how many pages `total` rows fill (at least 1), `shownPage(page, pages)`, the page a list shows when asked for `page` of `pages` (the first for one before it, the last for one past the end), and `offsetOf(page, size)`. They import nothing, so an App's browser code takes them from **`@poc/db/paging`**, which keeps `pg` out of its bundle.
  - `Author`, `{ id, name, email }`, and `SYSTEM`, the Author of seeded rows.
  - `Result<T, Failure>`: what a data factory's write returns, `{ ok: true, value }` or `{ ok: false, failure }` for an expected failure such as `notFound`. Anything unexpected throws.
  - `newId()`: a new record's id, a ULID (monotonic within the process), as every `id` column's check requires.
  - `migrate(db, { app, appPassword, migrations, direction, deleteRoles })`: the role step, then Kysely's `Migrator` over the App's static index, then each delete role's step ([Roles](#roles)). Throws the migration's error; returns `{ migration }`, the latest applied. `grantAppRole` is the role step alone, and `appRole(app)` is `<app>_app`. `grantDeleteRole(db, deleteRole, password)` is a delete role's step alone, and `DeleteRole` is `{ role, table, columns }`.
  - `runSeed(db, seed)`: runs a `Seed<DB>` in one transaction.
- **`@poc/db/local`**, for the `db:*` scripts and e2e: the container (`up`, `down`), `provision(app)`, `recreateDatabase(local, database)`, `generateTypes`, and `runScript(local, argv)`, the one CLI behind every App's `db:*` scripts.
- **`@poc/db/local/constants`**: the port (5433), the committed local credentials and `ownerConnection` / `appConnection` / `roleConnection` (a delete role's) / `superuserConnection`, and `appRole` again. It imports nothing at run time, so `infra/` builds the dev links from it and takes `appRole` from it for the deployed `<App>Database`'s user.
- **`@poc/db/migrator`**: `migratorHandler({ app, migrations, seed, connection, publish })`, the deployed migrator's Lambda handler ([below](#the-migrator)), and its `ClusterConnection` and `MigratorConnection` types.
- **`@poc/db/testing`**: `databaseSetup(local)`, a Vitest globalSetup, and `testDb<DB>({ owner, role })`.

## The migrator

On deployed stages, each App's `<App>Migrator` Lambda runs on every deploy, before the App's server updates ([ADR 0012](../../docs/adr/0012-migrations-run-on-deploy-and-stay-backwards-compatible.md)). Its handler is `migratorHandler({ app, migrations, seed, connection, publish })`, exported as `handler` from the App's `db/migrator.ts`. `connection` returns two links, and the handler calls it on each invocation:

- `cluster`, `<App>Cluster`, the Aurora cluster's master user (`host`, `port`, `database`, `username`, `password`), which it connects as (one connection, waiting up to 60 s for a paused cluster to resume);
- `database`, `<App>Database`, for `<app>_app`'s password, which the role step sets, and whether to use TLS;
- `deleteRoles`, for an App with delete roles (`migratorHandler({ deleteRoles })`), each one's link, such as `ServiceRetentionDatabase`, for the password it gets, matched by its `user`.

`@poc/db` doesn't depend on `sst`: the App reads its links, `() => ({ cluster: Resource.WorkerCluster, database: Resource.WorkerDatabase })`, so they're type-checked against its `Resource`. `<App>Cluster` exists only on deployed stages, so `sst dev`'s `sst-env.d.ts` lacks it, and each App declares it in `db/cluster-link.d.ts`, matching SST's generated type.

It runs `migrate` (role step first), then, only if `SEED` is set, `runSeed`. A migration or seed error throws, which fails the deploy, and a failed migration seeds nothing. It closes its pool and returns `{ migration }`, the latest migration's name, which infra hands the App's server as `<APP>_DATABASE_MIGRATION`. It never looks at the stage: infra sets `SEED` only off production. The infra is in each App's own module (`infra/worker.ts`, `infra/account.ts`, `infra/home.ts`, `infra/settings.ts`, `infra/service.ts`), with what they share in `infra/database.ts`.

**Publishing after the seed.** An App that publishes Events (Account, Worker) gives it `publish: (db) => drainOutbox(db, publisher)`, with the App's one EventBridge publisher (`app/lib/publisher.server.ts`), so its migrator links the Bus too (`declareAppDatabase(app, network, { bus })`). Once the seed commits, the handler awaits `publish`, which sends what the reseed announced ([below](#the-per-app-pattern)). A failed publish is logged and doesn't fail the deploy: the Events wait in the outbox for the App's sweep. Home publishes nothing, so its migrator has no `publish` and no Bus. Locally, `db:seed` never publishes, so a local reseed's Events wait in the outbox for the next write's drain or the sweep.

## Roles

- **The owner** migrates and seeds: locally the `worker` role (password `worker`), which provisioning creates with `CREATEROLE`; on Aurora the master user.
- **`<app>_app`** is what the App connects as. It reads and writes but never deletes a record: no App does. The role step, which every path that migrates runs first, creates it or resets its password, grants `CONNECT` and `USAGE` on `public`, sets default privileges so it can `SELECT`, `INSERT` and `UPDATE` tables the owner creates later, and grants the same on today's. Never `DELETE`, except on the App's `outbox` if it has one (`@poc/events`), whose drain deletes the Events it published; and never `UPDATE` the App's `history` if it has one (`@poc/history`), which is insert-only ([ADR 0018](../../docs/adr/0018-each-app-keeps-an-insert-only-history-written-in-the-writes-transaction.md)). The role step makes both exceptions, and `migrate` makes them again after the migrations, in case one just created either table. Locally its password is `worker_app`.

- **A delete role**, such as Service's `service_retention`, is for a job that deletes what the App never does (Page views past retention, ADR 0037). An App lists its `DeleteRole`s, `{ role, table, columns }`, in its `LocalApp` (`deleteRoles`) and its migrator. After the migrations, every path that migrates runs its step, `grantDeleteRole`: it creates the role or resets its password, grants `CONNECT` and `USAGE` on `public`, revokes everything else it holds, and grants `DELETE` on `table` and `SELECT` on `columns` only, since Postgres lets a role filter a delete only on columns it may read. Nothing on `table` until a migration creates it. Locally its password is its name; on deployed stages it's its own link's (`declareAppDatabase(app, network, { deleteRoles })`), which the migrator sets. `testDb({ role })` connects as it.

Always run the role step as the same role. The role that creates `<app>_app` holds `ADMIN` on it, which it needs to change the password later.

## The test harness

An App's single Vitest project points `globalSetup` at `databaseSetup({ app, migrations, seed })`. It brings the container up (failing at once if Docker isn't running), drops test databases left by runs over an hour old, and builds a migrated, seeded template for this run. Each test file then gets its own copy from `testDb()`, made with `CREATE DATABASE … TEMPLATE` and connected as `<app>_app`; `testDb({ owner: true })` connects to the same copy as the owner, to change rows or run the role step. Call it at the top level of the file, where it registers its own `afterAll` to close the pool. Teardown drops the run's copies and template.

It works under jsdom too, so route tests use it directly.

**Why not PGlite**: it allows one connection, so nothing about concurrency can be tested; it's a different driver from production's `pg`; and an instance per file is slow and heavy on memory. `generateTypes` still uses it, since it only needs the schema and must run without Docker.

## The per-App pattern

Worker is the model; Account, Home, Settings and Service copy it.

- **`db/`**, outside `app/`, as the deployed migrator is its own Lambda:
  - `migrations/`: timestamp-prefixed TypeScript files, each exporting `up` and `down` on `Kysely<any>`, listed in `migrations/index.ts`. A test checks the index matches the folder.
  - `seed.ts`: the App's seed, its fixture rows authored by `SYSTEM` at `2026-01-01T00:00:00Z`, exported to the other Apps as `@poc/<app>/seed` for their Copies' seeds and tests. Account's fixture rows, the only copy, live apart in `seeded-accounts.ts`, which is what `@poc/account/seed` exports: Account's `seed.ts` imports Worker's seed for its Copy of Workers, and Worker's seed imports Account's rows for its Copy of Accounts and its Workers' `accountId`, so keeping the rows out of `seed.ts` breaks the import cycle. Elsewhere `seed.ts` holds the rows itself.
    - **An owning App's reseed is a write by System** (Account's and Worker's, through `reseed` from `@poc/events/server`). A missing seeded row is inserted at `version 1` and announces nothing, so a fresh database, such as a test template or e2e's, has an empty outbox. A seeded row changes only when one of its seeded fields differs from the seed, or it's Archived (`version`, `archived` and the audit columns don't count otherwise): it's put back to the seed and un-Archived, its `version` bumped, `updated_*` set to now and System and `created_*` restored, and an Event added to the outbox in the seed's transaction, `restored` if the reseed only un-Archived it, `changed` otherwise. Each Change by System also goes in the owning App's History, in the same transaction ([ADR 0018](../../docs/adr/0018-each-app-keeps-an-insert-only-history-written-in-the-writes-transaction.md)): `added` for an inserted row, so every seeded record's History starts with one, and `edited` (or `restored`) with only the fields put back. Every other row is left exactly as it is, audit columns included, and the seed never lowers `version`. Its tests check each case and the outbox.
    - **A Copy's seed** (Worker's Copy of Accounts, Account's Copy of Workers, Home's Copies) inserts missing rows at `version 1` and updates a row only when the seed's `version` is higher, so it never rolls back a Copy that Events have moved on, through `seedCopy` from `@poc/events/server`.
  - `types.ts`: generated by `npm run db:types`, never edited. `typecheck` fails if it drifts from the migrations.
  - `values.ts`: the unions for checked columns, such as `WorkerStatus`. The exception is `country`, which maps to `Country` from `@poc/ui/lib/countries`, so the 249 codes have one TypeScript home shared by the flags and both Apps. Each migration's `CHECK` still lists the codes as literals, since migrations import no app code (ADR 0012).
  - `migrator.ts`: `export const handler = migratorHandler({ app, migrations, seed, connection })`, the deployed migrator, with `cluster-link.d.ts` declaring `<App>Cluster`'s link.
  - `local.ts`: the App's `LocalApp`, used by `scripts.ts` (`node db/scripts.ts <command>`, behind the App's `db:*` scripts) and `vitest.global-setup.ts`.
- **`app/data/<name>.server.ts`**: a factory, `createWorkerData(db, user, publisher)`, returning the App's reads and writes (`WorkerData`), with a router context, `workerDataContext`. It keeps only `{ id, name, email }` from the User, as the Author, selects only the columns the pages show, and its row types are `Pick`s of the generated `Selectable` rows. An App that publishes Events also gives it a `Publisher` (see `@poc/events`).
- **`app/lib/db.server.ts`**: the process's one `Kysely`, made on first use from `Resource.<App>Database`.
- **`app/root.tsx`**: right after `auth.middleware`, `withUser` from `@poc/auth/react-router.server` sets the factory's result, built with the User, on the context (skipping `/auth/*`, which has no User). Loaders call `context.get(workerDataContext)` and never see Kysely. Route tests give `createRoutesStub` a `RouterContextProvider` holding the factory on `testDb()`.
- **`infra/<app>.ts`**, the App's own infra module: `declareAppDatabase(app, network)` from `infra/database.ts` declares, from that module, under `sst dev` only `<App>Database`, to the local container; on deployed stages `<App>Cluster`, `<App>Database` as `<app>_app` with a `RandomPassword`, `<App>Migrator` and its invocation on every deploy. It returns `{ database, migration }`. The App's `sst.aws.React` joins the stage's private network (`network` from `infra/vpc.ts`), links `database`, takes `migration` as `<APP>_DATABASE_MIGRATION`, sets `server.timeout: "30 seconds"` and `transform.server: withRdsCertificates`. The shared settings, including the minimum capacity to raise for production, are in `infra/database.ts`; `DatabaseApp` and the dev link's properties, `localDatabase(app)`, are in `infra/local-database.ts`, free of SST's globals, so its test and e2e's stand-in links use it too.

## Vendored by an External App

`pack:poc` packs `@poc/db` for an External App with a database, such as Holidays ([ADR 0026](../../docs/adr/0026-an-external-app-owns-an-aurora-cluster-in-the-platforms-private-subnets.md)). Its `files` list ships `src` without the tests, and `compose.yaml`, which `@poc/db/local` starts the shared `poc` container from. `generateTypes` imports `@electric-sql/pglite`, `kysely-codegen` and `prettier`, which are this package's dev dependencies, so an App that vendors it lists them as its own.

## Things the code won't tell you

- **Never edit an applied migration.** Add a new one, and regenerate the types.
- **One container for every checkout.** The Compose project is named `poc`, so every worktree shares one container and volume.
- **An idle connection the server closes is dropped, not fatal.** `createDb` handles the pool's `error` event, since e2e drops its databases `WITH (FORCE)` under running servers.
- **Role steps on different databases at once can collide** in the shared catalogs ("tuple concurrently updated"), so `grantAppRole` retries.
