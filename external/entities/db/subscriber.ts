// `EntitiesSubscriber`'s Lambda handler (`infra/subscriber.ts`): applies
// Account's Events from the platform's Bus to Entities' Copy of Accounts, as
// `entities_app` (ADR 0043). A detail-type it doesn't know is logged and
// acknowledged; one that fails is retried, then lands in
// `EntitiesFailedEvents`.
import { subscriberHandler } from "@poc/events/server";
import { Resource } from "sst";

import { receive } from "../app/data/receive.server.ts";
import type { DB } from "./types.ts";

export const handler = subscriberHandler<DB>({
  connection: () => Resource.EntitiesDatabase,
  receive,
});
