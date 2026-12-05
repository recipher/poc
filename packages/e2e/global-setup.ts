import { type LocalApp, recreateDatabase, up } from "@poc/db/local";

import { account } from "../account/db/local.ts";
import { worker } from "../worker/db/local.ts";
import { type DatabaseApp, e2eDatabase } from "./stub/databases.ts";

/** Each App's migrations and seed, by App. Home adds its own. */
const locals: Record<DatabaseApp, LocalApp> = { worker, account };

/**
 * Brings the local container up, then makes each App's e2e database afresh:
 * dropped (closing a reused server's connections), created, migrated and
 * seeded, so every run starts from the seed.
 */
export default async function globalSetup() {
  await up();
  for (const [app, local] of Object.entries(locals)) {
    await recreateDatabase(local, e2eDatabase(app as DatabaseApp));
  }
}
