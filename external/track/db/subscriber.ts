// `TrackSubscriber`'s Lambda handler (`infra/subscriber.ts`): applies
// Account's and Entities' Events, which the platform's Bus puts on
// `TrackEvents`, to Track's Copies and Pay runs, as `track_app` (ADR 0043).
// A detail-type it doesn't know is logged and acknowledged; a record that
// fails goes back on the queue to be retried, then lands in
// `TrackFailedEvents`. Once each Event is applied, it drains Track's outbox
// to the platform's Bus, for the `Pay run added` or `Pay run changed` a
// Schedule or an Off-cycle left there (ADR 0068): a drain that fails is logged, and the
// sweep publishes them. While Track, or the suite, is under Maintenance (ADR
// 0048), it hands each batch back, putting a copy of each record on its
// queue, 15 minutes off.
import { writerPaused } from "@poc/auth/maintenance";
import { drainAfterWrite, subscriberHandler } from "@poc/events/server";
import { Resource } from "sst";

import { receive } from "../app/data/receive.server.ts";
import { publisher } from "../app/lib/publisher.server.ts";
import type { DB } from "./types.ts";

export const handler = subscriberHandler<DB>({
  paused: writerPaused("track"),
  connection: () => Resource.TrackDatabase,
  receive: async (db, event) => {
    await receive(db, event);
    await drainAfterWrite(db, publisher);
  },
});
