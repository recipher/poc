import { formatDate } from "@poc/ui/lib/date";
import type { SubmissionMessages } from "@poc/ui/react-router";

import { isIsoDate } from "./days";

/** What a save of the Week sheet says: a day by its date, or Copy last week's. */
export function timesheetToasts(submitted: FormData): SubmissionMessages {
  if (submitted.get("intent") === "copyLastWeek") {
    return {
      saved: "Filled the empty days from last week",
      failed: "Couldn’t copy last week: something went wrong. Try again.",
    };
  }
  const date = String(submitted.get("date") ?? submitted.get("to"));
  const day = isIsoDate(date) ? formatDate(date, { weekday: true }) : "the day";
  return {
    saved: `Saved ${day}`,
    failed: `Couldn’t save ${day}: something went wrong. Try again.`,
  };
}

/** Copy last week that found nothing to fill saved nothing, and says so itself. */
export const isTimesheetSaved = (answer: object) =>
  "ok" in answer &&
  answer.ok === true &&
  !("filled" in answer && (answer.filled as string[]).length === 0);
