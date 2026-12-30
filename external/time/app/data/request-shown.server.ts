import { createHash } from "node:crypto";

import { currentStepOf, type RequestSteps } from "../lib/approval-steps.ts";
import type { CountedDay, TimeOffSpan } from "../lib/time-off.ts";

const markOf = (judged: unknown) =>
  createHash("sha256")
    .update(JSON.stringify(judged))
    .digest("hex")
    .slice(0, 32);

/**
 * What a request is, as an Approver is shown it: a mark that differs once
 * anything they judge it by does, and the one place saying what that is.
 * Its card holds it, a decision sends it back, and `decideTimeOff` compares
 * it with the locked request's (`shownStill`, ADR 0126). It holds the days
 * themselves, as a Recount that moves a day without changing the total raises
 * no version, and, apart from them, the Approval step it's at, by whom that
 * names and who passed earlier ones.
 */
export function requestShown(
  request: Omit<TimeOffSpan, "lastDay"> & { lastDay: string | null },
  counted: readonly CountedDay[],
  approval: RequestSteps,
): string {
  const days = markOf([
    request.firstDay,
    request.lastDay,
    request.startsAfternoon,
    request.endsMorning,
    counted.map(({ date, amount, minutes }) => [date, amount, minutes]),
  ]);
  const at = currentStepOf(approval);
  const step = markOf([
    at?.index,
    at?.approvers,
    approval.passes.map(({ step, by }) => [step, by.id]),
  ]);
  return `${days}.${step}`;
}

/**
 * Whether what was `shown` is what a request is `now`, both `requestShown`'s,
 * or which has changed: its dates or days, else the step it's at.
 */
export function shownStill(
  shown: string,
  now: string,
): "same" | "daysChanged" | "stepChanged" {
  if (shown === now) return "same";
  return shown.split(".")[0] === now.split(".")[0]
    ? "stepChanged"
    : "daysChanged";
}
