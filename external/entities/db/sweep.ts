// `EntitiesOutboxSweep`'s Lambda handler, as `entities_app`: publishes
// whatever Events Entities' writes left in its outbox to the platform's Bus
// (ADR 0044). While Entities, or the suite, is under Maintenance (ADR 0048),
// it skips its run, and the outbox keeps its rows until Entities reopens.
import { writerPaused } from "@poc/auth/maintenance";
import type { LegalEntityEvent } from "@poc/events";
import { sweepHandler } from "@poc/events/server";
import { Resource } from "sst";

import { publisher } from "../app/lib/publisher.server.ts";

export const handler = sweepHandler<LegalEntityEvent>({
  connection: () => Resource.EntitiesDatabase,
  publisher,
  // Made once per container, so it keeps the switch's 30 s cache.
  paused: writerPaused("entities"),
});
