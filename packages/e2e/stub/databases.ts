// The suite's own databases, `<app>_e2e`, in the local container beside
// each App's dev database, so a run never touches dev data.

import {
  type DatabaseApp,
  localDatabase,
} from "../../../infra/local-database.ts";

export type { DatabaseApp };

export function e2eDatabase(app: DatabaseApp): string {
  return `${app}_e2e`;
}

/**
 * Stands in for an App's `<App>Database` link, as `sst dev` gives it (the
 * same properties, from infra), but to the App's e2e database:
 * `SST_RESOURCE_WorkerDatabase`.
 */
export function databaseLink(app: DatabaseApp): Record<string, string> {
  const name = `${app[0].toUpperCase()}${app.slice(1)}Database`;
  return {
    [`SST_RESOURCE_${name}`]: JSON.stringify({
      ...localDatabase(app, e2eDatabase(app)),
      type: "sst.sst.Linkable",
    }),
  };
}
