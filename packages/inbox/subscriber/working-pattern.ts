/**
 * Who a Working pattern Event is told to, and what: the Worker alone,
 * found as `owner` of their Worker by FGA's ListUsers (ADR 0072), of a
 * pattern someone else added, changed or removed for them. Never an
 * Approver, not even the one who made the change: the pattern's History
 * shows it to anyone who looks. Time works out what the change Recounted;
 * the Inbox only words it, with no Balance figures.
 */

import {
  workingPatternDetailTypes,
  type WorkingPatternEvent,
} from "@poc/events";
import type { UserLister } from "@poc/fga";
import { subscriberId } from "@poc/notifications/server";

import { parts } from "./time-off.ts";

/** What `time-off` carries in a Working pattern's payload's `data`. */
export interface WorkingPatternNotificationData {
  app: "time";
  /** Where it opens in Time: My time off. */
  path: string;
  workingPatternId: string;
}

/** The Worker's Notification that their Working pattern changed. */
export interface WorkingPatternNotification {
  /** The recipient: their email, trimmed and lowercased (ADR 0021). */
  to: string;
  subject: string;
  body: string;
  data: WorkingPatternNotificationData;
}

/** A date in words with its year, "1 March 2027": a pattern may be years out. */
function dateText(date: string) {
  const { year, month, day } = parts(date);
  return `${day} ${month} ${year}`;
}

/** What was done to the pattern, by its `detail-type`: its key's word. */
const done = Object.fromEntries(
  Object.entries(workingPatternDetailTypes).map(([done, detailType]) => [
    detailType,
    done,
  ]),
) as Record<
  WorkingPatternEvent["detailType"],
  keyof typeof workingPatternDetailTypes
>;

/**
 * The Notifications a Working pattern Event makes: one to each `owner` of
 * the Worker, "Priya Shah changed your Working pattern from 1 March 2027.
 * 2 of your Time off were Recounted.", or, when the change moved its from
 * date, "…, now from 5 April 2027 (was 1 March 2027). …", subject "Your
 * Working pattern", on the `time-off` workflow, opening My time off. Nobody is told
 * when the Author is the Worker, and nobody at all of System's, for which
 * FGA isn't asked. Before the Worker has a User, it waits under their
 * email. Throws whatever FGA throws, so the Event is retried.
 */
export async function workingPatternNotifications(
  event: WorkingPatternEvent,
  users: UserLister,
): Promise<WorkingPatternNotification[]> {
  const { by, workingPattern, before, recounted } = event.detail;
  if (by.id === "system") return [];
  const owners = await users.usersOf(
    `worker:${workingPattern.workerId}`,
    "owner",
  );
  const to = [...new Set(owners.map(subscriberId).filter(Boolean))];
  if (to.includes(subscriberId(by.email))) return [];
  const from = dateText(workingPattern.from);
  const when =
    before?.from && before.from !== workingPattern.from
      ? `, now from ${from} (was ${dateText(before.from)})`
      : ` from ${from}`;
  const count =
    recounted === 0
      ? "None of your Time off was"
      : `${recounted} of your Time off ${recounted === 1 ? "was" : "were"}`;
  const body = `${by.name} ${done[event.detailType]} your Working pattern${when}. ${count} Recounted.`;
  return to.map((each) => ({
    to: each,
    subject: "Your Working pattern",
    body,
    data: {
      app: "time",
      path: "/my-time-off",
      workingPatternId: workingPattern.id,
    },
  }));
}
