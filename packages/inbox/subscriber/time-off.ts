/**
 * Who a Time off Event is told to, and what (ADR 0072): the Approvers of a
 * Worker who asks for Leave, and the Worker of what someone else does to
 * their Time off. Time names nobody in its Events, so the recipients come
 * live from FGA's ListUsers; FGA's silence throws, so the Event is retried.
 * Worded here, in our code, so Novu's step only shows it.
 */

import type { TimeOffDetail, TimeOffEvent, TimeOffRecord } from "@poc/events";
import { timeOffDetailTypes } from "@poc/events";
import type { UserLister } from "@poc/fga";
import { subscriberId } from "@poc/notifications/server";

import { approversOf, keys } from "./recipients.ts";

/** What `time-off` carries in its payload's `data`. */
export interface TimeOffNotificationData {
  app: "time";
  /** Where it opens in Time: the Worker's page in Team, or My time off. */
  path: string;
  timeOffId: string;
}

/** One User's Notification about a Time off Event. */
export interface TimeOffNotification {
  /** The recipient: their email, trimmed and lowercased (ADR 0021). */
  to: string;
  subject: string;
  body: string;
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

/** What someone else did to the Worker's Time off, as told to them. */
function toWorker(event: TimeOffEvent, type: string): string {
  const { by, timeOff, before, unit } = event.detail;
  const when = dates(timeOff);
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
 * The Notifications a `Time off added` or `Time off changed` makes, one per
 * User told:
 *
 * - **A request needs you**: only for Time off added as Requested, to every
 *   `account_approver` of the Worker but the Worker; if that's nobody, to
 *   every Administrator but the Worker instead, never both.
 * - **The Worker** (`owner` of the Worker) is told of every Change another
 *   User makes: recorded for them, approved, declined, cancelled, corrected
 *   or ended, with any reason typed. Before they have a User, it waits
 *   under their email.
 *
 * Nobody is told of the Author's own action, and nobody at all of System's.
 * Throws whatever FGA throws, so the Event is retried.
 */
export async function timeOffNotifications(
  event: TimeOffEvent,
  users: UserLister,
): Promise<TimeOffNotification[]> {
  const { by, timeOff, reason, typeName, unit } = event.detail;
  if (by.id === "system") return [];
  const author = subscriberId(by.email);
  const worker = `worker:${timeOff.workerId}`;
  const type = typeName?.trim() || "time off";
  const owners = keys(await users.usersOf(worker, "owner"), new Set());
  const notOwnerOrAuthor = new Set([...owners, author]);

  const told: TimeOffNotification[] = [];
  const asked =
    event.detailType === timeOffDetailTypes.added &&
    timeOff.state === "requested";
  if (asked) {
    const approvers = await approversOf(
      timeOff.workerId,
      users,
      notOwnerOrAuthor,
    );
    const body = `${by.name} asks for ${type}, ${dates(timeOff)}${counted(timeOff, unit)}.`;
    for (const to of approvers) {
      told.push({
        to,
        subject: "A request needs you",
        body,
        data: {
          app: "time",
          path: `/team/${timeOff.workerId}?timeoff=${timeOff.id}`,
          timeOffId: timeOff.id,
        },
      });
    }
  }

  if (!owners.includes(author)) {
    const body = `${toWorker(event, type)}${reasonGiven(reason)}`;
    for (const to of owners) {
      told.push({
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
