// `SettingsSubscriber`'s Lambda handler: starts an Email change for a
// record's Owner from Worker's and Account's `Email change requested` (ADR
// 0042), as `settings_app`, through `SettingsManagement` and Novu.
import { createDb } from "@poc/db";
import { eventHandler } from "@poc/events/server";
import type { Kysely } from "kysely";
import { Resource } from "sst";

import type { EmailChangeStartDeps } from "../app/data/email-change.server.ts";
import { receive } from "../app/data/receive.server.ts";
import { novuEnvironment, sendsEmail } from "../app/lib/email-change.server.ts";
import { management } from "../app/lib/management.server.ts";
import type { DB } from "./types.ts";

let db: Kysely<DB> | undefined;

/**
 * What starting an Email change needs, or `undefined` where the stage
 * doesn't offer one: it shares the dev tenant (`SHARES_DEV_TENANT`, from
 * `infra/settings.ts`), doesn't send email, or lacks `SettingsManagement`,
 * Novu or the Shell's URL. The database is made on first use, one
 * connection per container, since each handles one Event at a time; a
 * paused cluster takes about 15 s to resume, inside the 30 s timeout.
 */
function startDeps(): EmailChangeStartDeps | undefined {
  const novu = novuEnvironment();
  const shellUrl = process.env.SHELL_URL;
  const offered = process.env.SHARES_DEV_TENANT === "false" && sendsEmail();
  if (!offered || !management || !novu || !shellUrl) return undefined;
  db ??= createDb<DB>(Resource.SettingsDatabase, {
    max: 1,
    connectionTimeoutMillis: 25_000,
  });
  return { db, management, novu, shellUrl, now: () => new Date() };
}

/**
 * A `detail-type` it doesn't know yet is logged and acknowledged. What
 * `receive` throws is retried, then lands in `SettingsFailedEvents`.
 */
export const handler = eventHandler({
  receive: (event) => receive(startDeps(), event),
});
