// `WorkerSubscriber`'s Lambda handler: applies Account's Events from the
// stage's Bus to Worker's Copy of Accounts, as `worker_app`, and nudges
// Worker's pages on the stage's `Realtime` when the Copy changed.
import { subscriberHandler } from "@poc/events/server";
import { realtimeNudger } from "@poc/nudge/server";
import { Resource } from "sst";

import { receive } from "../app/data/receive.server.ts";

const nudger = realtimeNudger();

export const handler = subscriberHandler({
  connection: () => Resource.WorkerDatabase,
  receive: (db, event) => receive(db, event, nudger),
});
