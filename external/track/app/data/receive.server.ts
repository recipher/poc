// Track's side of receiving Events (`@poc/events`, ADR 0043), split by
// `source`: Account's go to its Copy of Accounts, Worker's to its Copy of
// Workers, Entities' to its Copies
// of Legal Entities and Pay groups (`receive-copies.server.ts`), and
// Entities' Live Schedules to its Pay runs (`receive-schedule.server.ts`).
// `TrackSubscriber`'s handler (`db/subscriber.ts`) calls it, as
// `track_app`; the tests call it with hand-made Events (`app/test/events.ts`).
import {
  accountSource,
  entitiesSource,
  isScheduleEvent,
  workerSource,
} from "@poc/events";
import type { ReceivedEvent } from "@poc/events/server";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import {
  receiveAccount,
  receiveEntities,
  receiveWorker,
} from "./receive-copies.server.ts";
import { receiveSchedule } from "./receive-schedule.server.ts";

/**
 * Hands `event` on by its `source` and kind: an Account's to
 * `receiveAccount`, a Worker's to `receiveWorker`, a Live Schedule's to `receiveSchedule`, any other of
 * Entities' to `receiveEntities`. Every other App's Event is ignored, as
 * is anything Track keeps no Copy of. Each handles a duplicate, or an Event
 * out of order, by changing nothing, but for what `receiveSchedule` says it
 * keeps of one.
 */
export async function receive(
  db: Kysely<DB>,
  event: ReceivedEvent,
): Promise<void> {
  switch (event.source) {
    case accountSource:
      return receiveAccount(db, event);
    case workerSource:
      return receiveWorker(db, event);
    case entitiesSource:
      return isScheduleEvent(event)
        ? receiveSchedule(db, event)
        : receiveEntities(db, event);
  }
}
