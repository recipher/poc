import type { WorkingWeek } from "@poc/ui/lib/working-weeks";

import { partyNames, type Party } from "../milestone-sets";
import type { PayDateStructure, PayFrequency } from "../pay-groups";
import { partsOf } from "./days";
import type { PayPeriod } from "./pay-periods";
import type { PartyPlace, UnmadeReason } from "./schedule";

export const scheduleStates = ["draft", "live", "superseded"] as const;
export type ScheduleState = (typeof scheduleStates)[number];

export type PeriodOutcome =
  | { first: string; kind: "drafted" | "unchanged" | "kept" }
  | { first: string; kind: "skipped"; reasons: UnmadeReason[] };

export type OffCycleOutcome =
  | { kind: "drafted" | "unchanged" | "kept" }
  | { kind: "skipped"; reasons: UnmadeReason[] };

export type GenerationOutcome = PeriodOutcome | OffCycleOutcome;

export type StoredStructure = PayDateStructure | { payDate: string };

export type StoredParties = Partial<Record<Party, PartyPlace>>;

export type StoredWorkingWeeks = WorkingWeek[];

export function listInWords(items: readonly string[]) {
  return items.length < 2
    ? (items[0] ?? "")
    : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}

/**
 * Why a period was skipped, in words: `GB 2028`, `No Payroll provider`,
 * `No Working day shared by Legal Entity and Payroll provider`, `No
 * Working day for Legal Entity`.
 */
export function unmadeReasonWords(reason: UnmadeReason) {
  const named = (party: Party) =>
    party === "legalEntity" ? "Legal Entity" : partyNames[party];
  switch (reason.kind) {
    case "missing-country-year":
      return `${reason.country} ${reason.year}`;
    case "missing-party":
      return `No ${named(reason.party)}`;
    case "no-shared-working-day":
      return reason.parties.length === 1
        ? `No Working day for ${named(reason.parties[0]!)}`
        : `No Working day shared by ${listInWords(reason.parties.map(named))}`;
  }
}

/** The missing Country-years among `reasons`, each once, in order: `GB 2028`. */
export const missingCountryYears = (reasons: readonly UnmadeReason[]) =>
  [
    ...new Set(
      reasons
        .filter(({ kind }) => kind === "missing-country-year")
        .map(unmadeReasonWords),
    ),
  ].sort();

export const missingHolidaysWords = (countryYears: readonly string[]) =>
  `Entities doesn’t hold the Holidays for ${listInWords(countryYears)}`;

/** A skipped period's line in a list: `Jan 2028 · GB 2028, No Payroll provider`. */
export function skippedPeriodWords(
  label: string,
  reasons: readonly UnmadeReason[],
) {
  return `${label} · ${reasons.map(unmadeReasonWords).join(", ")}`;
}

const shortMonths = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

/**
 * The days `first` to `last` in short: by month for Monthly periods, `Dec
 * 26`, `Mar – Oct 26`, `Dec 26 – Jan 27`; by day for the others, `1–15
 * Mar 27`, `16 Mar – 12 Apr 27`, `29 Dec 25 – 11 Jan 26`.
 */
function shortSpan(first: string, last: string, frequency: PayFrequency) {
  const start = partsOf(first);
  const end = partsOf(last);
  const year = ({ year }: { year: number }) =>
    String(year % 100).padStart(2, "0");
  const month = ({ month }: { month: number }) => shortMonths[month - 1]!;
  if (frequency === "monthly") {
    if (start.year !== end.year) {
      return `${month(start)} ${year(start)} – ${month(end)} ${year(end)}`;
    }
    return start.month === end.month
      ? `${month(end)} ${year(end)}`
      : `${month(start)} – ${month(end)} ${year(end)}`;
  }
  if (start.year !== end.year) {
    return `${start.day} ${month(start)} ${year(start)} – ${end.day} ${month(end)} ${year(end)}`;
  }
  return start.month === end.month
    ? `${start.day}–${end.day} ${month(end)} ${year(end)}`
    : `${start.day} ${month(start)} – ${end.day} ${month(end)} ${year(end)}`;
}

/**
 * What a Generation drafted, in short: each run of back-to-back
 * drafted periods as one span, `Generated Mar – Oct 26, Dec 26`, or
 * `Nothing generated`. `periods` are the Generation's, in order, each
 * marked whether it was drafted.
 */
export function draftedSummary(
  periods: readonly (PayPeriod & { drafted: boolean })[],
  frequency: PayFrequency,
): string {
  const runs: PayPeriod[] = [];
  let open: PayPeriod | undefined;
  for (const { first, last, drafted } of periods) {
    if (!drafted) open = undefined;
    else if (open) open.last = last;
    else runs.push((open = { first, last }));
  }
  return runs.length === 0
    ? "Nothing generated"
    : `Generated ${runs.map(({ first, last }) => shortSpan(first, last, frequency)).join(", ")}`;
}

/** What archiving takes away for good, as its dialog says. */
export const discards = (what: string) =>
  `It discards ${what}, which restoring won’t bring back.`;

/** What archiving does to `drafts`: all its own, or those `across` its Cycles. */
export const draftsDiscarded = (drafts: number, across?: string) =>
  discards(
    `${across ? "" : "its "}${drafts} Draft ${drafts === 1 ? "Schedule" : "Schedules"}${across ? ` across ${across}` : ""}`,
  );
