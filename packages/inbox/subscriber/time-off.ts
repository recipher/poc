/**
 * Who a Time off Event is told to, and what (ADR 0072): the Approvers of a
 * Worker who asks for Leave, at each Approval step it reaches (ADR 0126),
 * and in each reminder while it waits there, and the Worker of what someone
 * else does to their Time off. Requests to decide go on `time-requests`, so
 * that they can be turned off apart from the rest, on `time-off`. Time names
 * nobody in its Events, so the recipients come live from FGA's ListUsers;
 * FGA's silence throws, so the Event is retried. Worded here, in our code, so
 * Novu's step only shows it.
 */

import type {
  ApprovalReminder,
  TimeOffAwaitingApprovalEvent,
  TimeOffDetail,
  TimeOffEvent,
  TimeOffRecord,
} from "@poc/events";
import { reachedReasons, timeOffDetailTypes } from "@poc/events";
import type { UserLister } from "@poc/fga";
import { subscriberId } from "@poc/notifications/server";

import { timeOff as timeOffWorkflow, timeRequests } from "../novu/setup.ts";
import {
  approversOf,
  everyStepApproverOf,
  type FoundNotification,
  keys,
  stepApproversOf,
} from "./recipients.ts";

/** What `time-off` and `time-requests` carry in its payload's `data`. */
export interface TimeOffNotificationData {
  app: "time";
  /** Where it opens in Time: the Worker's page in Team, or My time off. */
  path: string;
  timeOffId: string;
}

/** One User's Notification about a Time off Event. */
export interface TimeOffNotification extends FoundNotification<
  typeof timeOffWorkflow | typeof timeRequests
> {
  data: TimeOffNotificationData;
}

/** The most of a typed reason a Notification gives. */
const reasonLength = 256;

const months = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** An ISO date's parts, its month named. */
export function parts(date: string) {
  const [year, month, day] = date.split("-").map(Number) as [
    number,
    number,
    number,
  ];
  return { year, month: months[month - 1]!, day };
}

/**
 * Its days in words: "3–7 March", "26 February – 3 March", "3 March,
 * morning", "from 3 March"; with the years only when it crosses one or
 * isn't in the year it was written in.
 */
function dates({
  firstDay,
  lastDay,
  startsAfternoon,
  endsMorning,
  updatedAt,
}: TimeOffRecord) {
  const first = parts(firstDay);
  const written = Number(updatedAt.slice(0, 4));
  if (lastDay === null) {
    const year = first.year === written ? "" : ` ${first.year}`;
    return `from ${first.day} ${first.month}${year}`;
  }
  const last = parts(lastDay);
  const years =
    first.year !== last.year || first.year !== written
      ? { first: ` ${first.year}`, last: ` ${last.year}` }
      : { first: "", last: "" };
  if (firstDay === lastDay) {
    const half = startsAfternoon
      ? ", afternoon"
      : endsMorning
        ? ", morning"
        : "";
    return `${first.day} ${first.month}${years.last}${half}`;
  }
  if (first.year !== last.year) {
    return `${first.day} ${first.month}${years.first} – ${last.day} ${last.month}${years.last}`;
  }
  if (first.month !== last.month) {
    return `${first.day} ${first.month} – ${last.day} ${last.month}${years.last}`;
  }
  return `${first.day}–${last.day} ${last.month}${years.last}`;
}

/** "1 day", "5 days"; "1 week", "52 weeks". */
export function many(count: number, one: string) {
  return `${count} ${count === 1 ? one : `${one}s`}`;
}

/**
 * Minutes as hours and minutes (ADR 0086): "37h 30m", "4h" with no
 * minutes, "45m" under an hour.
 */
