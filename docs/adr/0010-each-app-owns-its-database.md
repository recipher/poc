# Each App owns its database

Worker, Account and Home each get a Postgres database of their own, which only that **App** reads or writes. There's no shared database and no reading across Apps: Home doesn't query Worker's or Account's tables. An App that shows another App's records keeps a **Copy** of them, kept up to date by the owning App's **Events** ([0014](./0014-apps-share-data-by-events-into-copies.md)).

Each App owns its schema, its migrations, its seed and its roles, in a `db/` folder of its own, and connects as its own `<app>_app` role, which reads and writes but never deletes a record. The pieces they share (the connection, the migrate and seed runners, the local container and the test harness) live in `@poc/db`, which knows nothing about any App's tables. Locally the databases share one Docker container; on deployed stages each App gets its own cluster.

This keeps Apps separately deployable, as they already are separately framed ([ADR 0001](./0001-compose-apps-with-cross-origin-iframes.md)): an App's migration can't break another App, and its schema can change without coordinating a release.

## Considered Options

- **One database with a schema per App**: one cluster to pay for and back up, and cross-App queries become possible. But they would also become tempting, coupling Apps' deploys to each other's schemas, and a migration or a runaway query in one App could hurt the others.
- **Home reads Worker's and Account's databases directly**: its figures would always be current, but Home would depend on two other Apps' schemas and credentials, and break when either changes.
- **A shared data service the Apps call**: one place for every read, but it puts another deployable between each App and its own data, for no need the Apps have yet.
