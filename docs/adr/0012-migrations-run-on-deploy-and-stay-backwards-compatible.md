# Migrations run on deploy and stay backwards-compatible

Every `sst deploy` runs each App's migrations before the App's new server goes live. A migrator Lambda per App (`<App>Migrator`), inside the stage's VPC ([ADR 0011](./0011-aurora-serverless-over-pg-in-a-vpc-with-docker-locally.md)), is invoked synchronously on every deploy. As the cluster's master user it runs the role step, then every pending migration, then, off production, the seed. It returns the latest migration's name, which the App's server takes as an environment variable, so the server waits for the migrator and updates only when its schema changes.

Only forward migrations run on deploy. A failed migration rolls back its batch and fails the deploy, and the old server keeps serving; the next deploy tries again, so recovering is fixing the migration and deploying.

Because the migrator runs before the new server, the old server runs against the new schema for a while. So **every migration is an expand step**: it adds what the new code needs and leaves what the old code reads. Anything destructive (dropping or renaming a column or table, tightening a constraint the old code would break) waits for a later contract step, deployed once no running code uses the old shape. And a migration, once merged, is never edited: one already applied on a stage won't run again there.

## Considered Options

- **A script that runs migrations around `sst deploy`, through `sst tunnel`**: before the deploy, a first deploy has no database yet; after it, the new code is already serving. Every person who deploys would also need the tunnel set up.
- **Migrating from the App's server at start-up**: every cold start would contend for the migration lock, and a failure would surface as a broken page, not a failed deploy.
- **Down migrations on deploy, to roll back with the code**: they risk losing data on the one path that can't be checked first. Locally, `db:migrate:down` still steps back while a migration is being written.

## Consequences

- A broken migration is visible at deploy time and harmless to the running App.
- Renames and drops take two deploys.
- Off production, every deploy puts the seed's rows back to the seed's values. Production is never seeded: only infra decides, by setting `SEED` on the migrator off production.
