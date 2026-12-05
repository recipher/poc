# How should the data layer's tests run against Postgres?

Research for [#65](https://github.com/recipher/poc/issues/65), under the map [#62](https://github.com/recipher/poc/issues/62). Checked on 2026-12-05 against the PGlite and Kysely docs and published packages, the Testcontainers for Node docs, the Vitest docs, and the PostgreSQL 19 docs. Timings were measured on a developer Mac (Apple silicon, Docker 29.10.1, Node 24.22.1) and are indicative only.

Today every workspace runs `vitest run` (Vitest `^5.1.2`) from `npm test`, with no globalSetup. The map has already settled that locally there's **one Postgres container with a database and a role per App**, and that **e2e runs against real Postgres** in its own freshly migrated and seeded databases. Production code will use Kysely's `PostgresDialect` over `pg`.

## Answer

Use **the shared local Docker container**, with a **template database per App per test run**:

1. A Vitest `globalSetup` in each App that has data tests creates a uniquely named template database, for example `worker_test_<runid>_tpl`. It runs the App's migrations and seed into the template once, and then `provide`s the connection details.
2. Each test file, or each worker using `VITEST_POOL_ID`, runs `CREATE DATABASE … TEMPLATE …` to get its own copy. That took about 40 to 100 ms here. The file then connects through the same `PostgresDialect` and `pg` path that production uses.
3. Teardown drops the copies and the template.

This is the most faithful option: the same server binary, version, driver and type parsing as dev, e2e and (by major version) RDS. Parallel files are isolated because each has its own database. It adds no dependency. The cost is that `npm test` needs the Docker container running, which `npm run dev` and `npm run e2e` will need anyway. globalSetup should fail fast with a clear "start the database" message when the container isn't reachable.

- **PGlite** is the only option that keeps `npm test` free of Docker, and Kysely now ships a `PGliteDialect` built in. But it is single-connection and single-user, and it runs a different dialect and driver from production. For example, `count(*)` comes back as a `number` from PGlite but as a `string` from `pg`. Each instance also costs about 2 s and a few hundred MB to start. It's a reasonable choice only for fast pure-query unit tests, and isn't worth a second code path while Docker is already a given.
- **Testcontainers** gives the same fidelity as the shared container, plus self-contained lifecycle (good for a CI runner with Docker). It still needs Docker, adds a dependency, and starts a container per run (about 2 s once the image is cached). Per-file isolation would still need databases, or its `snapshot()`/`restoreSnapshot()` feature. With a container already settled for dev and e2e, it duplicates infrastructure. Revisit it if CI arrives without a provisioned Postgres service.

## Comparison

|                              | PGlite + `PGliteDialect`                                                                            | Testcontainers (`@testcontainers/postgresql`)                                             | Shared local container, database per run/file                                |
| ---------------------------- | --------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Server                       | Postgres 19.0 compiled to 32-bit WASM, single-user mode [1][2]                                      | Real Postgres, any image tag [4]                                                          | Real Postgres, the same image as dev and e2e                                 |
| Driver / dialect             | Kysely `PGliteDialect` over `@electric-sql/pglite`, not `pg` [3]                                    | `PostgresDialect` over `pg`, as in production                                             | `PostgresDialect` over `pg`, as in production                                |
| Connections                  | One. `supportsMultipleConnections` is `false` and the migration lock is a no-op [3]                 | Many                                                                                      | Many                                                                         |
| Type parsing                 | PGlite's own parsers: `count(*)` was a `number` [measured]                                          | `pg`: `int8` is a `string` [8]                                                            | `pg`: `int8` is a `string` [8]                                               |
| Cold start                   | about 5 s for the first instance in a process (WASM compile), about 1.9 s for later ones [measured] | about 2 s for a container to accept queries, plus an image pull the first time [measured] | 0: already running                                                           |
| Fresh migrated + seeded DB   | `clone()` about 0.3 s, or `loadDataDir` from a dump about 0.6 s [1][measured]                       | `restoreSnapshot()` [4], or `CREATE DATABASE … TEMPLATE`                                  | `CREATE DATABASE … TEMPLATE` about 40 to 100 ms [7][measured]                |
| Memory                       | about 930 MB RSS for four instances in one process [measured]                                       | One container per run                                                                     | One shared container                                                         |
| `npm test` needs Docker?     | No                                                                                                  | Yes [5]                                                                                   | Yes                                                                          |
| Isolation between test files | Natural: each file (worker) makes its own instance in memory                                        | One container per globalSetup; files then need a database each, or must run serially      | A database per file (or per `VITEST_POOL_ID`) cloned from a per-run template |
| New dependencies             | `@electric-sql/pglite` (0.6.1, README badge "status: alpha") [2]                                    | `@testcontainers/postgresql` (12.2.2), plus Ryuk [4][6]                                   | None beyond `pg`, which production needs anyway                              |

## Findings

### PGlite

- PGlite is "a WASM Postgres build packaged into a TypeScript client library" that runs in Node "with no need to install any other dependencies". Because Emscripten can't fork, it runs Postgres's single-user mode. Its README lists a single limitation: "PGlite is single user/connection" [2]. The docs say the same: "PGlite only has a single exclusive connection to the database" [1].
- `@electric-sql/pglite@0.6.1` (published 2026-11-27) reports `PostgreSQL 19.0 (PGlite 0.6.1) on wasm32-unknown-emscripten … 32-bit` from `select version()` [measured]. That's the same major version as the current PostgreSQL docs [7], so SQL features match. The architecture, the single connection and the build differ. The README still carries a "status: alpha" badge [2].
- **Kysely has a built-in dialect.** `PGliteDialect` has been exported from `kysely` itself since 0.29.0 (latest 0.29.9) [1][3]. The older community packages (`kysely-pglite-dialect`, `kysely-pglite`) aren't needed. From the published source [3]:
  - `PGliteAdapter.supportsMultipleConnections` is `false`. `acquireMigrationLock` does nothing: "PGlite only has one connection that's reserved by the migration system".
  - Kysely transactions map onto `pglite.transaction()`, PGlite's exclusive transaction, which locks the instance. Savepoints are supported. `streamQuery` throws "Streaming is not supported by PGlite."
  - `db.destroy()` closes the PGlite instance.
- **Fidelity gaps that matter to us:**
  - **A different driver.** Production uses `PostgresDialect` over `pg`. Tests on PGlite never exercise the `pg` pool, connection strings, roles or SSL. Result types differ too. In the measurement, `select count(*)` returned `{ count: 200 }` (a `number`) from PGlite. `pg` returns `int8` as a string, "because if you have a _huge_ number it will overflow" [8]. Code that is right for one can be wrong for the other, unless both are configured with the same parsers (PGlite has a `parsers` option [1]; `pg` has `types.setTypeParser` [8]).
  - **One connection.** Nothing that depends on concurrency can be tested: locking, isolation levels, a pool running out, or migrations racing on deploy.
  - **No roles or per-App databases in the sense the map means.** `CREATE DATABASE` succeeds inside PGlite [measured], but the connection stays on its one database.
- **Speed.** The first `new PGlite()` in a process took about 5 s (compiling the WASM). Later ones took about 1.9 s. Creating a table, an index and 200 inserts through Kysely took about 0.2 s. `pg.clone()` took about 0.3 s, `dumpDataDir()` about 0.2 s (a 40 MB tarball), and starting from `loadDataDir` about 0.6 s. Four instances in one process came to about 930 MB RSS [measured]. The docs describe `clone()` for exactly this use: "a series of operations, like unit or integration test, need to be run on the same database" [1]. With Vitest's default `forks` pool, each worker process pays the WASM compile once.
- **Isolation** is easy: an instance per file, or a migrated and seeded dump made in globalSetup (with `provide`) and loaded per file with `loadDataDir`. The docs warn that a dump "is only designed for importing back into PGlite" [1].

### Testcontainers for Node

- `@testcontainers/postgresql` (12.2.2) provides `new PostgreSqlContainer(image).start()` with `getConnectionUri()`, `withDatabase`, `withUsername` and so on [4].
- `snapshot()` and `restoreSnapshot()` reset the database's state between tests. All client connections must be closed first. "You should never pass the "postgres" system database as the container database name if you want to use snapshots", because the snapshot drops the connected database and works through the system database [4].
- It needs a Docker-compatible runtime: Docker "works out of the box". Podman, Colima and Rancher Desktop need `DOCKER_HOST` and have known issues [5].
- `.withReuse()` reuses a running container with the same configuration. `TESTCONTAINERS_REUSE_ENABLE` turns that off, and it is on when unset. Ryuk cleans containers up if the process dies [6].
- Started from a Vitest `globalSetup`, one container serves a whole run. Parallel files would still need a database each (the same template technique as below) or `fileParallelism: false` [9]. Measured: a `postgres:19` container accepted queries about 2 s after `docker run` [measured].
- What it buys over the shared container: no external state, and no "is the database up?" step for a CI runner. What it costs: a dependency, a container per App per run (`npm test` runs each workspace's Vitest in turn), and a second way to provision Postgres alongside the `@poc/db` Docker config the map already calls for.

### The shared local container, with a database per run

- PostgreSQL's `CREATE DATABASE name TEMPLATE tpl` clones a database. "No other sessions can be connected to the template database while it is being copied. `CREATE DATABASE` will fail if any other connection exists when it starts." The default `WAL_LOG` strategy "is the most efficient strategy in cases where the template database is small" [7]. So globalSetup must close its connection to the template after migrating and seeding it.
- Measured against `postgres:19` with a 200-row seeded table: `CREATE DATABASE … TEMPLATE` took 96 ms the first time and 43 ms the second. With `STRATEGY file_copy` it took 287 ms. `DROP DATABASE` took 32 ms [measured].
- Vitest wiring:
  - `globalSetup` "is called before the test workers are created and only if there is at least one test queued". It runs in a separate scope, so it hands values to tests through `project.provide(key, value)` (serializable only), and tests read them with `inject` [9]. Teardown runs after all files. In watch mode teardown runs only "before the process is exited", and `project.onTestsRerun` can reset state before a rerun [9].
  - Test files run in parallel workers by default, each file "in its own isolated environment". Tests within a file run sequentially by default. `fileParallelism: false` serialises files "when files share an external resource, such as a database" [10].
  - `process.env.VITEST_POOL_ID` tells workers apart [11]. Since Vitest 5.0 it runs from 1 to the worker count [12]. That supports either a database per worker (fewer `CREATE DATABASE` calls, but tests must clean up after themselves) or a database per file (one more clone, about 50 ms, but no shared state at all). For read-only tests over a fixed seed (the map's scope), a database per worker is enough. Writes, later, argue for one per file.
- **Naming and roles.** A run-unique name (for example `worker_test_<pid>_<time>`) keeps concurrent runs, such as two worktrees or `npm test` during `npm run e2e`, apart. The test databases should belong to the App's role, so tests also prove the per-App role's permissions. Tests should never touch the App's dev database or the e2e databases.
- **Needs Docker.** `npm test` then fails without the container. A clear failure from globalSetup ("Postgres isn't reachable at …: start it with …") keeps that cheap. Packages without data tests (`chrome`, `frame`, `ui`, …) don't get the globalSetup, so their tests never need Docker. Within an App, data tests can sit in a Vitest project of their own, so DOM-only tests still run without Docker.
- Faithfulness: identical to dev and e2e, and the same major version as RDS if the image tag is pinned to RDS's engine version.

## Sources

1. PGlite docs: overview <https://pglite.dev/docs/>, API (`clone`, `dumpDataDir`, `loadDataDir`, `parsers`) <https://pglite.dev/docs/api>, ORM support (Kysely) <https://pglite.dev/docs/orm-support>
2. `@electric-sql/pglite@0.6.1` README and package from npm (also <https://github.com/electric-sql/pglite>)
3. `kysely@0.29.9` from npm: `dist/dialect/pglite/pglite-driver.js`, `pglite-adapter.js`, `pglite-dialect-config.d.ts`, and the Kysely getting-started guide <https://kysely.dev/docs/getting-started>
4. Testcontainers for Node, PostgreSQL module <https://node.testcontainers.org/modules/postgresql/>
5. Testcontainers for Node, supported container runtimes <https://node.testcontainers.org/supported-container-runtimes/>
6. Testcontainers for Node, containers (reuse, Ryuk) <https://node.testcontainers.org/features/containers/>
7. PostgreSQL 19 docs, `CREATE DATABASE` <https://www.postgresql.org/docs/current/sql-createdatabase.html>
8. `pg-types` README (int8 returned as string), via npm; node-postgres types <https://node-postgres.com/features/types>
9. Vitest `globalSetup` <https://vitest.dev/config/globalsetup>
10. Vitest parallelism <https://vitest.dev/guide/parallelism>
11. Vitest `setupFiles` (`VITEST_POOL_ID`) <https://vitest.dev/config/setupfiles.html>
12. Vitest migration guide (5.0 renumbers pool and worker ids) <https://vitest.dev/guide/migration/>

"[measured]" marks a figure measured locally for this note, with throwaway scripts outside the repo: PGlite 0.6.1 and Kysely 0.29.9 in Node 24.22.1, and `postgres:19` in Docker 29.10.1.
