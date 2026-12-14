/**
 * Who a `Carry-over expiring` Event is told to, and what (ADR 0074): the
 * Worker alone, found as `owner` of their Worker by FGA's ListUsers (ADR
 * 0072), never an Approver or an Administrator. Time decides that the
 * reminder is due and works out its figures; the Inbox only words them.
 */

import type { CarryOverExpiringEvent } from "@poc/events";
import type { UserLister } from "@poc/fga";
import { subscriberId } from "@poc/notifications/server";

import { parts } from "./time-off.ts";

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

/** The days unused, and whether they're one or many: "Half a day", "3 days". */
function unused(days: number) {
  if (days === 0.5) return { days: "Half a day", many: false };
  if (days === 1) return { days: "1 day", many: false };
  return { days: `${days} days`, many: true };
}

/**
 * The Notifications a `Carry-over expiring` makes: one to each `owner` of
 * the Worker, "3 days of Annual leave carried over lapse after 31 March",
 * on the `time-off` workflow, opening My time off. The year is never
 * given: a reminder comes at most 28 days before. Throws whatever FGA
 * throws, so the Event is retried.
 */
export async function carryOverNotifications(
  event: CarryOverExpiringEvent,
  users: UserLister,
): Promise<CarryOverNotification[]> {
  const { carryOverId, workerId, typeName, unusedDays, lastDay } = event.detail;
  const owners = await users.usersOf(`worker:${workerId}`, "owner");
  const to = [...new Set(owners.map(subscriberId).filter(Boolean))];
  const type = typeName.trim() || "time off";
  const { days, many } = unused(unusedDays);
  const { day, month } = parts(lastDay);
  const body = `${days} of ${type} carried over ${many ? "lapse" : "lapses"} after ${day} ${month}.`;
  return to.map((each) => ({
    to: each,
    subject: `Your ${type} carried over`,
    body,
    data: { app: "time", path: "/my-time-off", carryOverId },
  }));
}
