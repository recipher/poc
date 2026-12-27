// `HomeSubscriber`'s Lambda handler: applies Worker's, Account's, Entities' and
// Track's Events from the stage's Bus to Home's Copies, as `home_app`, and nudges Home's pages on the
// stage's `Realtime` when a Copy changed. While Home, or the suite, is under
// Maintenance (ADR 0048), it hands each batch back to its queue.
import { writerPaused } from "@poc/auth/maintenance";
import { subscriberHandler } from "@poc/events/server";
import { realtimeNudger } from "@poc/nudge/server";
import { Resource } from "sst";

import { receive } from "../app/data/receive.server.ts";

const nudger = realtimeNudger();

export const handler = subscriberHandler({
  paused: writerPaused("home"),
  connection: () => Resource.HomeDatabase,
  receive: (db, event) => receive(db, event, nudger),
});
