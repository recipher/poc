/**
 * An Occasion's History in words (ADR 0103), as its Worker and their
 * Approvers read it, so never naming it as one. Pure and client-safe.
 */
import { formatDate } from "@poc/ui/lib/date";

import type { FixedOccasionSetting } from "./occasions.ts";
import { amountText } from "./policies.ts";
import { exactly, said } from "./said.ts";
import type { HistoryLine, TimeOffChange } from "./time-off-history.ts";

export type OccasionChange = Pick<
  TimeOffChange,
  "kind" | "by" | "at" | "before" | "after"
> & { id: string };

const settingIn = (fields: Record<string, unknown>) =>
  fields.setting as FixedOccasionSetting | undefined;

function settingText({ caseName, unit, gives }: FixedOccasionSetting) {
  const amount =
    gives.allowance === null
      ? "no fixed amount"
      : amountText(gives.allowance, unit);
  return caseName === undefined ? amount : `“${caseName}” (${amount})`;
}

/** What a change of the date, the Case, or both did. */
function editedText(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
) {
  const [was, now] = [settingIn(before), settingIn(after)];
  const parts = [
    ...(was && now
      ? [`changed from ${settingText(was)} to ${settingText(now)}`]
      : []),
    ...(typeof before.date === "string" && typeof after.date === "string"
      ? [
          `date changed from ${formatDate(before.date)} to ${formatDate(after.date)}`,
        ]
      : []),
  ];
  const said = parts.join(", and ") || "changed";
  return said.charAt(0).toUpperCase() + said.slice(1);
}

/** An Occasion's History, newest first as `changes` come, in words. */
export const occasionHistoryLines = (
  changes: readonly OccasionChange[],
): HistoryLine[] =>
  changes.map(({ id, by, at, before, after }) => {
    const caseName = settingIn(after)?.caseName;
    const what =
      before === null
        ? `Added${caseName === undefined ? "" : ` for “${caseName}”,`} with the date ${formatDate(String(after.date))}`
        : editedText(before, after);
    const whom = by.id === "system" ? "System" : by.name;
    return {
      id,
      words: said`${what}, by ${whom}, ${exactly(at)}`,
    };
  });
