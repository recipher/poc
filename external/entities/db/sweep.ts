// `EntitiesOutboxSweep`'s Lambda handler, as `entities_app`: publishes
// whatever Events Entities' writes left in its outbox to the platform's Bus
// (ADR 0044), and writes whatever its tuple outbox holds to FGA (ADR 0109).
import { writerPaused } from "@poc/auth/maintenance";
import type { EntitiesEvent } from "@poc/events";
import { sweepHandler, unlessPaused } from "@poc/events/server";
import { tupleSweepHandler } from "@poc/fga/server";
import { Resource } from "sst";

import { entitiesTuples } from "../app/data/entities-tuples.server.ts";
import { entitiesWriter } from "../app/lib/fga-writer.server.ts";
import { publisher } from "../app/lib/publisher.server.ts";

const connection = () => Resource.EntitiesDatabase;

const events = sweepHandler<EntitiesEvent>({ connection, publisher });
const tuples = tupleSweepHandler({
  connection,
  writer: entitiesWriter,
  source: entitiesTuples,
});

/**
 * Sweeps both outboxes, each whether or not the other fails, then throws
 * the first failure, so the run shows as failed. While Entities, or the
 * suite, is under Maintenance (ADR 0048), it skips its run, and both keep
 * their rows until Entities reopens. The pause is made once per container,
 * so it keeps the switch's 30 s cache.
 */
export const handler = unlessPaused(writerPaused("entities"), async () => {
  for (const outcome of await Promise.allSettled([events(), tuples()])) {
    if (outcome.status === "rejected") throw outcome.reason;
  }
});
