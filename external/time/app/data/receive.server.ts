// Time's side of receiving Events (`@poc/events`, ADR 0043), split by
// `source`: Worker's go to Time's Copy of Workers
// (`receive-worker.server.ts`), Account's to its Copy of Accounts
// (`receive-account.server.ts`), each clearing the cached lists of whoever
// the change moves, in the same transaction. `TimeSubscriber`'s handler
// (`db/subscriber.ts`) calls it, as `time_app`, and the e2e setup calls it
// with a hand-made Event.
import { accountSource, workerSource } from "@poc/events";
import type { ReceivedEvent } from "@poc/events/server";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { receiveAccount } from "./receive-account.server.ts";
import { receiveWorker } from "./receive-worker.server.ts";

/**
 * Hands `event` on by its `source`: Worker's to `receiveWorker`, Account's
 * to `receiveAccount`. Every other App's is ignored, and so is anything
 * Time doesn't copy: `subscriberHandler` never hands it Notes Events or
 * `Sync finished`, and Settings' `Email changed` arrives as `Worker
 * changed` and `Account changed` too, so Time needs none of it.
 */
export async function receive(
  db: Kysely<DB>,
  event: ReceivedEvent,
): Promise<void> {
  switch (event.source) {
    case workerSource:
      return receiveWorker(db, event);
    case accountSource:
      return receiveAccount(db, event);
  }
}
