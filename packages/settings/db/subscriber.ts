// `SettingsSubscriber`'s Lambda handler: starts an Email change for a
// record's Owner from Worker's and Account's `Email change requested` (ADR
// 0042), as `settings_app`, through `SettingsManagement` and Novu, or
// announces `Email change refused` on the stage's Bus, through its outbox.
import { emailChangeOffered } from "@poc/auth/email-change.server";
import { maintenanceReader } from "@poc/auth/maintenance";
import { createDb } from "@poc/db";
import type { Runtime } from "@poc/frame/isolation.server";
import { bufferedHandler, eventHandler } from "@poc/events/server";
import type { Kysely } from "kysely";
import { Resource } from "sst";

import { receive, type ReceiveDeps } from "../app/data/receive.server.ts";
import { novuEnvironment } from "../app/lib/email-change.server.ts";
import { management } from "../app/lib/management.server.ts";
import { settingsPublisher } from "../app/lib/publisher.server.ts";
import type { DB } from "./types.ts";

let db: Kysely<DB> | undefined;

/**
 * The handler's {@link Runtime}, for `emailChangeOffered`: it's no Vite
 * server, so it counts as a dev server only outside Lambda, where e2e's
 * stub runs it, which is told `POC_EMAIL_CHANGE_FOR` as Worker's and
 * Account's dev servers are. A Lambda always has its function's name.
 */
const runtime: Runtime = {
  env: process.env,
  dev: !process.env.AWS_LAMBDA_FUNCTION_NAME,
};

/**
 * What starting or refusing an Email change needs, or `undefined` where
 * Settings lacks `SettingsManagement`, Novu or the Shell's URL. Whether the
 * stage offers it to a request's Owner is Worker's and Account's own rule,
 * `@poc/auth`'s `emailChangeOffered`, on the `EMAIL_CHANGE_OFFERED` that
 * `infra/email-change.ts` gives all three, so Settings drops no request
 * they asked for. A refusal is published to the linked Bus once it
 * commits. The database is made on first use, one connection per
 * container, since each handles one Event at a time; a paused cluster
 * takes about 15 s to resume, inside the 30 s timeout.
 */
function receiveDeps(): ReceiveDeps | undefined {
  const novu = novuEnvironment();
  const shellUrl = process.env.SHELL_URL;
  if (!management || !novu || !shellUrl) return undefined;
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
    emailChangeOffered: (email) => emailChangeOffered(email, runtime),
  };
}

/**
 * Takes a batch from its queue (`bufferedHandler`, ADR 0048). A
 * `detail-type` it doesn't know yet is logged and acknowledged. An Event
 * that `receive` throws on is retried, without the rest of its batch, then
 * lands in `SettingsFailedEvents`. While Settings, or the suite, is under
 * Maintenance, it hands each batch back.
 */
export const handler = bufferedHandler(
  eventHandler({
    receive: (event) => receive(receiveDeps(), event),
  }),
  { app: "settings", maintenance: maintenanceReader() },
);
