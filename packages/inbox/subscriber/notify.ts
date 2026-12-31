/**
 * How the Inbox tells Users what happened (ADRs 0019, 0020, 0021):
 * `InboxSubscriber` hears Worker's and Account's Events and, for each,
 * triggers the App's own workflow in Novu (`worker-changed` or
 * `account-changed`, ADR 0032) once per Owner to tell, worded by
 * `wording.ts`; Holidays' `Sync finished`, for which it triggers
 * `holidays-sync-finished` for the Administrator who started the Sync,
 * worded by `sync.ts`; Settings' `Email changed`, for which it moves
 * the User's subscriber and tells their old email (ADR 0031,
 * `email-change.ts`); and Settings' `Email change refused`, for which it
 * triggers `email-change-refused` for whoever asked (ADR 0042, worded by
 * `email-change-refused.ts`); and Time's `Time off added` and `Time off
 * changed`, for which it triggers `time-requests` for the Approvers of a
 * request and `time-off` for the Worker whose Time off someone else changed,
 * found by FGA's ListUsers (ADR 0072, `time-off.ts`), and Time's `Time off
 * awaiting approval`, for which it triggers `time-requests` for everyone who
 * may pass the request's step (ADR 0126, `time-off.ts`), and Time's `Approval
 * workflow changed`, for which it triggers `account-changed` for the Account
 * Owner (`approval-workflow.ts`), and Time's `Carry-over expiring`,
 * for which it triggers `time-off` for the Worker alone (ADR 0074,
 * `carry-over.ts`), and Time's `Requirement not yet booked`, for which it
 * triggers `time-off` for the Worker and their Approvers
 * (`requirement.ts`), and Time's `Working pattern added`, `changed` and
 * `removed`, for which it triggers `time-off` for the Worker when someone
 * else made the change (`working-pattern.ts`), and Time's `Timesheet day changed`, for which it
 * triggers `time-off` for the Worker when someone else saved the day
 * (`timesheet.ts`), and Time's `Timesheet missing`, for which it triggers
 * `time-off` for the Worker alone (ADR 0079, `timesheet.ts`); and Files'
 * Events, for which it triggers `files-changed` or `files-critical` for those
 * on either side of a Transfer or File request and Administrators (ADR 0116,
 * `files.ts`); and Entities' about membership, an Overseas basis and a
 * Bulk generation that ended, for which it triggers `access-given` for
 * whoever was added, and `entities-changed` for the rest (ADR 0116, `entities.ts`).
 */

import { writerPaused } from "@poc/auth/maintenance";
import {
  accountSource,
  approvalWorkflowChangedDetailType,
  type ApprovalWorkflowChangedEvent,
  carryOverExpiringDetailType,
  type CarryOverExpiringEvent,
  entitiesSource,
  type Event,
  filesSource,
  holidaysDetailTypes,
  type HolidaysEvent,
  owningAppDetailTypes,
  requirementNotYetBookedDetailType,
  type RequirementNotYetBookedEvent,
  isNoteAddedEvent,
  isOwningAppRecordEvent,
  settingsDetailTypes,
  settingsSource,
  shellSource,
  timeOffAwaitingApprovalDetailType,
  type TimeOffAwaitingApprovalEvent,
  timeOffDetailTypes,
  type TimeOffEvent,
  timesheetDayChangedDetailType,
  type TimesheetDayChangedEvent,
  timesheetMissingDetailType,
  type TimesheetMissingEvent,
  timeSource,
  workingPatternDetailTypes,
  type WorkingPatternEvent,
} from "@poc/events";
import {
  bufferedHandler,
  type BufferedOptions,
  eventHandler,
  type SqsBatch,
  type SqsBatchResponse,
} from "@poc/events/server";
import type { UserLister } from "@poc/fga";
import { shellHref } from "@poc/frame/shell";

import type { NovuEnvironment } from "../novu/api.ts";
import {
  accountChanged,
  emailChangeRefused,
  holidaysSyncFinished,
  timeOff,
  workerChanged,
} from "../novu/setup.ts";
import { type Trigger, trigger } from "../novu/trigger.ts";
import { approvalWorkflowNotifications } from "./approval-workflow.ts";
import { carryOverNotifications } from "./carry-over.ts";
import { emailChangedTrigger, moveSubscriber } from "./email-change.ts";
import { emailChangeRefusedNotification } from "./email-change-refused.ts";
import { entitiesNotifications } from "./entities.ts";
import { filesNotifications } from "./files.ts";
import { requirementNotifications } from "./requirement.ts";
import { syncNotification } from "./sync.ts";
import {
  awaitingApprovalNotifications,
  timeOffNotifications,
} from "./time-off.ts";
import {
  timesheetDayNotifications,
  timesheetMissingNotifications,
} from "./timesheet.ts";
import { notificationsAbout } from "./wording.ts";
import { workingPatternNotifications } from "./working-pattern.ts";

