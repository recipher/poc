/**
 * An Arrival's History in words (ADR 0083): its making and each edit of
 * its kind, dates and number of children, by whom and when, an actual
 * date taken away saying what it was. Pure and client-safe.
 */
import { type ArrivalFacts, arrivalText } from "./arrivals.ts";
import { shortDayText } from "./days.ts";
import type { HistoryLine, TimeOffChange } from "./time-off-history.ts";

/** An Arrival's Change, as the page gets it, `at` an ISO timestamp. */
export type ArrivalChange = Pick<
  TimeOffChange,
  "kind" | "by" | "at" | "before" | "after"
> & { id: string };

const byWhom = ({ id, name }: ArrivalChange["by"]) =>
  id === "system" ? "System" : name;

const dateText = (value: unknown) =>
  typeof value === "string" ? shortDayText(value) : "none";

/** What an edit changed, the Arrival's kind as it left it naming dates. */
function editedText(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  kind: unknown,
) {
  const placement = kind === "placement";
  const parts: string[] = [];
  if ("kind" in after) {
    parts.push(
      `changed to a ${after.kind === "placement" ? "Placement" : "Birth"}`,
    );
  }
  if ("expectedDate" in after) {
    parts.push(
      `${placement ? "expected" : "due"} date changed from ${dateText(before.expectedDate)} to ${dateText(after.expectedDate)}`,
    );
  }
  if ("children" in after) {
    parts.push(
      `children from ${String(before.children)} to ${String(after.children)}`,
    );
  }
  if ("actualDate" in after) {
    const name = placement ? "placement date" : "date of birth";
    parts.push(
      after.actualDate === null
        ? `${name} taken away (it was ${dateText(before.actualDate)})`
        : before.actualDate === null || before.actualDate === undefined
          ? `${name} put in as ${dateText(after.actualDate)}`
          : `${name} changed from ${dateText(before.actualDate)} to ${dateText(after.actualDate)}`,
    );
  }
  const said =
    parts.length === 0
      ? "changed"
      : parts.length === 1
        ? parts[0]!
        : `${parts.slice(0, -1).join(", ")}, and ${parts.at(-1)}`;
  return said.charAt(0).toUpperCase() + said.slice(1);
}

/**
 * An Arrival's History, newest first as `changes` come, each worded
 * with the Arrival as the Change left it, replayed from the first.
 */
export function arrivalHistoryLines(
  changes: readonly ArrivalChange[],
): HistoryLine[] {
  let whole: Record<string, unknown> = {};
  const lines = [...changes].reverse().map((change) => {
    whole = { ...whole, ...change.after };
    const by = `by ${byWhom(change.by)}, ${shortDayText(change.at.slice(0, 10))}`;
    const what =
      change.kind === "added" || change.before === null
        ? `Added as ${arrivalText(whole as unknown as ArrivalFacts)},`
        : editedText(change.before, change.after, whole.kind);
    return { id: change.id, words: `${what} ${by}` };
  });
  return lines.reverse();
}
