import {
  IoTDataPlaneClient,
  PublishCommand,
} from "@aws-sdk/client-iot-data-plane";

import { topicFor } from "../index.ts";
import { nudgeLinks, type NudgeLinks } from "./links.ts";
import type { Nudger } from "./nudger.ts";

/**
 * A `Nudger` that publishes on the App's topic on the stage's `Realtime`,
 * with IoT's data-plane API.
 *
 * `links` is read on each Nudge, not when the Nudger is made, so a process
 * without them still starts: with no `Realtime` and `Nudges` links there's
 * nowhere to publish, and a Nudge does nothing. One attempt with short
 * timeouts, since a Nudge is best effort and mustn't hold up its caller.
 * Region and credentials come from the environment, and the endpoint from
 * the link: e2e points it at its stub.
 */
export function realtimeNudger(
  links: () => NudgeLinks | undefined = nudgeLinks,
): Nudger {
  let client: IoTDataPlaneClient | undefined;
  return {
    async nudge(app, nudge) {
      const linked = links();
      if (!linked) return;
      client ??= new IoTDataPlaneClient({
        endpoint: `https://${linked.realtime.endpoint}`,
        maxAttempts: 1,
        requestHandler: { connectionTimeout: 300, requestTimeout: 600 },
      });
      await client.send(
        new PublishCommand({
          topic: topicFor(linked.nudges.topicPrefix, app),
          payload: new TextEncoder().encode(JSON.stringify(nudge)),
          qos: 0,
        }),
      );
    },
  };
}
