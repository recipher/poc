// `WorkerOutboxSweep`'s Lambda handler, as `worker_app`: publishes whatever
// Events Worker's writes left in its outbox to the stage's Bus, and writes
// whatever its tuple outbox holds to FGA (ADR 0034).
import { writerPaused } from "@poc/auth/maintenance";
import { sweepHandler, unlessPaused } from "@poc/events/server";
import { tupleSweepHandler } from "@poc/fga/server";
import { Resource } from "sst";

import { workerTuples } from "../app/data/worker-tuples.server.ts";
import { workerWriter } from "../app/lib/fga-writer.server.ts";
import { workerPublisher } from "../app/lib/publisher.server.ts";

const connection = () => Resource.WorkerDatabase;

const events = sweepHandler({ connection, publisher: workerPublisher });
const tuples = tupleSweepHandler({
  connection,
  writer: workerWriter,
  source: workerTuples,
});

/**
 * Sweeps both outboxes, each whether or not the other fails, then throws
 * the first failure, so the run shows as failed. While Worker, or the suite,
 * is under Maintenance (ADR 0048), it skips its run, and both outboxes keep
 * their rows until Worker reopens.
 */
export const handler = unlessPaused(writerPaused("worker"), async () => {
  const [published, written] = await Promise.allSettled([events(), tuples()]);
  for (const outcome of [published, written]) {
    if (outcome.status === "rejected") throw outcome.reason;
  }
});