export interface NotificationsHandlerOptions extends Partial<BufferedOptions> {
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
  /**
   * FGA's ListUsers, through the Inbox's own read-only client, read when
   * the first of Time's, Files' or Entities' Events arrives: who to tell (ADR 0072).
   */
  users: () => UserLister;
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
 * The Notifications an Event makes: a record Event's to each Owner told,
 * each identified by the Event's id and the recipient (ADR 0020); a Sync's
 * to the Administrator who started it, identified by the Sync's id.
 */
function notificationTriggers(
  event: Event | HolidaysEvent,
  shell: () => string,
): Trigger[] {
  if (isOwningAppRecordEvent(event)) {
    const workflow =
      event.source === accountSource ? accountChanged : workerChanged;
    return notificationsAbout(event).map(({ to, subject, body, data }) => ({
      workflow,
      to,
      transactionId: `${event.detail.id}:${to}`,
      payload: notificationPayload(shell(), { subject, body, data }),
    }));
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

/** Whether a Time Event is a reminder that a Carry-over is to expire. */
function isCarryOverExpiring(event: {
  detailType: string;
}): event is CarryOverExpiringEvent {
  return event.detailType === carryOverExpiringDetailType;
}

/** Whether a Time Event is a reminder of a Requirement not yet booked. */
function isRequirementNotYetBooked(event: {
  detailType: string;
}): event is RequirementNotYetBookedEvent {
  return event.detailType === requirementNotYetBookedDetailType;
}

/** Whether a Time Event is a reminder of a request awaiting approval. */
function isTimeOffAwaitingApproval(event: {
  detailType: string;
}): event is TimeOffAwaitingApprovalEvent {
  return event.detailType === timeOffAwaitingApprovalDetailType;
}

/** Whether a Time Event is an Account's Approval workflow changed. */
function isApprovalWorkflowChanged(event: {
  detailType: string;
}): event is ApprovalWorkflowChangedEvent {
  return event.detailType === approvalWorkflowChangedDetailType;
}

/** Whether a Time Event is Time off added or changed. */
function isTimeOffChange(event: { detailType: string }): event is TimeOffEvent {
  return (Object.values(timeOffDetailTypes) as string[]).includes(
    event.detailType,
  );
}

/** Whether a Time Event is a Working pattern added, changed or removed. */
function isWorkingPatternChange(event: {
  detailType: string;
}): event is WorkingPatternEvent {
  return (Object.values(workingPatternDetailTypes) as string[]).includes(
    event.detailType,
  );
}

/** Whether a Time Event is a Timesheet day saved. */
function isTimesheetDayChanged(event: {
  detailType: string;
}): event is TimesheetDayChangedEvent {
  return event.detailType === timesheetDayChangedDetailType;
}

/** Whether a Time Event is a reminder of Missing Timesheet days. */
function isTimesheetMissing(event: {
  detailType: string;
}): event is TimesheetMissingEvent {
  return event.detailType === timesheetMissingDetailType;
}

/**
 * `InboxSubscriber`'s Lambda handler: takes a batch from its queue
 * (`bufferedHandler`, ADR 0048), validates each record's EventBridge
 * envelope and triggers a Notification for each User the Event's Change is
 * told to, in turn. For an Email change it moves the User's subscriber, then
 * emails the old address, identified by the change's id, on a stage that
 * sends email only. The first failure fails the whole Event, not the rest of
 * its batch, so it's retried, then lands in `InboxFailedEvents`; a retry
 * repeats every step, triggering the earlier Users again with the same
 * `transactionId`, which Novu ignores. While the Inbox, or the suite, is
 * under Maintenance, it hands each batch back, so its Notifications wait in
 * the queue rather than being dropped.
 */
export function notificationsHandler({
  novu,
  shellUrl,
  sendsEmail,
  users,
  paused = writerPaused("inbox"),
  sqs,
  queueUrl,
}: NotificationsHandlerOptions): (
  batch: SqsBatch,
) => Promise<SqsBatchResponse> {
  const handle = eventHandler({
    receive: async (event) => {
      // Page views are Service's alone (ADR 0037): the Inbox's rule doesn't
      // name the Shell's source, so only a misrouted one gets here.
      if (event.source === shellSource) {
        console.warn(
          `Acknowledged "${event.detailType}" from ${event.source}: the Inbox tells nobody about it`,
        );
        return;
      }
      // A Note added only nudges the record's open pages: nobody is told.
      if (isNoteAddedEvent(event)) return;
      // Settings' to act on, and email about (ADR 0042): it's no Change.
      if (event.detailType === owningAppDetailTypes.emailChangeRequested) {
        return;
      }
      // Told to whoever asked, under the request's id (ADR 0042).
      if (event.detailType === settingsDetailTypes.emailChangeRefused) {
        const notification = emailChangeRefusedNotification(event);
        if (!notification) return;
        const { to, ...told } = notification;
        await trigger(novu(), {
          workflow: emailChangeRefused,
          to,
          transactionId: event.detail.id,
          payload: notificationPayload(shellUrl(), told),
        });
        return;
      }
      // Time's: a request to its Approvers, what others do to Time off or
      // a Working pattern to its Worker, a Timesheet day someone else saved
      // to its Worker, and a
      // Carry-over about to expire and Missing Timesheet days to its Worker
      // alone (ADRs 0074, 0079), a Requirement not yet booked to its Worker
      // and their Approvers, a request awaiting approval to whoever may pass
      // its step and an Approval workflow changed to the Account Owner (ADR
      // 0126), never Time off announced again nor a Type's Events,
      // which the Inbox's rule doesn't name, so only a misrouted one gets
      // here (ADR 0072).
      if (event.source === timeSource) {
        // Each on `time-off`, but those that name another workflow.
        let notifications: (Notification & {
          to: string;
          workflow?: string;
        })[];
        if (isCarryOverExpiring(event)) {
          notifications = await carryOverNotifications(event, users());
        } else if (isRequirementNotYetBooked(event)) {
          notifications = await requirementNotifications(event, users());
        } else if (isTimeOffChange(event)) {
          notifications = await timeOffNotifications(event, users());
        } else if (isTimeOffAwaitingApproval(event)) {
          notifications = await awaitingApprovalNotifications(event, users());
        } else if (isApprovalWorkflowChanged(event)) {
          notifications = await approvalWorkflowNotifications(event, users());
        } else if (isWorkingPatternChange(event)) {
          notifications = await workingPatternNotifications(event, users());
        } else if (isTimesheetDayChanged(event)) {
          notifications = await timesheetDayNotifications(event, users());
        } else if (isTimesheetMissing(event)) {
          notifications = await timesheetMissingNotifications(event, users());
        } else return;
        for (const { workflow = timeOff, to, ...told } of notifications) {
          await trigger(novu(), {
            workflow,
            to,
            transactionId: `${event.detail.id}:${to}`,
            payload: notificationPayload(shellUrl(), told),
          });
        }
        return;
      }
      // Files': to those on either side, or Administrators. Entities': to
      // whoever was added, those they join, or Administrators (ADR 0116).
      if (event.source === filesSource || event.source === entitiesSource) {
        const notifications =
          event.source === filesSource
            ? await filesNotifications(event, users())
            : await entitiesNotifications(event, users());
        for (const { workflow, to, ...told } of notifications) {
          await trigger(novu(), {
            workflow,
            to,
            transactionId: `${event.detail.id}:${to}`,
            payload: notificationPayload(shellUrl(), told),
          });
        }
        return;
      }
      if (event.source === settingsSource) {
        await moveSubscriber(novu(), event.detail);
        if (sendsEmail()) {
          await trigger(novu(), emailChangedTrigger(event.detail));
        }
        return;
      }
      // Nobody is told about an Account announced again, which only refills
      // Copies (ADR 0045), nor about a Country-year's snapshot (ADR 0055) or
      // a Working week from Holidays (ADR 0122), which are for Copies and
      // which the Inbox's rule doesn't name, so only a misrouted one gets
      // here.
      if (
        !isOwningAppRecordEvent(event) &&
        event.detailType !== holidaysDetailTypes.syncFinished
      )
        return;
      for (const each of notificationTriggers(event, shellUrl)) {
        await trigger(novu(), each);
      }
    },
  });
  return bufferedHandler(handle, { paused, sqs, queueUrl });
}
