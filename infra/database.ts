// Each App's own Postgres database (ADR 0010). Under `sst dev`, they live in
// the one local Docker container from `@poc/db`; the deployed stages' come
// later.

import { appConnection } from "@poc/db/local/constants";

/**
 * Under `sst dev`: brings the local container up, provisions each App's
 * roles and database, then migrates and seeds them, through the root `db:*`
 * scripts, which fan out to every App. The container keeps running after
 * `sst dev` exits, for tests, Isolation and e2e.
 */
if ($dev) {
  new sst.x.DevCommand("Databases", {
    dev: {
      autostart: true,
      command: "npm run db:up && npm run db:migrate && npm run db:seed",
      title: "Databases",
    },
  });
}

/**
 * An App's link to its database, `<App>Database`, as its read-only
 * `<app>_app` role: `{ host, port, database, user, password }`, what
 * `createDb` takes. Under `sst dev`, the local container's, from the same
 * constants the `db:*` scripts use, so the personal stage's links (which
 * Isolation reads through `sst shell`) hold the local values. None yet on
 * deployed stages.
 */
export function databaseLink(app: "worker" | "account" | "home") {
  if (!$dev) return undefined;
  const name = `${app[0].toUpperCase()}${app.slice(1)}Database`;
  return new sst.Linkable(name, { properties: { ...appConnection(app) } });
}