export function hoursText(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest}m`;
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}

/**
 * Its count, in brackets, or nothing while it's Open. In `hours` (ADR
 * 0086) it's its minutes: "(37h 30m)". In `weeks` (ADR 0084) its days are
 * calendar days, seven to a week: "(52 weeks)", "(1 week 5 days)". In
 * `calendarDays` (ADR 0103) it says so: "(15 calendar days)";
 * otherwise Working days, as when the Event has no unit, or is in hours
 * but carries no minutes, as one from a publisher a deploy behind. Nothing
 * in a unit the Inbox doesn't know, as from a Time a deploy ahead.
 */
function counted(
  { days, minutes }: TimeOffRecord,
  unit: TimeOffDetail["unit"],
) {
  if (unit === "hours" && minutes != null) return ` (${hoursText(minutes)})`;
  if (days === null || unit === "other") return "";
  if (unit === "calendarDays") return ` (${many(days, "calendar day")})`;
  if (days === 0.5) return " (half a day)";
  if (unit !== "weeks" || days < 7) return ` (${many(days, "day")})`;
  const weeks = Math.floor(days / 7);
  const rest = days % 7;
  const extra = rest === 0 ? "" : ` ${many(rest, "day")}`;
  return ` (${many(weeks, "week")}${extra})`;
}

/** A typed reason, trimmed and cut to 256 characters, or nothing. */
export function reasonGiven(reason: string | undefined) {
  const trimmed = reason?.trim();
  if (!trimmed) return "";
  const cut =
    trimmed.length > reasonLength
      ? `${trimmed.slice(0, reasonLength - 1)}…`
      : trimmed;
  return ` Reason: ${cut}`;
}

/** The fields that say when Time off is, and how much of it there is. */
const datesOrDays = [
  "firstDay",
  "lastDay",
  "startsAfternoon",
  "endsMorning",
  "days",
  "minutes",
];

/** Whether System's change left a request no step to pass (ADR 0126). */
const approvedBySystem = ({ by, timeOff, before }: TimeOffDetail) =>
  by.id === "system" &&
  before?.state === "requested" &&
  timeOff.state === "approved";

/**
 * Whether the Worker is told, of what they didn't do themself. Of System's,
 * only that a request is approved; of a request still waiting, only that it
 * was made for them or that its dates or days changed, never that a step was
 * passed.
 */
function tellsWorker({ detailType, detail }: TimeOffEvent) {
  if (detail.by.id === "system") return approvedBySystem(detail);
  if (!detail.approval || detailType === timeOffDetailTypes.added) return true;
  const before = detail.before ?? {};
  return datesOrDays.some((field) => Object.hasOwn(before, field));
}

/** What someone else did to the Worker's Time off, as told to them. */
function toWorker(event: TimeOffEvent, type: string): string {
  const { by, timeOff, before, unit } = event.detail;
  const when = dates(timeOff);
  if (approvedBySystem(event.detail)) {
    return `Your ${type}, ${when}${counted(timeOff, unit)}, is approved: it needs no more approvals.`;
  }
  if (event.detailType === timeOffDetailTypes.added) {
    const did = timeOff.state === "requested" ? "requested" : "recorded";
    return `${by.name} ${did} ${type} for you, ${when}${counted(timeOff, unit)}.`;
  }
  const was = before?.state;
  if (typeof was === "string" && was !== timeOff.state) {
    const did =
      {
        approved: "approved",
        declined: "declined",
        cancelled: "cancelled",
      }[timeOff.state] ?? "changed";
    // Only calendar days are counted here, so they aren't read as Working days.
    const count = unit === "calendarDays" ? counted(timeOff, unit) : "";
    return `${by.name} ${did} your ${type}, ${when}${count}.`;
  }
  if (before && Object.hasOwn(before, "lastDay") && before.lastDay === null) {
    return `${by.name} ended your ${type}, ${when}${counted(timeOff, unit)}.`;
  }
  return `${by.name} corrected your ${type}, now ${when}${counted(timeOff, unit)}.`;
}

/**
 * A request as told to the Approvers of the step it reached (ADR 0126), by
 * why it did. One added by anyone but the Worker was made for them, whatever
 * steps that passed.
 */
function toStepApprovers(
  { detailType, detail }: TimeOffEvent,
  type: string,
  byWorker: boolean,
): string {
  const { by, timeOff, approval, workerName, unit } = detail;
  const worker = workerName?.trim() || (byWorker ? by.name : "A Worker");
  const when = `${dates(timeOff)}${counted(timeOff, unit)}`;
  if (detailType === timeOffDetailTypes.added && !byWorker) {
    return `${by.name} requested ${type} for ${worker}, ${when}.`;
  }
  switch (reachedReasons.find((known) => known === approval?.reason)) {
    case "asked":
      return `${worker} asks for ${type}, ${when}.`;
    case "step_passed":
      return `${worker} asks for ${type}, ${when}. An earlier step has been passed.`;
    case "started_again":
      return `${worker}’s request for ${type} changed, and its approvals start again. It’s now ${when}.`;
    case "length_changed":
      return `${worker}’s request for ${type} changed length. It’s now ${when}.`;
    default:
      return `${worker}’s request for ${type}, ${when}, needs a decision.`;
  }
}

/** The Notifications to Approvers about a request, opening it in Team. */
const toApprovers = (
  approvers: string[],
  { id, workerId }: TimeOffRecord,
  subject: string,
  body: string,
): TimeOffNotification[] =>
  approvers.map((to) => ({
    workflow: timeRequests,
    to,
    subject,
    body,
    data: {
      app: "time",
      path: `/team/${workerId}?timeoff=${id}`,
      timeOffId: id,
    },
  }));

/** Added when a request is told to Administrators as nobody else may pass it. */
const nobodyElse = " Nobody else can decide it.";

/**
 * The Notifications a `Time off awaiting approval` makes, one for each User
 * `everyStepApproverOf` gives: that the request still needs a decision, and,
 * in the reminder before the Leave starts, that it starts soon. It never says
 * in how many days, as the Event may be handled late. Throws whatever FGA
 * throws, so the Event is retried.
 */
export async function awaitingApprovalNotifications(
  { detail }: TimeOffAwaitingApprovalEvent,
  users: UserLister,
): Promise<TimeOffNotification[]> {
  const { timeOff, approval, reminder, workerName, typeName, unit } = detail;
  const owners = await users.usersOf(`worker:${timeOff.workerId}`, "owner");
  const { approvers, onlyAdministrators } = await everyStepApproverOf(
    timeOff.workerId,
    approval,
    users,
    keys(owners, new Set()),
  );
  const worker = workerName.trim() || "A Worker";
  const type = typeName.trim() || "time off";
  const soon =
    reminder === ("before_start" satisfies ApprovalReminder)
      ? ", and starts soon"
      : "";
  const body = `${worker}’s request for ${type}, ${dates(timeOff)}${counted(timeOff, unit)}, still needs a decision${soon}.`;
  return toApprovers(
    approvers,
    timeOff,
    "A request still needs you",
    onlyAdministrators ? `${body}${nobodyElse}` : body,
  );
}

/**
 * The Notifications a `Time off added` or `Time off changed` makes, one per
 * User told:
 *
 * - **A request needs you**: when the Event says it brought the request to
 *   an Approval step, to those `stepApproversOf` gives. From a Time that
 *   doesn't say where its approval is, only for Time off added as Requested,
 *   to the Worker's Approvers `approversOf` gives, but the Worker.
 * - **The Worker** (`owner` of the Worker) is told of every Change another
 *   User makes: recorded for them, approved, declined, cancelled, corrected
 *   or ended, with any reason typed; but not of a step passed. Before they
 *   have a User, it waits under their email.
 *
 * Nobody is told of the Author's own action. System's tells a step's
 * Approvers as anyone's does, and the Worker only that it left their request
 * approved; FGA isn't asked about the rest.
 * Throws whatever FGA throws, so the Event is retried.
 */
export async function timeOffNotifications(
  event: TimeOffEvent,
  users: UserLister,
): Promise<TimeOffNotification[]> {
  const { by, timeOff, reason, approval, typeName, unit } = event.detail;
  const reachedStep = approval?.reason !== undefined;
  const mayTellWorker = tellsWorker(event);
  if (!reachedStep && !mayTellWorker) return [];
  const author = subscriberId(by.email);
  const worker = `worker:${timeOff.workerId}`;
  const type = typeName?.trim() || "time off";
  const owners = keys(await users.usersOf(worker, "owner"), new Set());
  const byWorker = owners.includes(author);

  const told: TimeOffNotification[] = [];
  const needs = (approvers: string[], body: string) => {
    told.push(...toApprovers(approvers, timeOff, "A request needs you", body));
  };
  if (reachedStep) {
    const { approvers, onlyAdministrators } = await stepApproversOf(
      timeOff.workerId,
      approval,
      users,
      { less: owners, author },
    );
    const body = toStepApprovers(event, type, byWorker);
    needs(approvers, onlyAdministrators ? `${body}${nobodyElse}` : body);
  } else if (
    !approval &&
    event.detailType === timeOffDetailTypes.added &&
    timeOff.state === "requested"
  ) {
    needs(
      await approversOf(timeOff.workerId, users, new Set([...owners, author])),
      `${by.name} asks for ${type}, ${dates(timeOff)}${counted(timeOff, unit)}.`,
    );
  }

  if (mayTellWorker && !byWorker) {
    const body = `${toWorker(event, type)}${reasonGiven(reason)}`;
    for (const to of owners) {
      told.push({
        workflow: timeOffWorkflow,
        to,
        subject: `Your ${type}`,
        body,
        data: {
          app: "time",
          path: `/my-time-off?timeoff=${timeOff.id}`,
          timeOffId: timeOff.id,
        },
      });
    }
  }
  return told;
}
