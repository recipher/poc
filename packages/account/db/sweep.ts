// `AccountOutboxSweep`'s Lambda handler: publishes whatever Events Account's
// writes left in its outbox, as `account_app`, to the stage's Bus.
import { sweepHandler } from "@poc/events/server";
import { Resource } from "sst";

import { accountPublisher } from "../app/lib/publisher.server.ts";

export const handler = sweepHandler({
  connection: () => Resource.AccountDatabase,
  publisher: accountPublisher,
});
