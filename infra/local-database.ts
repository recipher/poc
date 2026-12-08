// An App's `<App>Database` link properties under `sst dev`. Free of SST's
// globals, so its test and e2e's stand-in links can import it.

import { appConnection, roleConnection } from "@poc/db/local/constants";

/** The Apps with a database of their own. */
export type DatabaseApp =
  "worker" | "account" | "home" | "settings" | "service";

/**
 * An App's `<App>Database` properties under `sst dev`: its `<app>_app` role
 * on the local container, from the same constants the `db:*` scripts use,
 * so the personal stage's links (which Isolation reads through `sst shell`)
 * hold the local values. `database` is the App's own by default; e2e gives
 * its `<app>_e2e`.
 */
export function localDatabase(app: DatabaseApp, database: string = app) {
  return { ...appConnection(app, database), ssl: false };
}

/**
 * A delete role's link properties under `sst dev`, such as
 * `ServiceRetentionDatabase`'s: `role` on the App's database in the local
 * container, from the same constants as the `db:*` scripts.
 */
export function localRoleDatabase(
  app: DatabaseApp,
  role: string,
  database: string = app,
) {
  return { ...roleConnection(role, database), ssl: false };
}
