// `WorkerOutboxSweep`'s Lambda handler: publishes whatever Events Worker's
// writes left in its outbox, as `worker_app`, to the stage's Bus.
import { eventBridgePublisher, sweepHandler } from "@poc/events/server";
import { Resource } from "sst";

export const handler = sweepHandler({
  connection: () => Resource.WorkerDatabase,
  publisher: eventBridgePublisher(() => Resource.Bus.name),
});
