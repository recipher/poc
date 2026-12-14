// `TimeTimesheetReminderJob`'s Lambda handler, as `time_app`, at five past
// noon UTC every day (ADR 0079), just after the day before turns Missing:
// sends the Timesheet reminders due by `remindTimesheets`, the function
// `npm run timesheet-reminders` runs, then drains the outbox. While Time,
// or the suite, is under Maintenance (ADR 0048), it skips its run, and the
// next day's run, looking back a week, reminds them. Separate from
// `TimeOutboxSweep`, the platform's vendored handler.
import { writerPaused } from "@poc/auth/maintenance";
import { createDb, type Connection } from "@poc/db";
import type { TimeEvent } from "@poc/events";
import { drainOutbox, type Publisher } from "@poc/events/server";
import { Resource } from "sst";

import { remindTimesheets } from "../app/data/timesheet-reminders.server.ts";
import { publisher } from "../app/lib/publisher.server.ts";
import type { DB } from "./types.ts";

export interface TimesheetReminderJobOptions {
  /** Time's `TimeDatabase` link, read on each run. */
  connection: () => Connection;
  publisher: Publisher<TimeEvent>;
  /** Whether Time's writers are paused: `writerPaused("time")`. */
  paused: () => Promise<boolean>;
  /** The clock: never `TIME_TODAY`. */
  now?: () => Date;
}

/**
 * The job's run: unless paused, sends the reminders due at now, then
 * drains the outbox, even when some Worker's reminder failed, and then
 * fails with that failure, so that the run shows as failed. A drain that
 * fails fails the run too, leaving the rest for the sweep.
 */
export function timesheetReminderJob({
  connection,
  publisher,
  paused,
  now = () => new Date(),
}: TimesheetReminderJobOptions): () => Promise<void> {
  return async () => {
    if (await paused()) {
      console.log(
        "Skipped the Timesheet reminder job: Time is under Maintenance.",
      );
      return;
    }
    // A paused cluster takes about 15 s to resume.
    const db = createDb<DB>(connection(), {
      max: 1,
      connectionTimeoutMillis: 25_000,
    });
    try {
      const at = now();
      const today = at.toISOString().slice(0, 10);
      let failure: unknown;
      try {
        const reminded = await remindTimesheets(db, at);
        console.log(
          `Reminded ${reminded} Workers of Missing days on ${today}.`,
        );
      } catch (error) {
        failure = error;
      }
      await drainOutbox(db, publisher);
      if (failure !== undefined) throw failure;
    } finally {
      await db.destroy();
    }
  };
}

export const handler = timesheetReminderJob({
  connection: () => Resource.TimeDatabase,
  publisher,
  // Made once per container, so it keeps the switch's 30 s cache.
  paused: writerPaused("time"),
});
