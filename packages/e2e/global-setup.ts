import { type LocalApp, recreateDatabase, up } from "@poc/db/local";

import { account } from "../account/db/local.ts";
import { home } from "../home/db/local.ts";
import { worker } from "../worker/db/local.ts";
import { type DatabaseApp, e2eDatabase } from "./stub/databases.ts";

/** Each App's migrations and seed, by App. */
const localApps: Record<DatabaseApp, LocalApp> = { worker, account, home };

/**
 * Brings the local container up, then makes each App's e2e database afresh:
 * dropped (closing a reused server's connections), created, migrated and
 * seeded, so every run starts from the seed.
 */
export default async function globalSetup() {
  await up();
  for (const [app, local] of Object.entries(localApps)) {
    await recreateDatabase(local, e2eDatabase(app as DatabaseApp));
  }
}
