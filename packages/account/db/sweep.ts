// `AccountOutboxSweep`'s Lambda handler: publishes whatever Events Account's
// writes left in its outbox, as `account_app`, to the stage's Bus.
import { eventBridgePublisher, sweepHandler } from "@poc/events/server";
import { Resource } from "sst";

export const handler = sweepHandler({
  connection: () => Resource.AccountDatabase,
  publisher: eventBridgePublisher(() => Resource.Bus.name),
});
