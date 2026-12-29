import { type LocalApp, recreateDatabase, up } from "@poc/db/local";
import { resetE2eStore } from "@poc/fga/local";

import { account } from "../account/db/local.ts";
import { home } from "../home/db/local.ts";
import { deleteSubscribers } from "../inbox/novu/subscribers.ts";
import { service } from "../service/db/local.ts";
import { settings } from "../settings/db/local.ts";
import { worker } from "../worker/db/local.ts";
import { users } from "./stub/config.ts";
import { type DatabaseApp, e2eDatabase } from "./stub/databases.ts";
import { e2eNovu } from "./stub/novu.ts";
import { seedTeams } from "./tests/operations-teams.ts";

const localApps: Record<DatabaseApp, LocalApp> = {
  worker,
  account,
  home,
  settings,
  service,
};

/**
 * Brings the local Postgres up, then empties the local OpenFGA's `e2e` store
 * (40 tuples at a time) and rewrites its fixed tuples, with `alice` its one
 * Administrator (ADR 0038), and the seeded HR and Account teams. Only then
 * makes each App's e2e database afresh: dropped (closing a reused server's connections), created, migrated and
 * seeded, so every run starts from the seed, with Worker's and Account's
 * seeded tuples drained to the `e2e` store (ADR 0034). Then deletes the
 * stub's Users' subscribers from the local Novu's e2e organisation, so
 * every run starts with no Notifications. (`npm run e2e` set the local Novu
 * and the local OpenFGA up before Playwright started, since the servers
 * need their keys.)
 */
export default async function globalSetup() {
  await up();
  await resetE2eStore([users.alice.email]);
  await seedTeams();
  for (const [app, local] of Object.entries(localApps)) {
    await recreateDatabase(local, e2eDatabase(app as DatabaseApp));
  }
  await deleteSubscribers(
    e2eNovu(),
    Object.values(users).map(({ email }) => email),
  );
}
