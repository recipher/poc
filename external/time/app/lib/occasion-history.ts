/**
 * An Occasion's History in words (ADR 0103), as its Worker and their
 * Approvers read it, so never naming it as one. Pure and client-safe.
 */
import { shortDayText } from "./days.ts";
import type { HistoryLine, TimeOffChange } from "./time-off-history.ts";

/** An Occasion's Change, as the page gets it, `at` an ISO timestamp. */
export type OccasionChange = Pick<
  TimeOffChange,
  "kind" | "by" | "at" | "before" | "after"
> & { id: string };

/** An Occasion's History, newest first as `changes` come, in words. */
export const occasionHistoryLines = (
  changes: readonly OccasionChange[],
): HistoryLine[] =>
  changes.map(({ id, by, at, kind, after }) => {
    const { caseName } = (after.setting ?? {}) as Record<string, unknown>;
    const what =
      kind === "added" && typeof after.date === "string"
        ? `Added${typeof caseName === "string" ? ` for “${caseName}”,` : ""} with the date ${shortDayText(after.date)}`
        : "Changed";
    const whom = by.id === "system" ? "System" : by.name;
    return {
      id,
      words: `${what}, by ${whom}, ${shortDayText(at.slice(0, 10))}`,
    };
  });
