// `TrackOutboxSweep`'s Lambda handler, as `track_app`: publishes whatever
// Events Track's writes left in its outbox to the platform's Bus (ADR 0044).
// While Track, or the suite, is under Maintenance (ADR 0048), it skips its
// run, and the outbox keeps its rows until Track reopens.
import { writerPaused } from "@poc/auth/maintenance";
import type { TrackEvent } from "@poc/events";
import { sweepHandler } from "@poc/events/server";
import { Resource } from "sst";

import { publisher } from "../app/lib/publisher.server.ts";

export const handler = sweepHandler<TrackEvent>({
  connection: () => Resource.TrackDatabase,
  publisher,
  // Made once per container, so it keeps the switch's 30 s cache.
  paused: writerPaused("track"),
});
