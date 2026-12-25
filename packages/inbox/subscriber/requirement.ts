/**
 * Who a `Requirement not yet booked` Event is told to, and what: the
 * Worker, found as `owner` of their Worker by FGA's ListUsers (ADR 0072),
 * and every one of their Approvers at that moment, found as a request's
 * are: `account_approver` on the Worker, less the Worker, or, if that's
 * nobody, every Administrator, less the Worker, instead. Time decides that
 * the reminder is due and works out its figures, the rule's sentence and
 * the paths to open; the Inbox only words them.
 */

import type { RequirementNotYetBookedEvent } from "@poc/events";
import type { UserLister } from "@poc/fga";

import { approversOf, keys } from "./recipients.ts";
import { parts } from "./time-off.ts";

/** What `time-off` carries in a Requirement reminder's payload's `data`. */
export interface RequirementNotificationData {
  app: "time";
  /** Where it opens in Time: My time off, or the Worker's page in Team. */
  path: string;
  workerId: string;
}

/** One User's Notification that a Requirement is still not booked. */
export interface RequirementNotification {
  /** The recipient: their email, trimmed and lowercased (ADR 0021). */
  to: string;
  subject: string;
  body: string;
  data: RequirementNotificationData;
}

/**
 * The Notifications a `Requirement not yet booked` makes: to each `owner`
 * of the Worker, subject "Your Annual leave not yet booked", "Your Annual
 * leave has nothing booked yet for 3 weeks in one go between 1 May and 30
 * Sep. The last day it could start is 10 September.", opening the
 * Event's Worker path; and to each Approver, "Mia Jensen’s Annual leave
 * …", opening its Approvers' path. Where the Season runs past the end of
 * the Leave year it's for, that year is named: "… Annual leave for the
 * year to 31 August 2027 has …". An Event with `stillToBook`, for a
 * Requirement of a total, is worded by it instead, whether or not some is
 * booked: subject "Your Annual leave still to book", "Your Annual leave
 * still needs 1.5 weeks booked for 4 weeks in the Leave year. The last day
 * it could start and still fit is 10 August.". The last start's year is never given: a
 * reminder comes at most 28 days before it. Nobody is nudged. Throws
 * whatever FGA throws, so the Event is retried.
 */
export async function requirementNotifications(
  event: RequirementNotYetBookedEvent,
  users: UserLister,
): Promise<RequirementNotification[]> {
  const {
    workerId,
    workerName,
    typeName,
    leaveYear,
    rule,
    season,
    stillToBook,
    lastStart,
    paths,
  } = event.detail;
  const worker = `worker:${workerId}`;
  const owners = keys(await users.usersOf(worker, "owner"), new Set());
  const approvers = await approversOf(workerId, users, new Set(owners));

  const type = typeName.trim() || "time off";
  const end = parts(leaveYear.lastDay);
  const forYear =
    season && season.lastDay > leaveYear.lastDay
      ? ` for the year to ${end.day} ${end.month} ${end.year}`
      : "";
  const start = parts(lastStart);
  const day = `${start.day} ${start.month}`;
  const said = stillToBook
    ? `${type}${forYear} still needs ${stillToBook} booked for ${rule}. The last day it could start and still fit is ${day}.`
    : `${type}${forYear} has nothing booked yet for ${rule}. The last day it could start is ${day}.`;
  const subject = `${type} ${stillToBook ? "still to book" : "not yet booked"}`;
  const name = workerName.trim() || "A Worker";

  return [
    ...owners.map((to) => ({
      to,
      subject: `Your ${subject}`,
      body: `Your ${said}`,
      data: { app: "time" as const, path: paths.worker, workerId },
    })),
    ...approvers.map((to) => ({
      to,
      subject: `${name}’s ${subject}`,
      body: `${name}’s ${said}`,
      data: { app: "time" as const, path: paths.approvers, workerId },
    })),
  ];
}
