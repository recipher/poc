# @poc/db

Each App’s own Postgres database ([ADR 0010](../../docs/adr/0010-each-app-owns-its-database.md)), reached through Kysely and the `pg` driver: connection, migrate and seed runners, deployed migrator, local container and test harness. Running it locally is in [docs/development/databases.md](../../docs/development/databases.md).

## Entry points

`package.json`’s `exports` lists them; each export is documented where it’s defined.

- **`@poc/db`**: server and `db/` code. `createDb` maps camelCase to snake_case and returns `date` columns as `'YYYY-MM-DD'` strings (`timestamptz` stays a `Date`).
- **`@poc/db/paging`**: browser-safe paging helpers with no imports, keeping `pg` out of client bundles. `pageOf` and `sizeOf` accept only plain decimal digits.
- **`@poc/db/local`** and **`@poc/db/local/constants`**: for `db:*` scripts, e2e and `infra/`. The constants import nothing at runtime so `infra/` can build dev links and `<app>_app` roles from them.
- **`@poc/db/migrator`** and **`@poc/db/testing`**: the deployed migrator and test harness (below).

## Migrations

Migrations run automatically on every deploy, before the App’s new server, so **each must stay backwards-compatible with the code one deploy behind: expand now, contract in a later deploy** ([ADR 0012](../../docs/adr/0012-migrations-run-on-deploy-and-stay-backwards-compatible.md)).

- **Never edit an applied migration.** Add a new one, and regenerate the types (`npm run db:types`).
- **Migrations import no app code**, so a `CHECK` lists its values as literals even where TypeScript has a union for them.

## The migrator

On deployed stages, each App’s `<App>Migrator` Lambda (`migratorHandler`, exported from `db/migrator.ts`) runs on every deploy before the App’s server updates. It connects as the cluster’s master user, waiting up to 60 s for a paused cluster to resume, runs `migrate`, then `runSeed` only if `SEED` is set (infra sets `SEED` only off production). A migration or seed error fails the deploy, and a failed migration seeds nothing. It returns the latest migration’s name, passed to the App’s server as `<APP>_DATABASE_MIGRATION`.

- **`@poc/db` doesn’t depend on `sst`**: the App passes its links in so they type-check against its `Resource`. Because `<App>Cluster` exists only on deployed stages (missing from `sst dev`’s `sst-env.d.ts`), each App declares it in `db/cluster-link.d.ts`.
- **Publishing after the seed**: an App that publishes Events passes `publish` (linking the Bus) to send what a reseed announced. A failure is logged and doesn’t fail the deploy: Events wait in the outbox for the sweep. Locally, `db:seed` never publishes; Events wait for the next write’s drain or the sweep.
- **Draining after migrations**: an App that writes FGA tuples passes `drain`, seeding or not, so backfill or seed tuples are written ([ADR 0034](../../docs/adr/0034-each-app-writes-its-records-tuples-from-an-outbox-by-their-current-state.md)). A failure is logged and doesn’t fail the deploy: rows wait for the sweep. Locally, a `LocalApp`’s `drain` runs on `db:migrate`, `db:seed` and `recreateDatabase` (where a failure throws); the test harness’s templates never drain.

## Roles

- **The owner** migrates and seeds: locally `<app>` (password `<app>`, created with `CREATEROLE`); on Aurora the master user.
- **`<app>_app`** is what the App connects as. **It reads and writes but never deletes a record: no App does.** The role step (run first on every migrate path) creates it or resets its password and grants `SELECT`, `INSERT` and `UPDATE` on the owner’s tables, current and future. The only exceptions (`deletable` and `addOnly` in `src/migrate.ts`) are `DELETE` on outboxes and no `UPDATE` on append-only tables (History [ADR 0018](../../docs/adr/0018-each-app-keeps-an-insert-only-history-written-in-the-writes-transaction.md), `tool_keys` [ADR 0094](../../docs/adr/0094-an-action-is-proposed-by-its-app-held-by-the-shell-and-done-once-on-the-users-confirm.md), and Files’ evidence [ADR 0114](../../docs/adr/0114-every-download-is-recorded-apart-from-history-or-refused-and-cloudtrail-watches-the-bucket.md)); `migrate` reapplies exceptions after migrations in case one just created those tables. Locally its password is `<app>_app`.
- **A delete role** (such as Service’s `service_retention`) is for a job that deletes what the App never does. Listed in `LocalApp` and the migrator, `grantDeleteRole` grants only the listed `DELETE`, `INSERT`, and column-scoped `SELECT`/`UPDATE` (Postgres requires `SELECT` on any column a `DELETE` filters on). Locally its password is its name; on deployed stages it comes from its own link.
- **Always run the role step as the same role**: the creator holds `ADMIN` on `<app>_app`, needed to change its password later.

