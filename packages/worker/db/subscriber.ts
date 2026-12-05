// `WorkerSubscriber`'s Lambda handler: applies Account's Events from the
// stage's Bus to Worker's Copy of Accounts, as `worker_app`.
import { subscriberHandler } from "@poc/events/server";
import { Resource } from "sst";

import { receive } from "../app/data/receive.server.ts";

export const handler = subscriberHandler({
  connection: () => Resource.WorkerDatabase,
  receive,
});
