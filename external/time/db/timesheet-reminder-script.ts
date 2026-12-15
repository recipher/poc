// `npm run timesheet-reminders`: runs `TimeTimesheetReminderJob`'s run (ADR
// 0079), the handler's own `timesheetReminderJob`, once, by hand, to watch
// Missing days reminded in Isolation: it sends the reminders due, then
// drains the outbox to the Bus. Under `sst shell`, which hands it the
// `TimeDatabase` and `Bus` links, as `dev:isolated` has them: the local
// `time` database, as `time_app`, and your personal stage's Bus. It runs
// at 12:05 UTC on `TIME_TODAY` when it's set, as the dev server reads it,
// else at the clock's now. Skips its run under `POC_MAINTENANCE`, as the
// job does under Maintenance. Only when asked: the dev server never runs
// it. The e2e's `timesheet-reminders.spec.ts` runs it with the suite's
// links instead.
import { writerPaused } from "@poc/auth/maintenance";
import { Resource } from "sst";

import { timesheetReminderJob } from "./timesheet-reminder-job.ts";
import { notingPublisher, publishedText } from "./noting-publisher.ts";

const { publisher, published } = notingPublisher();
const today = process.env.TIME_TODAY;

try {
  await timesheetReminderJob({
    connection: () => Resource.TimeDatabase,
    publisher,
    paused: writerPaused("time"),
    now: () => (today ? new Date(`${today}T12:05:00Z`) : new Date()),
  })();
  console.log(publishedText(published));
} catch (error) {
  console.log(publishedText(published));
  console.error(error instanceof Error ? error.message : error);
  console.error("Run it again: it reminds each day once.");
  process.exitCode = 1;
}
