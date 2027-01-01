/**
 * A Time off's History in words: who did what and when, each
 * Change worded from the state it changed, as Time off's Changes are only
 * `added` and `edited`. Pure and client-safe.
 */
import { approversText } from "@poc/fga/approvers";
import type { ChangeKind } from "@poc/history";

import { formatDate } from "@poc/ui/lib/date";

import { type AccountMove, type StepsChange } from "./approval-steps.ts";
import { daysText } from "./policies.ts";
import {
  exactly,
  type Said,
  said,
  type SaidMoment,
  sentencesSaid,
} from "./said.ts";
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
 * What `change` did, by whom and when: "Approved by Tom Hughes, 15 Jun 2026,
 * 09:05". `whole` is the Time off's fields as the Change left them,
 * to name the dates a change of dates moved it to. A decision that left the
 * request at another Approval step, or that an Administrator made in place
 * of the one its step names, says so by role: "Priya Shah approved it,
 * 15 Jun 2026, 09:05. It then waited for an HR manager." So does one that started
 * its approvals again, or changed which steps it needs.
 */
export function historyWords(
  change: TimeOffChange,
  whole: Record<string, unknown> = change.after,
): Said {
  const on = exactly(change.at);
  const steps = change.after.steps as StepsChange | undefined;
  if (steps?.why === "recorded") return recordedWords(change.by, steps, on);
  if (steps?.why === "extended") {
    return said`${whatOf(change, whole)} by ${byWhom(change.by)}${inPlaceOf(steps)}, ${on}`;
  }
  if (steps?.why) return undecidedWords(change, whole, steps, on);
  if (steps) {
    const did = change.after.state === "declined" ? "declined" : "approved";
    return said`${byWhom(change.by)} ${did} it${inPlaceOf(steps)}, ${on}${thenOf(steps)}`;
  }
  const by = said`by ${byWhom(change.by)}, ${on}`;
  return said`${whatOf(change, whole)} ${by}`;
}

/** Whose step an Administrator overrode, if one did. */
const inPlaceOf = ({ overrode }: StepsChange) =>
  overrode ? ` in place of ${approversText(overrode)}` : "";

/** Whom it waited for after that, if it did. */
const thenOf = ({ waitsFor }: StepsChange) =>
  waitsFor ? `. It then waited for ${approversText(waitsFor)}.` : "";

/**
 * Time off recorded by an Approver, that waited for a step or whose first
 * they overrode: "Priya Shah recorded and approved it, 15 Jun 2026, 09:05. It
 * then waited for an HR manager."
 */
const recordedWords = (
  by: TimeOffChange["by"],
  steps: StepsChange,
  on: SaidMoment,
) =>
  steps.passed
    ? said`${byWhom(by)} recorded and approved it${inPlaceOf(steps)}, ${on}${thenOf(steps)}`
    : said`Recorded by ${byWhom(by)}, ${on}${thenOf(steps)}`;

/**
 * What `change`, which decided nothing, did to a request and so to its
 * `steps`: "Changed to 3 May 2026 by Ana Silva, 15 Jun 2026, 09:05. It no
 * longer needed an HR manager."
 */
function undecidedWords(
  change: TimeOffChange,
  whole: Record<string, unknown>,
  { why, noLongerNeeded, waitsFor, moved }: StepsChange,
  on: SaidMoment,
) {
  const by = said`by ${byWhom(change.by)}, ${on}`;
  const again = `Its approvals started again${moved ? `, as ${moveText(moved)}` : ""}`;
  // A move that changed none of its days says that alone.
  if (moved && !("days" in change.after)) return said`${again}, ${by}`;
  // Approved by no one: its length is what changed.
  const { state, ...after } = change.after;
  const sentences: Said[] = [
    said`${whatOf({ ...change, after }, whole)} ${by}`,
    ...(why === "started_again" ? [again] : []),
    ...(noLongerNeeded
      ? [`It no longer needed ${approversText(noLongerNeeded)}`]
      : []),
    ...(waitsFor ? [`It then waited for ${approversText(waitsFor)}`] : []),
    ...(state === "approved" ? ["It was then Approved"] : []),
  ];
  return sentencesSaid(sentences.map((sentence) => said`${sentence}.`));
}

const moveText = ({ worker, account }: AccountMove) =>
  account === null
    ? `${worker} became Unallocated`
    : `${worker} moved to ${account ?? "another Account"}`;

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
      ? `Ended on ${formatDate(after.lastDay)}`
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
      return `Changed to start ${formatDate(firstDay)}${startsAfternoon === true ? " (afternoon)" : ""}`;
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
  words: Said;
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
