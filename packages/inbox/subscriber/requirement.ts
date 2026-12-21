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
import { platform, type UserLister } from "@poc/fga";
import { subscriberId } from "@poc/notifications/server";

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

/** Emails as keys (ADR 0021), each once, less those in `less`. */
function keys(emails: string[], less: Set<string>) {
  const kept = emails.map(subscriberId).filter((key) => key && !less.has(key));
  return [...new Set(kept)];
}

/**
 * The Notifications a `Requirement not yet booked` makes: to each `owner`
 * of the Worker, subject "Your Annual leave not yet booked", "Your Annual
 * leave has nothing booked yet for 3 weeks in one go between 1 May and 30
 * Sep. The last day it could start is 10 September.", opening the
 * Event's Worker path; and to each Approver, "Mia Jensen's Annual leave
 * …", opening its Approvers' path. Where the Season runs past the end of
 * the Leave year it's for, that year is named: "… Annual leave for the
 * year to 31 August 2027 has …". The last start's year is never given: a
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
    lastStart,
    paths,
  } = event.detail;
  const worker = `worker:${workerId}`;
  const owners = keys(await users.usersOf(worker, "owner"), new Set());
  const notOwners = new Set(owners);
  let approvers = keys(
    await users.usersOf(worker, "account_approver"),
    notOwners,
  );
  if (approvers.length === 0) {
    approvers = keys(await users.usersOf(platform, "administrator"), notOwners);
  }

  const type = typeName.trim() || "time off";
  const end = parts(leaveYear.lastDay);
  const forYear =
    season && season.lastDay > leaveYear.lastDay
      ? ` for the year to ${end.day} ${end.month} ${end.year}`
      : "";
  const start = parts(lastStart);
  const said = `${type}${forYear} has nothing booked yet for ${rule}. The last day it could start is ${start.day} ${start.month}.`;
  const name = workerName.trim() || "A Worker";

  return [
    ...owners.map((to) => ({
      to,
      subject: `Your ${type} not yet booked`,
      body: `Your ${said}`,
      data: { app: "time" as const, path: paths.worker, workerId },
    })),
    ...approvers.map((to) => ({
      to,
      subject: `${name}'s ${type} not yet booked`,
      body: `${name}'s ${said}`,
      data: { app: "time" as const, path: paths.approvers, workerId },
    })),
  ];
}
