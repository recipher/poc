// An App's `<App>Database` link properties under `sst dev`. Free of SST's
// globals, so its test and e2e's stand-in links can import it.

import { appConnection, roleConnection } from "@poc/db/local/constants";

export type DatabaseApp =
  "worker" | "account" | "home" | "settings" | "service";

export function localDatabase(app: DatabaseApp, database: string = app) {
  return { ...appConnection(app, database), ssl: false };
}

export function localRoleDatabase(
  app: DatabaseApp,
  role: string,
  database: string = app,
) {
  return { ...roleConnection(role, database), ssl: false };
}
