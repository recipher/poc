import { forwarderHandler } from "../src/server/forwarder.ts";
import { realtimeNudger } from "../src/server/realtime.ts";

/**
 * `NudgeForwarder`'s Lambda (`infra/realtime.ts`), `dev: false`: on the Bus,
 * publishing owners' Events as Nudges on their topics.
 */
export const handler = forwarderHandler(realtimeNudger());
