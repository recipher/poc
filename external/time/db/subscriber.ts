// `TimeSubscriber`'s Lambda handler (`infra/subscriber.ts`): applies
// Worker's and Account's Events, which the platform's Bus puts on
// `TimeEvents`, to Time's Copies, as `time_app` (ADR 0043). A detail-type it
// doesn't know is logged and acknowledged; a record that fails goes back on
// the queue to be retried, then lands in `TimeFailedEvents`. Once each Event
// is applied, it drains Time's outbox to the platform's Bus, for the `Time
// off changed` a Recount or an Archived Worker's cancellations left there
// (ADR 0044): a drain that fails is logged, and the sweep publishes them. While Time, or
// the suite, is under Maintenance (ADR 0048), it hands each batch back,
// putting a copy of each record on its queue, 15 minutes off.
import { writerPaused } from "@poc/auth/maintenance";
import { drainAfterWrite, subscriberHandler } from "@poc/events/server";
import { Resource } from "sst";

import { receive } from "../app/data/receive.server.ts";
import { publisher } from "../app/lib/publisher.server.ts";
import type { DB } from "./types.ts";

export const handler = subscriberHandler<DB>({
  paused: writerPaused("time"),
  connection: () => Resource.TimeDatabase,
  receive: async (db, event) => {
    await receive(db, event);
    await drainAfterWrite(db, publisher);
  },
});
