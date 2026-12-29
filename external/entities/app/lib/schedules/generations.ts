import type { WorkingWeek } from "@poc/ui/lib/working-weeks";

import { partyNames, type Party } from "../milestone-sets";
import type { PayDateStructure, PayFrequency } from "../pay-groups";
import { partsOf } from "./days";
import type { PayPeriod } from "./pay-periods";
import type { PartyPlace, UnmadeReason } from "./schedule";

/**
 * A Schedule's states (ADR 0057): a Draft, generated and not yet approved;
 * Live, approved; or Superseded, by a later version's approval.
 */
export const scheduleStates = ["draft", "live", "superseded"] as const;
export type ScheduleState = (typeof scheduleStates)[number];

/**
 * What a Generation did to one Pay period, by its first day: made a Draft
 * (`drafted`), found it matched its Live Schedule (`unchanged`) or its
 * Draft (`kept`), or couldn't make one (`skipped`), and why.
 */
export type PeriodOutcome =
  | { first: string; kind: "drafted" | "unchanged" | "kept" }
  | { first: string; kind: "skipped"; reasons: UnmadeReason[] };

/**
 * What an Off-cycle Generation did to its one Schedule: as to a Pay
 * period, but with no first day.
 */
export type OffCycleOutcome =
  | { kind: "drafted" | "unchanged" | "kept" }
  | { kind: "skipped"; reasons: UnmadeReason[] };

/** What a Generation did: to each Pay period of a Cycle, or to an Off-cycle. */
export type GenerationOutcome = PeriodOutcome | OffCycleOutcome;

/**
 * A Schedule's copy of its Cycle's Pay date structure (ADR 0059), or an
 * Off-cycle's of its picked Pay date, before any move.
 */
export type StoredStructure = PayDateStructure | { payDate: string };

/** A Schedule's copy of the Parties its Milestones keep, with their places. */
export type StoredParties = Partial<Record<Party, PartyPlace>>;

/** A Schedule's copy of the Working week of each Country it used. */
export type StoredWorkingWeeks = WorkingWeek[];

/** `A`, `A and B`, `A, B and C`. */
export function listInWords(items: readonly string[]) {
  return items.length < 2
    ? (items[0] ?? "")
    : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}

/**
 * Why a period was skipped, in words: `GB 2028`, `No payroll provider`,
 * `No working day shared by legal entity and payroll provider`, `No
 * working day for legal entity`.
 */
export function unmadeReasonWords(reason: UnmadeReason) {
  const named = (party: Party) => partyNames[party].toLowerCase();
  switch (reason.kind) {
    case "missing-country-year":
      return `${reason.country} ${reason.year}`;
    case "missing-party":
      return `No ${named(reason.party)}`;
    case "no-shared-working-day":
      return reason.parties.length === 1
        ? `No working day for ${named(reason.parties[0]!)}`
        : `No working day shared by ${listInWords(reason.parties.map(named))}`;
  }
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
