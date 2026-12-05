// `HomeSubscriber`'s Lambda handler: applies Worker's and Account's Events from the
// stage's Bus to Home's Copies, as `home_app`.
import { subscriberHandler } from "@poc/events/server";
import { Resource } from "sst";

import { receive } from "../app/data/receive.server.ts";

export const handler = subscriberHandler({
  connection: () => Resource.HomeDatabase,
  receive,
});
