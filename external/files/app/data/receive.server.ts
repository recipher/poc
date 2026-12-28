// Files' side of receiving Events (`@poc/events`, ADR 0043), split by
// `source`. `FilesSubscriber`'s handler (`db/subscriber.ts`) calls it, as
// `files_app`; the tests call it with hand-made Events
// (`app/test/events.ts`).
import {
  accountSource,
  entitiesSource,
  settingsSource,
  workerSource,
} from "@poc/events";
import type { ReceivedEvent } from "@poc/events/server";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import {
  receiveAccount,
  receiveEntities,
  receiveWorker,
} from "./copies.server.ts";
import { receiveEmailChanged } from "./people.server.ts";

/**
 * Hands `event` on by its `source`: a Worker's, an Account's or one of
 * Entities' to its Copy, and Settings' `Email changed` to the people who
 * have used Files. Every other App's is ignored. Each handles a duplicate,
 * or an Event out of order, by changing nothing.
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
    case entitiesSource:
      return receiveEntities(db, event);
    case settingsSource:
      return receiveEmailChanged(db, event.detail);
  }
}
