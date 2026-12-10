import { writerPaused } from "@poc/auth/maintenance";

import { forwarderHandler } from "../src/server/forwarder.ts";
import { realtimeNudger } from "../src/server/realtime.ts";

/**
 * `NudgeForwarder`'s Lambda (`infra/realtime.ts`), `dev: false`: on the Bus,
 * publishing owning Apps' Events as Nudges on their topics, except while the
 * whole suite is under Maintenance (ADR 0048).
 */
export const handler = forwarderHandler(realtimeNudger(), {
  paused: writerPaused("shell"),
});
