// `WorkerSubscriber`'s Lambda handler: applies Account's Events from the
// stage's Bus to Worker's Copy of Accounts, and Entities' to its Copies of
// Legal Entities and Pay groups, as `worker_app`, and nudges Worker's pages
// on the stage's `Realtime` when a Copy changed. On
// Settings' `Email changed` it moves Workers to the new email, publishing
// their `Worker changed` to the Bus and writing their tuples to FGA. While
// Worker, or the suite, is under Maintenance (ADR 0048), it hands each batch
// back to its queue.
import { writerPaused } from "@poc/auth/maintenance";
import { subscriberHandler } from "@poc/events/server";
import { realtimeNudger } from "@poc/nudge/server";
import { Resource } from "sst";

import { receive } from "../app/data/receive.server.ts";
import { workerWriter } from "../app/lib/fga-writer.server.ts";
import { workerPublisher } from "../app/lib/publisher.server.ts";

const nudger = realtimeNudger();

export const handler = subscriberHandler({
  paused: writerPaused("worker"),
  connection: () => Resource.WorkerDatabase,
  receive: (db, event) =>
    receive(db, event, nudger, workerPublisher, workerWriter),
});
