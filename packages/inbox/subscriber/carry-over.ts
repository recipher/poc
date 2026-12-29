/**
 * Who a `Carry-over expiring` Event is told to, and what (ADR 0074): the
 * Worker alone, found as `owner` of their Worker by FGA's ListUsers (ADR
 * 0072), never an Approver or an Administrator. Time decides that the
 * reminder is due and works out its figures; the Inbox only words them.
 */

import type { CarryOverExpiringEvent } from "@poc/events";
import type { UserLister } from "@poc/fga";
import { subscriberId } from "@poc/notifications/server";

import { hoursText, many, parts } from "./time-off.ts";

/** What `time-off` carries in a Carry-over reminder's payload's `data`. */
export interface CarryOverNotificationData {
  app: "time";
  /** Where it opens in Time: My time off. */
  path: string;
  carryOverId: string;
}

/** The Worker's Notification that their carried-over days are to Lapse. */
export interface CarryOverNotification {
  /** The recipient: their email, trimmed and lowercased (ADR 0021). */
  to: string;
  subject: string;
  body: string;
  data: CarryOverNotificationData;
}

/**
 * The days unused as text, and whether they're plural: "Half a day",
 * "3 days", or `inCalendarDays`, "3 calendar days".
 */
function unusedDaysText(days: number, inCalendarDays: boolean) {
  if (inCalendarDays) {
    return { text: many(days, "calendar day"), plural: days !== 1 };
  }
  if (days === 0.5) return { text: "Half a day", plural: false };
  if (days === 1) return { text: "1 day", plural: false };
  return { text: `${days} days`, plural: true };
}

/**
 * The figure unused as text, and whether it's plural: in a Type counted in
 * hours (ADR 0086), its minutes, "37h 30m", "1h"; otherwise its days,
 * calendar days named as such (ADR 0119). None in a unit the Inbox doesn't
 * know, as from a Time a deploy ahead.
 */
function unusedText({
  unit,
  unusedDays,
  unusedMinutes,
}: CarryOverExpiringEvent["detail"]) {
  if (unit === "other") return undefined;
  if (unit === "hours" && unusedMinutes !== undefined) {
    return { text: hoursText(unusedMinutes), plural: unusedMinutes !== 60 };
  }
  return unusedDaysText(unusedDays!, unit === "calendarDays");
}

/**
 * The Leave year the days were left in, as Time names it: "2026" for one
 * from 1 January to 31 December, otherwise by its last day, "the year to
 * 14 Jul 2027". An Event with only the year it begins in gives that, and one
 * with neither gives none.
 */
function leaveYearText({
  carriedFrom,
  carriedFromYear,
}: CarryOverExpiringEvent["detail"]) {
  if (!carriedFrom) return carriedFromYear?.toString();
  const { firstDay, lastDay } = carriedFrom;
  const { year, month, day } = parts(lastDay);
  if (firstDay === `${year}-01-01` && lastDay === `${year}-12-31`) {
    return `${year}`;
  }
  return `the year to ${day} ${month.slice(0, 3)} ${year}`;
}

/**
 * The Notifications a `Carry-over expiring` makes: one to each `owner` of
 * the Worker, "3 days of Annual leave carried over lapse after 31 March",
 * "37h 30m …" in a Type counted in hours, "3 calendar days …" in one counted
 * in them, "Some Annual leave …" in a unit it doesn't know, or, for Protected
 * days (ADR 0085), "20 days of Annual leave protected by Maternity leave lapse
 * after 31 December". Where the Event names the Leave year the days came
 * from (ADR 0088), "3 days of Annual leave carried from 2026 must be used
 * by 31 December", or "… carried from 2026 and protected by Maternity
 * leave must be used by …", the year named by {@link leaveYearText}.
 * Subject "Your Annual leave carried over", "… carried from 2026" or "…
 * protected by Maternity leave", on the `time-off` workflow, opening My
 * time off. The last day's year is never given: a reminder comes at most 28
 * days before. Throws whatever FGA throws, so the Event is retried.
 */
export async function carryOverNotifications(
  event: CarryOverExpiringEvent,
  users: UserLister,
): Promise<CarryOverNotification[]> {
  const { carryOverId, workerId, typeName, lastDay, protectedBy } =
    event.detail;
  const owners = await users.usersOf(`worker:${workerId}`, "owner");
  const to = [...new Set(owners.map(subscriberId).filter(Boolean))];
  const type = typeName.trim() || "time off";
  const unused = unusedText(event.detail);
  const what = unused ? `${unused.text} of ${type}` : `Some ${type}`;
  const { day, month } = parts(lastDay);
  const protector = protectedBy?.trim()
    ? `protected by ${protectedBy.trim()}`
    : undefined;
  const leaveYear = leaveYearText(event.detail);
  const subject = `Your ${type} ${
    protector ??
    (leaveYear === undefined ? "carried over" : `carried from ${leaveYear}`)
  }`;
  const body =
    leaveYear === undefined
      ? `${what} ${protector ?? "carried over"} ${unused?.plural ? "lapse" : "lapses"} after ${day} ${month}.`
      : `${what} carried from ${leaveYear}${protector ? ` and ${protector}` : ""} must be used by ${day} ${month}.`;
  return to.map((each) => ({
    to: each,
    subject,
    body,
    data: { app: "time", path: "/my-time-off", carryOverId },
  }));
}
