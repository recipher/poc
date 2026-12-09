// `SettingsSubscriber`'s Lambda handler: starts an Email change for a
// record's Owner from Worker's and Account's `Email change requested` (ADR
// 0042), as `settings_app`, through `SettingsManagement` and Novu, or
// announces `Email change refused` on the stage's Bus, through its outbox.
import { createDb } from "@poc/db";
import { eventHandler } from "@poc/events/server";
import type { Kysely } from "kysely";
import { Resource } from "sst";

import { receive, type ReceiveDeps } from "../app/data/receive.server.ts";
import { novuEnvironment, sendsEmail } from "../app/lib/email-change.server.ts";
import { management } from "../app/lib/management.server.ts";
import { settingsPublisher } from "../app/lib/publisher.server.ts";
import type { DB } from "./types.ts";

let db: Kysely<DB> | undefined;

/**
 * What starting or refusing an Email change needs, or `undefined` where
 * the stage doesn't offer one: it shares the dev tenant
 * (`SHARES_DEV_TENANT`, from `infra/settings.ts`), doesn't send email, or
 * lacks `SettingsManagement`, Novu or the Shell's URL. A refusal is
 * published to the linked Bus once it commits. The database is made on
 * first use, one connection per container, since each handles one Event
 * at a time; a paused cluster takes about 15 s to resume, inside the 30 s
 * timeout.
 */
function receiveDeps(): ReceiveDeps | undefined {
  const novu = novuEnvironment();
  const shellUrl = process.env.SHELL_URL;
  const offered = process.env.SHARES_DEV_TENANT === "false" && sendsEmail();
  if (!offered || !management || !novu || !shellUrl) return undefined;
  db ??= createDb<DB>(Resource.SettingsDatabase, {
    max: 1,
    connectionTimeoutMillis: 25_000,
  });
  return {
    db,
    management,
    novu,
    shellUrl,
    now: () => new Date(),
    publisher: settingsPublisher,
  };
}

/**
 * A `detail-type` it doesn't know yet is logged and acknowledged. What
 * `receive` throws is retried, then lands in `SettingsFailedEvents`.
 */
export const handler = eventHandler({
  receive: (event) => receive(receiveDeps(), event),
});