## The test harness

An App’s Vitest project points `globalSetup` at `databaseSetup({ app, migrations, seed })`. It starts the container (failing immediately if Docker isn’t running), drops test databases over an hour old, and builds a migrated, seeded template for the run. Each test file calls `testDb()` at top level to copy that template via `CREATE DATABASE … TEMPLATE` as `<app>_app` (or `{ owner: true }` / `{ role }`) and register its own `afterAll` pool teardown. It works under jsdom too, so route tests use it directly. Under root `npm test`, each project provides its own `pocTestDatabase`, keeping templates isolated per App.

**Why not PGlite**: it allows only one connection (no concurrency tests), differs from production’s `pg` driver, and is heavy per file. `generateTypes` still uses it so type generation runs without Docker.

## The per-App pattern

Worker is the model; the other Platform Apps copy it, and External Apps with a database follow it with a vendored `@poc/db`.

- **`db/`** sits outside `app/` because the deployed migrator is its own Lambda. It holds `migrations/` (listed in `migrations/index.ts`, checked against the folder by a test), `seed.ts`, generated `types.ts` (never hand-edited; `typecheck` fails on drift), `values.ts` for checked unions (`country` maps to `@poc/ui/lib/countries`’ `Country`), `migrator.ts`, `local.ts` and `scripts.ts`.
- **`app/data/<name>.server.ts`** is a factory returning the App’s reads and writes, attached to the router context via `@poc/auth`’s `withUser`. Loaders read only through the factory, never Kysely directly.
- **`app/lib/db.server.ts`** holds the process’s single `Kysely` instance, created lazily from `Resource.<App>Database`.
- **`infra/<app>.ts`** calls `declareAppDatabase` (`infra/database.ts`): under `sst dev` only `<App>Database`; on deployed stages `<App>Cluster`, `<App>Database` as `<app>_app`, and `<App>Migrator`, with the App’s server joining the stage’s private network.

### Seeds

Fixture rows are authored by `SYSTEM` at `2026-01-01T00:00:00Z` and exported as `@poc/<app>/seed` for other Apps’ Copies and tests. Account’s rows live in `seeded-accounts.ts` to break the circular seed import between Account and Worker.

- **An owning App’s reseed** (`reseed`, from `@poc/events/server`) inserts missing seeded rows at `version 1` without announcing (keeping a fresh database’s outbox empty), and restores modified or Archived seeded rows as a System write with bumped `version`, Event and History Change in the seed’s transaction. Unseeded rows are untouched, and `version` is never lowered.
- **A Copy’s seed** (`seedCopy`) inserts missing rows at `version 1` and updates only when the seed’s `version` is higher, so it never rolls back a Copy that Events have moved on.

## Vendored by an External App

`pack:poc` packs `@poc/db` for External Apps with a database ([ADR 0026](../../docs/adr/0026-an-external-app-owns-an-aurora-cluster-in-the-platforms-private-subnets.md)), shipping `src/` without tests plus `compose.yaml`. Because `generateTypes` imports `@electric-sql/pglite`, `kysely-codegen` and `prettier` (this package’s dev dependencies), an External App that vendors it lists them as its own.

## Things the code won’t tell you

- **DynamoDB Local shares the Compose file** (ADR 0040), on port 8100 (`DYNAMODB_PORT`, `DYNAMODB_ENDPOINT`), so `up()` starts and waits for it too. It belongs to `@poc/assistant` and `@poc/gateway`: nothing here provisions or migrates it.
- **One container for every checkout.** The Compose project is named `poc`, so every worktree shares one container and volume.
- **An idle connection the server closes is dropped, not fatal.** `createDb` handles the pool’s `error` event, since e2e drops its databases `WITH (FORCE)` under running servers.
- **Role steps on different databases at once can collide** in Postgres’s shared catalogs (“tuple concurrently updated”), so `grantAppRole` retries.
