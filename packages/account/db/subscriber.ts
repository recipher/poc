// `AccountSubscriber`'s Lambda handler: applies Worker's Events from the
// stage's Bus to Account's Copy of Workers, as `account_app`.
import { subscriberHandler } from "@poc/events/server";
import { Resource } from "sst";

import { receive } from "../app/data/receive.server.ts";

export const handler = subscriberHandler({
  connection: () => Resource.AccountDatabase,
  receive,
});
