/**
 * A Time off's History in words: who did what and when, each
 * Change worded from the state it changed, as Time off's Changes are only
 * `added` and `edited`. Pure and client-safe.
 */
import type { ChangeKind } from "@poc/history";

import { approversText, type StepsChange } from "./approval-steps.ts";
import { shortDayText } from "./days.ts";
import { daysText } from "./policies.ts";
import { spanText } from "./time-off.ts";

/** A Time off Change, as the page gets it, `at` an ISO timestamp. */
export interface TimeOffChange {
  kind: ChangeKind;
  by: { id: string; name: string };
  at: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown>;
  reason?: string;
}

/** Whoever made a Change, as the History names them. */
const byWhom = ({ id, name }: TimeOffChange["by"]) =>
  id === "system" ? "System" : name;

/**
 * What `change` did, by whom and on which day: "Approved by Tom Hughes,
 * 15 Jun 2026". `whole` is the Time off's fields as the Change left them,
 * to name the dates a change of dates moved it to. A decision that left the
 * request at another Approval step, or that an Administrator made in place
 * of the one its step names, says so by role: "Priya Shah approved it,
 * 15 Jun 2026. It then waited for an HR manager."
 */
export function historyWords(
  change: TimeOffChange,
  whole: Record<string, unknown> = change.after,
) {
  const on = shortDayText(change.at.slice(0, 10));
  const steps = change.after.steps as StepsChange | undefined;
  if (steps) {
    const did = change.after.state === "declined" ? "declined" : "approved";
    const inPlace = steps.overrode
      ? ` in place of ${approversText(steps.overrode)}`
      : "";
    const then = steps.waitsFor
      ? `. It then waited for ${approversText(steps.waitsFor)}.`
      : "";
    return `${byWhom(change.by)} ${did} it${inPlace}, ${on}${then}`;
  }
  const by = `by ${byWhom(change.by)}, ${on}`;
  return `${whatOf(change, whole)} ${by}`;
}

function whatOf(change: TimeOffChange, whole: Record<string, unknown>) {
  const { before, after } = change;
  if (change.kind === "added" || before === null) {
    return after.state === "requested" ? "Requested" : "Recorded";
  }
  if ("state" in after) {
    switch (after.state) {
      case "approved":
        return "Approved";
      case "declined":
        return "Declined";
      case "cancelled":
        return before.state === "requested" && change.by.id !== "system"
          ? "Withdrawn"
          : "Cancelled";
      default:
        return "Changed";
    }
  }
  if ("lastDay" in before && before.lastDay === null) {
    return typeof after.lastDay === "string"
      ? `Ended on ${shortDayText(after.lastDay)}`
      : "Ended";
  }
  if (
    ["firstDay", "lastDay", "startsAfternoon", "endsMorning"].some(
      (field) => field in after,
    )
  ) {
    const { firstDay, lastDay, startsAfternoon, endsMorning } = whole;
    if (typeof firstDay !== "string") return "Changed";
    // Open Absence, moved to another first day.
    if (lastDay === null) {
      return `Changed to start ${shortDayText(firstDay)}${startsAfternoon === true ? " (afternoon)" : ""}`;
    }
    return typeof lastDay === "string"
      ? `Changed to ${spanText({
          firstDay,
          lastDay,
          startsAfternoon: startsAfternoon === true,
          endsMorning: endsMorning === true,
        })}`
      : "Changed";
  }
  if (typeof after.days === "number") {
    return `Recounted to ${daysText(after.days)}`;
  }
  return "Changed";
}

/** One line of a Time off's History. */
export interface HistoryLine {
  id: string;
  words: string;
  reason?: string;
}

/**
 * A Time off's History, newest first as `changes` come, each worded with
 * the fields as it left them, replayed from the first.
 */
export function historyLines(
  changes: readonly (TimeOffChange & { id: string })[],
): HistoryLine[] {
  let whole: Record<string, unknown> = {};
  const lines = [...changes].reverse().map((change) => {
    whole = { ...whole, ...change.after };
    return {
      id: change.id,
      words: historyWords(change, whole),
      ...(change.reason ? { reason: change.reason } : {}),
    };
  });
  return lines.reverse();
}
