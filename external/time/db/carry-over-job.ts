// `TimeCarryOverJob`'s Lambda handler, as `time_app`, at five past
// midnight UTC every day (ADR 0073): makes the missing Carry-overs by
// `makeCarryOvers`, the function `npm run carry-over` runs, sends the
// reminders due by `remindCarryOvers` (ADR 0074) and the Requirement
// reminders due by `remindRequirements`, reminds those who may decide the
// requests still waiting by `remindApprovers` (ADR 0126), then drains the outbox. While
// Time, or the suite, is under Maintenance (ADR 0048), it
// skips its run, and the next day's run makes them. Separate from
// `TimeOutboxSweep`, the platform's vendored handler.
import { writerPaused } from "@poc/auth/maintenance";
import { createDb, type Connection } from "@poc/db";
import type { TimeEvent } from "@poc/events";
import { drainOutbox, type Publisher } from "@poc/events/server";
import { Resource } from "sst";

import { remindApprovers } from "../app/data/approval-reminders.server.ts";
import { remindCarryOvers } from "../app/data/carry-over-reminders.server.ts";
import { makeCarryOvers } from "../app/data/carry-overs.server.ts";
import { remindRequirements } from "../app/data/requirement-reminders.server.ts";
import { publisher } from "../app/lib/publisher.server.ts";
import { todayOf } from "../app/lib/today.server.ts";
import type { DB } from "./types.ts";

export interface CarryOverJobOptions {
  /** Time's `TimeDatabase` link, read on each run. */
  connection: () => Connection;
  publisher: Publisher<TimeEvent>;
  /** Whether Time's writers are paused: `writerPaused("time")`. */
  paused: () => Promise<boolean>;
  /** The clock, whose day in UTC is today: never `TIME_TODAY`. */
  now?: () => Date;
}

/**
 * The job's run: unless paused, makes the missing Carry-overs on today,
 * then sends the Carry-overs' reminders due, then the Requirements', then
 * the waiting requests', then drains the outbox, each even when an earlier
 * step failed for some Worker, Carry-over or request, and then fails with
 * the first failure, so that the run shows as failed. A drain that fails
 * fails the run too, leaving the rest for the sweep.
 */
export function carryOverJob({
  connection,
  publisher,
  paused,
  now = () => new Date(),
}: CarryOverJobOptions): () => Promise<void> {
  return async () => {
    if (await paused()) {
      console.log("Skipped the Carry-over job: Time is under Maintenance.");
      return;
    }
    // A paused cluster takes about 15 s to resume.
    const db = createDb<DB>(connection(), {
      max: 1,
      connectionTimeoutMillis: 25_000,
    });
    try {
      const today = todayOf({ env: process.env, dev: false }, now());
      let failure: unknown;
      try {
        const made = await makeCarryOvers(db, today);
        console.log(`Made ${made} Carry-overs on ${today}.`);
      } catch (error) {
        failure = error;
      }
      try {
        const reminded = await remindCarryOvers(db, today);
        console.log(`Reminded ${reminded} Carry-overs on ${today}.`);
      } catch (error) {
        failure ??= error;
      }
      try {
        const reminded = await remindRequirements(db, today);
        console.log(`Reminded ${reminded} Requirements on ${today}.`);
      } catch (error) {
        failure ??= error;
      }
      try {
        const reminded = await remindApprovers(db, today);
        console.log(`Reminded of ${reminded} requests on ${today}.`);
      } catch (error) {
        failure ??= error;
      }
      await drainOutbox(db, publisher);
      if (failure !== undefined) throw failure;
    } finally {
      await db.destroy();
    }
  };
}

export const handler = carryOverJob({
  connection: () => Resource.TimeDatabase,
  publisher,
  // Made once per container, so it keeps the switch's 30 s cache.
  paused: writerPaused("time"),
});
