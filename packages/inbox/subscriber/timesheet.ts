/**
 * Who a `Timesheet day changed` is told to, and what: the Worker, found as
 * `owner` of their Worker by FGA's ListUsers (ADR 0072), of a day someone
 * else saved for them, a first record or a Correction. Their own saves
 * notify nobody, and Approvers are never told. And a `Timesheet missing`
 * (ADR 0079): the Worker alone, of the days Time reminds them of. Time
 * decides which days are Missing and reminds each once; the Inbox only
 * words them.
 */

import type {
  TimesheetDayChangedEvent,
  TimesheetMissingEvent,
} from "@poc/events";
import type { UserLister } from "@poc/fga";
import { subscriberId } from "@poc/notifications/server";

import { parts, reasonGiven } from "./time-off.ts";

/** What `time-off` carries in a Missing days reminder's payload's `data`. */
export interface TimesheetMissingNotificationData {
  app: "time";
  /** Where it opens in Time: the first day's week in My timesheet. */
  path: string;
  /** The days reminded, oldest first. */
  dates: string[];
}

/** What `time-off` carries in a Timesheet day's payload's `data`. */
export interface TimesheetNotificationData {
  app: "time";
  /** Where it opens in Time: the day's week in My timesheet. */
  path: string;
  /** The day saved. */
  date: string;
}

/** The Worker's Notification that someone else saved a day of theirs. */
export interface TimesheetNotification {
  /** The recipient: their email, trimmed and lowercased (ADR 0021). */
  to: string;
  subject: string;
  body: string;
  data: TimesheetNotificationData;
}

/** The Worker's Notification of their days Missing. */
export interface TimesheetMissingNotification {
  /** The recipient: their email, trimmed and lowercased (ADR 0021). */
  to: string;
  subject: string;
  body: string;
  data: TimesheetMissingNotificationData;
}

/**
 * Who a Worker's Timesheet Notifications go to: each `owner` of the Worker
 * with `workerId`, by FGA's ListUsers (ADR 0072), as a subscriber id, once
 * each. Throws whatever FGA throws.
 */
async function ownersOf(workerId: string, users: UserLister) {
  const owners = await users.usersOf(`worker:${workerId}`, "owner");
  return [...new Set(owners.map(subscriberId).filter(Boolean))];
}

/** The Monday of an ISO date's week, as an ISO date. */
function mondayOf(date: string) {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  return day.toISOString().slice(0, 10);
}

/**
 * The day in words, "3 March", with its year only when it isn't the year
 * it was saved in.
 */
function dayOf(date: string, updatedAt: string) {
  const { year, month, day } = parts(date);
  return year === Number(updatedAt.slice(0, 4))
    ? `${day} ${month}`
    : `${day} ${month} ${year}`;
}

/**
 * What was done to the day: recorded, when it had no record before;
 * corrected, when it's a Correction, which always has a reason (ADR 0080);
 * otherwise changed, before the Correction line.
 */
function done({ before, reason }: TimesheetDayChangedEvent["detail"]) {
  if (!before) return "recorded";
  return reason?.trim() ? "corrected" : "changed";
}

/**
 * The Notifications a `Timesheet day changed` makes: one to each `owner`
 * of the Worker, "Priya Shah corrected your timesheet for 3 March.
 * Reason: …", on the `time-off` workflow, opening the day's week in My
 * timesheet. Nobody is told when the Author is the Worker, and nobody at
 * all of System's, for which FGA isn't asked. Before the Worker has a
 * User, it waits under their email. Throws whatever FGA throws, so the
 * Event is retried.
 */
export async function timesheetDayNotifications(
  event: TimesheetDayChangedEvent,
  users: UserLister,
): Promise<TimesheetNotification[]> {
  const { by, timesheetDay, reason } = event.detail;
  if (by.id === "system") return [];
  const { workerId, date } = timesheetDay;
  const to = await ownersOf(workerId, users);
  if (to.includes(subscriberId(by.email))) return [];
  const when = dayOf(date, timesheetDay.updatedAt);
  const body = `${by.name} ${done(event.detail)} your timesheet for ${when}.${reasonGiven(reason)}`;
  return to.map((each) => ({
    to: each,
    subject: "Your timesheet",
    body,
    data: {
      app: "time",
      path: `/my-timesheet?week=${mondayOf(date)}`,
      date,
    },
  }));
}

/**
 * Days in words, oldest first: "3 March", "3 March and 4 March", "26
 * February, 1 March and 2 March", each with its year only when they cross
 * one ("31 December 2026 and 1 January 2027").
 */
function daysText(dates: readonly string[]) {
  const years = new Set(dates.map((date) => parts(date).year));
  const words = dates.map((date) => {
    const { year, month, day } = parts(date);
    return years.size > 1 ? `${day} ${month} ${year}` : `${day} ${month}`;
  });
  const last = words.pop()!;
  return words.length > 0 ? `${words.join(", ")} and ${last}` : last;
}

/**
 * The Notifications a `Timesheet missing` makes: one to each `owner` of
 * the Worker, "Your timesheet has nothing recorded for 11 June and 12
 * June.", on the `time-off` workflow, opening the first day's week in My
 * timesheet. Never an Approver (ADR 0079). Throws whatever FGA throws, so
 * the Event is retried.
 */
export async function timesheetMissingNotifications(
  event: TimesheetMissingEvent,
  users: UserLister,
): Promise<TimesheetMissingNotification[]> {
  const { workerId, dates } = event.detail;
  const to = await ownersOf(workerId, users);
  const body = `Your timesheet has nothing recorded for ${daysText(dates)}.`;
  return to.map((each) => ({
    to: each,
    subject: "Your timesheet",
    body,
    data: {
      app: "time",
      path: `/my-timesheet?week=${mondayOf(dates[0]!)}`,
      dates: [...dates],
    },
  }));
}
