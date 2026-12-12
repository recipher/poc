// Worker's side of receiving Events (`@poc/events`), split by `source`:
// Account's go to Worker's Copy of Accounts (`receive-account.server.ts`),
// Entities' to its Copies of Legal Entities and Pay groups
// (`receive-entities.server.ts`), each nudging Worker's pages (ADR 0016),
// and Settings' `Email changed` moves Workers to a User's new email (ADR
// 0031). `WorkerSubscriber`'s handler (`db/subscriber.ts`) calls it, as
// `worker_app`.
import { accountSource, entitiesSource, settingsSource } from "@poc/events";
import type { Publisher, ReceivedEvent } from "@poc/events/server";
import type { TupleWriter } from "@poc/fga/server";
import type { Nudger } from "@poc/nudge/server";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { receiveAccount } from "./receive-account.server.ts";
import { receiveEntities } from "./receive-entities.server.ts";
import { moveWorkerEmail } from "./workers.server.ts";

/**
 * Hands `event` on by its `source`: Account's to `receiveAccount`,
 * Entities' to `receiveEntities`, each applying it to a Copy and nudging
 * Worker's pages only when the Copy changed. Every other App's is ignored,
 * Worker's own among them.
 *
 * On `Email changed` it moves the Workers on the old email to the new one,
 * by System (`moveWorkerEmail`), publishing each `Worker changed` to
 * `publisher` and writing their tuples to `writer`. It nudges nobody for
 * those: `NudgeForwarder` does, from the Events.
 */
export async function receive(
  db: Kysely<DB>,
  event: ReceivedEvent,
  nudger: Nudger,
  publisher: Publisher,
  writer: TupleWriter,
): Promise<void> {
  switch (event.source) {
    case settingsSource:
      return moveWorkerEmail(db, publisher, writer, event.detail);
    case accountSource:
      return receiveAccount(db, event, nudger);
    case entitiesSource:
      return receiveEntities(db, event, nudger);
  }
}
