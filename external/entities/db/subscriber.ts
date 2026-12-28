// `EntitiesSubscriber`'s Lambda handler (`infra/subscriber.ts`): applies
// Account's, Holidays' and Worker's Events, which the platform's Bus puts on
// `EntitiesEvents`, to Entities' Copies, as `entities_app` (ADR 0043), and
// moves its members' emails on Settings' `Email changed` (ADR 0109),
// publishing the Changes and writing their tuples. A detail-type it
// doesn't know is logged and acknowledged; a record that fails goes back on
// the queue to be retried, then lands in `EntitiesFailedEvents`. While
// Entities, or the suite, is under Maintenance (ADR 0048), it hands each
// batch back, putting a copy of each record on its queue, 15 minutes off.
import { writerPaused } from "@poc/auth/maintenance";
import { subscriberHandler } from "@poc/events/server";
import { Resource } from "sst";

import { receive } from "../app/data/receive.server.ts";
import { entitiesWriter } from "../app/lib/fga-writer.server.ts";
import { ownDomains } from "../app/lib/own-domains.server.ts";
import { publisher } from "../app/lib/publisher.server.ts";
import type { DB } from "./types.ts";

export const handler = subscriberHandler<DB>({
  paused: writerPaused("entities"),
  connection: () => Resource.EntitiesDatabase,
  receive: (db, event) =>
    receive(db, event, {
      publisher,
      writer: entitiesWriter,
      ownDomains: ownDomains(),
    }),
});
