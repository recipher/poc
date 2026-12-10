// `AccountSubscriber`'s Lambda handler: applies Worker's and Entities'
// Events from the stage's Bus to Account's Copies of Workers and Legal
// Entities, as `account_app`, and nudges Account's pages on the stage's
// `Realtime` when a Copy changed. On
// Settings' `Email changed` it moves Accounts to their Owner's new email,
// publishing their `Account changed` to the Bus and writing their tuples to
// FGA. While Account, or the suite, is under Maintenance (ADR 0048), it
// hands each batch back to its queue.
import { maintenanceReader } from "@poc/auth/maintenance";
import { subscriberHandler } from "@poc/events/server";
import { realtimeNudger } from "@poc/nudge/server";
import { Resource } from "sst";

import { receive } from "../app/data/receive.server.ts";
import { accountWriter } from "../app/lib/fga-writer.server.ts";
import { accountPublisher } from "../app/lib/publisher.server.ts";

const nudger = realtimeNudger();

export const handler = subscriberHandler({
  app: "account",
  maintenance: maintenanceReader(),
  connection: () => Resource.AccountDatabase,
  receive: (db, event) =>
    receive(db, event, nudger, accountPublisher, accountWriter),
});
