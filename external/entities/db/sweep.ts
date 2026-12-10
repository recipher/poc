// `EntitiesOutboxSweep`'s Lambda handler, as `entities_app`: publishes
// whatever Events Entities' writes left in its outbox to the platform's Bus
// (ADR 0044).
import type { LegalEntityEvent } from "@poc/events";
import { sweepHandler } from "@poc/events/server";
import { Resource } from "sst";

import { publisher } from "../app/lib/publisher.server.ts";

export const handler = sweepHandler<LegalEntityEvent>({
  connection: () => Resource.EntitiesDatabase,
  publisher,
});
