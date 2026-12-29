// Time's side of receiving Events (`@poc/events`, ADR 0043), split by
// `source`: Worker's go to Time's Copy of Workers
// (`receive-worker.server.ts`), Account's to its Copy of Accounts
// (`receive-account.server.ts`), each clearing the cached lists of whoever
// the change moves, in the same transaction. Entities' go to its Copies of
// Legal Entities and Pay groups (`receive-entities.server.ts`), Holidays' to
// its Copies of Country-years (`receive-holidays.server.ts`) and Working
// weeks (`working-weeks.server.ts`), clearing nothing. A change to what a
// Worker's Working days rest on Recounts their Time off to come, and
// Archiving a Worker cancels their Requested Time off (`recount.server.ts`),
// in the receiver's transaction, leaving `Time off changed` in the outbox
// for the caller to drain. `TimeSubscriber`'s handler
// (`db/subscriber.ts`) calls it, as `time_app`, and the e2e setup calls it
// with a hand-made Event.
import {
  accountSource,
  entitiesSource,
  holidaysSource,
  isWorkingWeekEvent,
  workerSource,
} from "@poc/events";
import type { ReceivedEvent } from "@poc/events/server";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { todayOf } from "../lib/today.server.ts";
import { receiveAccount } from "./receive-account.server.ts";
import { receiveEntities } from "./receive-entities.server.ts";
import { receiveHolidays } from "./receive-holidays.server.ts";
import { receiveWorker } from "./receive-worker.server.ts";
import { receiveWorkingWeek } from "./working-weeks.server.ts";

/**
 * Hands `event` on by its `source`: Worker's to `receiveWorker`, Account's
 * to `receiveAccount`, Entities' to `receiveEntities`, Holidays' to
 * `receiveWorkingWeek` for a Working week and `receiveHolidays` for a
 * Country-year, each on `today`, the day after which Time off's days are
 * still to come. A Working week comes from Holidays alone: `@poc/events`
 * refuses one from Entities, which kept them before, so a late one never
 * outranks Holidays' (ADR 0122). Every other App's is ignored, and so is anything
 * Time doesn't copy: `subscriberHandler` never hands it Notes Events or
 * `Sync finished`, and Settings' `Email changed` arrives as `Worker
 * changed` and `Account changed` too, so Time needs none of it.
 *
 * `today` is the day it's received on: by default the day it is in UTC
 * (`todayOf` on a deployed stage, where nothing fixes it); tests give
 * their own.
 */
export async function receive(
  db: Kysely<DB>,
  event: ReceivedEvent,
  today: string = todayOf(),
): Promise<void> {
  switch (event.source) {
    case workerSource:
      return receiveWorker(db, event, today);
    case accountSource:
      return receiveAccount(db, event, today);
    case entitiesSource:
      return receiveEntities(db, event, today);
    case holidaysSource:
      return isWorkingWeekEvent(event)
        ? receiveWorkingWeek(db, event, today)
        : receiveHolidays(db, event, today);
  }
}
