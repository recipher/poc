// `AccountSubscriber`'s Lambda handler: applies Worker's Events from the
// stage's Bus to Account's Copy of Workers, as `account_app`, and nudges
// Account's pages on the stage's `Realtime` when the Copy changed.
import { subscriberHandler } from "@poc/events/server";
import { realtimeNudger } from "@poc/nudge/server";
import { Resource } from "sst";

import { receive } from "../app/data/receive.server.ts";

const nudger = realtimeNudger();

export const handler = subscriberHandler({
  connection: () => Resource.AccountDatabase,
  receive: (db, event) => receive(db, event, nudger),
});
