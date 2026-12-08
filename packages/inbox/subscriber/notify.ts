/**
 * How the Inbox tells Users what happened (ADRs 0019, 0020, 0021):
 * `InboxSubscriber` hears Worker's and Account's Events and, for each,
 * triggers the App's own workflow in Novu (`worker-changed` or
 * `account-changed`, ADR 0032) once per Owner to tell, worded by
 * `wording.ts`; and Holidays' `Sync finished`, for which it triggers
 * `holidays-sync-finished` for the Administrator who started the Sync,
 * worded by `sync.ts`.
 */

import { type BusEvent, isRecordEvent, settingsSource } from "@poc/events";
import { eventHandler, type EventBridgeEnvelope } from "@poc/events/server";
import { shellHref } from "@poc/frame/shell";

import { call, type NovuEnvironment } from "../novu/api.ts";
import {
  accountChanged,
  holidaysSyncFinished,
  workerChanged,
} from "../novu/setup.ts";
import { syncNotification } from "./sync.ts";
import { notificationsAbout } from "./wording.ts";

export interface NotificationsHandlerOptions {
  /** The `Novu` link, read when the first Event arrives. */
  novu: () => NovuEnvironment;
  /**
   * The stage's Shell URL, its origin, read when the first Event arrives:
   * each email links to the record's Shell URL there.
   */
  shellUrl: () => string;
}

/** What Novu answers a trigger with. */
interface TriggerResult {
  acknowledged: boolean;
  status: string;
}

/** One trigger of a workflow, for one recipient. */
interface Trigger {
  workflow: string;
  /** The recipient's email, as a key (ADR 0021). */
  to: string;
  /** Novu's dedupe key: a repeat with the same one is ignored. */
  transactionId: string;
  payload: {
    subject: string;
    body: string;
    data: { app: string; path: string };
  };
}

/**
 * The triggers an Event makes: a record Event's to each Owner told, each
 * identified by the Event's id and the recipient (ADR 0020); a Sync's to
 * the Administrator who started it, identified by the Sync's id. Settings'
 * `Email changed` makes none: the Owner emails it moves come as Changes by
 * System, which tell nobody.
 */
function triggersFor(event: BusEvent): Trigger[] {
  if (isRecordEvent(event)) {
    const workflow =
      event.source === "poc.account" ? accountChanged : workerChanged;
    return notificationsAbout(event).map(({ to, subject, body, data }) => ({
      workflow,
      to,
      transactionId: `${event.detail.id}:${to}`,
      payload: { subject, body, data },
    }));
  }
  if (event.source === settingsSource) return [];
  const notification = syncNotification(event);
  if (!notification) return [];
  const { to, subject, body, data } = notification;
  return [
    {
      workflow: holidaysSyncFinished,
      to,
      transactionId: event.detail.id,
      payload: { subject, body, data },
    },
  ];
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
  shellUrl,
}: NotificationsHandlerOptions): (
  envelope: EventBridgeEnvelope,
) => Promise<void> {
  return eventHandler({
    receive: async (event) => {
      for (const each of triggersFor(event)) {
        await trigger(novu(), shellUrl(), each);
      }
    },
  });
}

/**
 * Triggers a workflow for one Notification: to its recipient's subscriber,
 * by lowercased email, given as its email too, since Novu has no profile
 * for it and an email step needs an address (ADRs 0021, 0032). The payload
 * gains `url`, the record's Shell URL, which the email links to. Throws on
 * any refusal, and on a 201 that Novu didn't process (an inactive or
 * missing workflow), so a misconfigured stage fills `InboxFailedEvents`
 * rather than dropping.
 */
async function trigger(
  environment: NovuEnvironment,
  shell: string,
  { workflow, to, transactionId, payload }: Trigger,
) {
  const url = shellHref(shell, payload.data.app, {
    path: payload.data.path,
    search: "",
    hash: "",
  });
  const result = await call<TriggerResult>(
    environment,
    "POST",
    "/v1/events/trigger",
    {
      name: workflow,
      to: { subscriberId: to, email: to },
      transactionId,
      payload: { ...payload, url },
    },
  );
  if (result.status !== "processed") {
    throw new Error(
      `Novu didn't process ${workflow} for ${to}: ${result.status}`,
    );
  }
}
