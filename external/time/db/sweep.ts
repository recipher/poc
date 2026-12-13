// `TimeOutboxSweep`'s Lambda handler, as `time_app`: publishes whatever
// Events Time's writes left in its outbox to the platform's Bus (ADR 0044).
// While Time, or the suite, is under Maintenance (ADR 0048), it skips its
// run, and the outbox keeps its rows until Time reopens.
import { writerPaused } from "@poc/auth/maintenance";
import type { TimeEvent } from "@poc/events";
import { sweepHandler } from "@poc/events/server";
import { Resource } from "sst";

import { publisher } from "../app/lib/publisher.server.ts";

export const handler = sweepHandler<TimeEvent>({
  connection: () => Resource.TimeDatabase,
  publisher,
  // Made once per container, so it keeps the switch's 30 s cache.
  paused: writerPaused("time"),
});
