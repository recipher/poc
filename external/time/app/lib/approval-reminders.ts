import { addDays } from "./days.ts";

/** What brought a reminder of a waiting request, as its Event says it. */
export type ApprovalReminder = "usual" | "before_start";

/** A reminder sent of a request, and the day it went. */
export interface SentReminder {
  on: string;
  reminder: ApprovalReminder;
}

const firstAfter = 3;
const thenEvery = 7;
const beforeStart = 2;

/**
 * The reminder due on `today`, if any, of a request at its step since the
 * day `since`, given those `sent` since it got there, oldest first (ADR
 * 0126): the usual one 3 days after, then every 7 after the last, so that
 * runs missed send one and not several; and one more 2 days before
 * `firstDay`, or the day before it if that run was missed, unless one went
 * the day before that or it only got to its step since. Where both are due
 * at once, one goes for both.
 */
export function approvalReminderDue({
  since,
  firstDay,
  sent,
  today,
}: {
  since: string;
  firstDay: string;
  sent: readonly SentReminder[];
  today: string;
}): ApprovalReminder | undefined {
  const soon = addDays(firstDay, -beforeStart);
  if (
    today >= soon &&
    today < firstDay &&
    since < soon &&
    !sent.some(({ on }) => on >= addDays(soon, -1))
  ) {
    return "before_start";
  }
  let next = addDays(since, firstAfter);
  for (const { on } of sent) if (on >= next) next = addDays(on, thenEvery);
  return today >= next ? "usual" : undefined;
}
