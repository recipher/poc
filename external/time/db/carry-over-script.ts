// `npm run carry-over`: runs `TimeCarryOverJob`'s run (ADR 0073, ADR
// 0074), the handler's own `carryOverJob`, once, by hand, to watch a Leave
// year end in Isolation: it makes the missing Carry-overs, sends the
// reminders due, Carry-overs', Requirements' and waiting requests', then
// drains the outbox to the Bus. Under `sst shell`,
// which hands it the `TimeDatabase` and `Bus` links, as `dev:isolated` has
// them: the local `time` database, as `time_app`, and your personal
// stage's Bus. Today is `TIME_TODAY` when it's set, as the dev server
// reads it, else the day it is in UTC. Skips its run under
// `POC_MAINTENANCE`, as the job does under Maintenance. Only when asked:
// the dev server never runs it. The e2e's `carry-over.spec.ts` runs it
// with the suite's links instead.
import { writerPaused } from "@poc/auth/maintenance";
import { Resource } from "sst";

import { localTodayOf } from "../app/lib/today.server.ts";
import { carryOverJob } from "./carry-over-job.ts";
import { notingPublisher, publishedText } from "./noting-publisher.ts";

const { publisher, published } = notingPublisher();

try {
  const today = localTodayOf();
  await carryOverJob({
    connection: () => Resource.TimeDatabase,
    publisher,
    paused: writerPaused("time"),
    // The job takes today from the clock's day in UTC.
    now: () => new Date(`${today}T00:05:00Z`),
  })();
  console.log(publishedText(published));
} catch (error) {
  console.log(publishedText(published));
  console.error(error instanceof Error ? error.message : error);
  console.error(
    "Run it again: it only ever makes the missing ones, and sends each reminder once.",
  );
  process.exitCode = 1;
}
