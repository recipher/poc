import { type LocalApp, recreateDatabase, up } from "@poc/db/local";

import { account } from "../account/db/local.ts";
import { home } from "../home/db/local.ts";
import { dev as setUpLocalNovu } from "../inbox/novu/local.ts";
import { deleteSubscribers } from "../inbox/novu/subscribers.ts";
import { worker } from "../worker/db/local.ts";
import { users } from "./stub/config.ts";
import { type DatabaseApp, e2eDatabase } from "./stub/databases.ts";
import { e2eNovu } from "./stub/novu.ts";

/** Each App's migrations and seed, by App. */
const localApps: Record<DatabaseApp, LocalApp> = { worker, account, home };

/**
 * Brings the local containers up, then makes each App's e2e database
 * afresh: dropped (closing a reused server's connections), created,
 * migrated and seeded, so every run starts from the seed. Then sets the
 * local Novu up, as `npm run novu:dev` does, and deletes the stub's Users'
 * subscribers from its e2e organisation, so every run starts with no
 * Notifications.
 */
export default async function globalSetup() {
  await up();
  for (const [app, local] of Object.entries(localApps)) {
    await recreateDatabase(local, e2eDatabase(app as DatabaseApp));
  }
  await setUpLocalNovu();
  await deleteSubscribers(
    e2eNovu(),
    Object.values(users).map(({ email }) => email),
  );
}
