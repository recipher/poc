/**
 * How the Inbox tells Owners about Changes (ADRs 0019, 0020, 0021):
 * `InboxSubscriber` hears Worker's and Account's Events and, for each,
 * triggers `record-changed` in Novu once per User to tell, worded by
 * `wording.ts`.
 */

import type { Event } from "@poc/events";
import { eventHandler, type EventBridgeEnvelope } from "@poc/events/server";

import { call, type NovuEnvironment } from "../novu/api.ts";
import { recordChanged } from "../novu/setup.ts";
import { notificationsAbout, type Notification } from "./wording.ts";

export interface NotificationsHandlerOptions {
  /** The `Novu` link, read when the first Event arrives. */
  novu: () => NovuEnvironment;
}

/** What Novu answers a trigger with. */
interface TriggerResult {
  acknowledged: boolean;
  status: string;
}

/**
 * `InboxSubscriber`'s Lambda handler: validates the EventBridge envelope and
 * triggers a Notification for each User the Event's Change is told to, in
 * turn. The first failure throws, so the whole Event is retried, then lands
 * in `InboxFailedEvents`; a retry triggers the earlier Users again, with the
 * same `transactionId`, which Novu ignores.
 */
export function notificationsHandler({
  novu,
}: NotificationsHandlerOptions): (
  envelope: EventBridgeEnvelope,
) => Promise<void> {
  return eventHandler({
    receive: async (event) => {
      for (const notification of notificationsAbout(event)) {
        await trigger(novu(), event, notification);
      }
    },
  });
}

/**
 * Triggers `record-changed` for one Notification: to its recipient's
 * subscriber, by lowercased email and nothing else (ADR 0021), identified by
 * the Event's id and the recipient (ADR 0020). Throws on any refusal, and on
 * a 201 that Novu didn't process (an inactive or missing workflow), so a
 * misconfigured stage fills `InboxFailedEvents` rather than dropping.
 */
async function trigger(
  environment: NovuEnvironment,
  event: Event,
  { to, subject, body, data }: Notification,
) {
  const result = await call<TriggerResult>(
    environment,
    "POST",
    "/v1/events/trigger",
    {
      name: recordChanged,
      to: { subscriberId: to },
      transactionId: `${event.detail.id}:${to}`,
      payload: { subject, body, data },
    },
  );
  if (result.status !== "processed") {
    throw new Error(
      `Novu didn't process ${recordChanged} for ${to}: ${result.status}`,
    );
  }
}
