// The suite's own databases, `<app>_e2e`, in the local container beside
// each App's dev database, so a run never touches dev data.

import { appConnection } from "@poc/db/local/constants";

/** The Apps with a database. Home joins it. */
export type DatabaseApp = "worker" | "account";

export function e2eDatabase(app: DatabaseApp): string {
  return `${app}_e2e`;
}

/**
 * Stands in for an App's `<App>Database` link, as `sst dev` would give it,
 * but to the App's e2e database: `SST_RESOURCE_WorkerDatabase`.
 */
export function databaseLink(app: DatabaseApp): Record<string, string> {
  const name = `${app[0].toUpperCase()}${app.slice(1)}Database`;
  return {
    [`SST_RESOURCE_${name}`]: JSON.stringify({
      ...appConnection(app, e2eDatabase(app)),
      ssl: false,
      type: "sst.sst.Linkable",
    }),
  };
}
