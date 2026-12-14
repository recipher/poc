/**
 * Who a `Timesheet day changed` is told to, and what: the Worker, found as
 * `owner` of their Worker by FGA's ListUsers (ADR 0072), of a day someone
 * else saved for them, a first record or a Correction. Their own saves
 * notify nobody, and Approvers are never told.
 */

import type { TimesheetDayChangedEvent } from "@poc/events";
import type { UserLister } from "@poc/fga";
import { subscriberId } from "@poc/notifications/server";

import { parts, reasonGiven } from "./time-off.ts";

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
  const owners = await users.usersOf(`worker:${workerId}`, "owner");
  const to = [...new Set(owners.map(subscriberId).filter(Boolean))];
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
