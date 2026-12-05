// `WorkerOutboxSweep`'s Lambda handler: publishes whatever Events Worker's
// writes left in its outbox, as `worker_app`, to the stage's Bus.
import { sweepHandler } from "@poc/events/server";
import { Resource } from "sst";

import { workerPublisher } from "../app/lib/publisher.server.ts";

export const handler = sweepHandler({
  connection: () => Resource.WorkerDatabase,
  publisher: workerPublisher,
});
