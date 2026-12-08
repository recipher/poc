/**
 * How the Inbox tells Users what happened (ADRs 0019, 0020, 0021):
 * `InboxSubscriber` hears Worker's and Account's Events and, for each,
 * triggers the App's own workflow in Novu (`worker-changed` or
 * `account-changed`, ADR 0032) once per Owner to tell, worded by
 * `wording.ts`; Holidays' `Sync finished`, for which it triggers
 * `holidays-sync-finished` for the Administrator who started the Sync,
 * worded by `sync.ts`; and Settings' `Email changed`, for which it moves
 * the User's subscriber and tells their old email (ADR 0031,
 * `email-change.ts`).
 */

import { type BusEvent, isRecordEvent, settingsSource } from "@poc/events";
import { eventHandler, type EventBridgeEnvelope } from "@poc/events/server";
import { shellHref } from "@poc/frame/shell";

import type { NovuEnvironment } from "../novu/api.ts";
import {
  accountChanged,
  holidaysSyncFinished,
  workerChanged,
} from "../novu/setup.ts";
import { emailChangedTrigger, moveSubscriber } from "./email-change.ts";
import { syncNotification } from "./sync.ts";
import { type Trigger, trigger } from "./trigger.ts";
import { notificationsAbout } from "./wording.ts";

export interface NotificationsHandlerOptions {
  /** The `Novu` link, read when the first Event arrives. */
  novu: () => NovuEnvironment;
  /**
   * The stage's Shell URL, its origin, read when the first Event arrives:
   * each email links to the record's Shell URL there.
   */
  shellUrl: () => string;
  /**
   * Whether the stage sends email (the `Novu` link's `email`), read when
   * the first Event arrives. Without it, an Email change's old address
   * isn't told: there's nothing to email it with.
   */
  sendsEmail: () => boolean;
}

/** A Notification's subject and body, and where it opens. */
interface Notification {
  subject: string;
  body: string;
  data: { app: string; path: string };
}

/**
 * A Notification's payload: its subject, body and data, and `url`, the
 * Shell URL of where it opens, which its email links to.
 */
function notificationPayload(shell: string, notification: Notification) {
  const url = shellHref(shell, notification.data.app, {
    path: notification.data.path,
    search: "",
    hash: "",
  });
  return { ...notification, url };
}

/**
 * The triggers an Event makes: a record Event's to each Owner told, each
 * identified by the Event's id and the recipient (ADR 0020); a Sync's to
 * the Administrator who started it, identified by the Sync's id; an Email
 * change's to the old email, identified by the change's id, only on a stage
 * that sends email.
 */
function triggersFor(
  event: BusEvent,
  shell: () => string,
  sendsEmail: () => boolean,
): Trigger[] {
  if (isRecordEvent(event)) {
    const workflow =
      event.source === "poc.account" ? accountChanged : workerChanged;
    return notificationsAbout(event).map(({ to, subject, body, data }) => ({
      workflow,
      to,
      transactionId: `${event.detail.id}:${to}`,
      payload: notificationPayload(shell(), { subject, body, data }),
    }));
  }
  if (event.source === settingsSource) {
    return sendsEmail() ? [emailChangedTrigger(event.detail)] : [];
  }
  const notification = syncNotification(event);
  if (!notification) return [];
  const { to, subject, body, data } = notification;
  return [
    {
      workflow: holidaysSyncFinished,
      to,
      transactionId: event.detail.id,
      payload: notificationPayload(shell(), { subject, body, data }),
    },
  ];
}

/**
 * `InboxSubscriber`'s Lambda handler: validates the EventBridge envelope and
 * triggers a Notification for each User the Event's Change is told to, in
 * turn; for an Email change, first moves the User's subscriber. The first
 * failure throws, so the whole Event is retried, then lands in
 * `InboxFailedEvents`; a retry repeats every step, triggering the earlier
 * Users again with the same `transactionId`, which Novu ignores.
 */
export function notificationsHandler({
  novu,
  shellUrl,
  sendsEmail,
}: NotificationsHandlerOptions): (
  envelope: EventBridgeEnvelope,
) => Promise<void> {
  return eventHandler({
    receive: async (event) => {
      if (event.source === settingsSource) {
        await moveSubscriber(novu(), event.detail);
      }
      for (const each of triggersFor(event, shellUrl, sendsEmail)) {
        await trigger(novu(), each);
      }
    },
  });
}
