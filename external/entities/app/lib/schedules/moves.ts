// Why a stored Schedule's dates moved: never stored, but
// worked out again whenever it's shown, from the Copy of Holidays as it is
// now (ADR 0059), so a later Holiday edit or a purge can leave a moved
// date with no reason, said as just where it moved from; and from the
// Closures and Worked Holidays the Schedule copied (ADR 0063), so theirs
// last.
import { isoWeekdayNames } from "@poc/ui/lib/working-weeks";

import { partyNameOf, partyNames, type Party } from "../milestone-sets";
import { isoWeekdayOf } from "./days";
import { dayLabel } from "./pay-periods";
import {
  whyNotWorkingOn,
  type CountryYear,
  type MoveReason,
  type ScheduleInputs,
} from "./schedule";

/**
 * A stored Schedule as its moves are explained: each Milestone's dates,
 * in its Milestone set version's order, the roles of the Parties each of
 * those Milestones keeps, the Parties' places and Working weeks it was
 * built with, and the name now of the Operations team it was built with,
 * should it have one (ADR 0059).
 */
export interface ExplainedSchedule {
  dates: readonly { gapAlone: string; landed: string }[];
  keeps: readonly (readonly Party[])[];
  inputs: Pick<ScheduleInputs, "parties" | "workingWeeks">;
  operationsTeamName?: string | undefined;
}

/**
 * Why each of `schedule`'s dates moved off its gap-alone day, in its
 * order: for each Party its Milestone keeps, with the place and Working
 * week the Schedule was built with, the Holidays `countryYears` (the Copy
 * now) has on that day, but not those the Party works, its Closures that
 * day, as the Schedule copied them, and whether it's outside the Working
 * week, each
 * with its Party as said (`partyNameOf`), the Operations team by its name
 * now, should it be given. Empty for a date that didn't move, or one the
 * Copy no longer explains.
 */
export function movesOf(
  schedule: ExplainedSchedule,
  countryYears: readonly CountryYear[],
): MoveReason[][] {
  const calendar = { workingWeeks: schedule.inputs.workingWeeks, countryYears };
  return schedule.dates.map(({ gapAlone, landed }, index) => {
    if (gapAlone === landed) return [];
    const parties = (schedule.keeps[index] ?? []).flatMap((party) => {
      const place = schedule.inputs.parties[party];
      return place ? [{ party, ...place }] : [];
    });
    return whyNotWorkingOn(calendar, parties, gapAlone).map((reason) => ({
      ...reason,
      partyName: partyNameOf(reason.party, schedule.operationsTeamName),
    }));
  });
}

/** A Closure in words: `Closure, Christmas Eve`, or `Closure` unnamed. */
export const closureInWords = (name: string | null) =>
  name === null ? "Closure" : `Closure, ${name}`;

/** `a`, `a and b`, `a, b and c`. */
const listed = (names: readonly string[]) =>
  names.length < 2
    ? names.join("")
    : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

/**
 * A moved date's tooltip: `Moved from Fri 26 Mar` (its gap-alone day),
 * then why: each Holiday, or the weekday outside a Working week, with
 * whose it is and where (a Country, or a Region for a Region's Holiday),
 * `(Good Friday: Legal entity and Payroll provider, GB)`, and each
 * Closure, by its name should it have one, with whose it is, `(Closure,
 * Christmas Eve: Legal entity)`, each Party by
 * its role, or by its name should the reason give it: `(Good Friday:
 * Legal entity and UK Payroll Team, GB)`. Nothing more
 * when there's no reason now.
 */
export function movedInWords(
  gapAlone: string,
  reasons: readonly MoveReason[],
): string {
  // Each Holiday, Closure or weekday, by what and where (a Closure is
  // its Party's own, so nowhere), with whose it is.
  const whose = new Map<string, { what: string; at: string; by: string[] }>();
  for (const reason of reasons) {
    const [what, at] =
      reason.kind === "holiday"
        ? [reason.name, reason.place]
        : reason.kind === "closure"
          ? [closureInWords(reason.name), ""]
          : [isoWeekdayNames[isoWeekdayOf(gapAlone)], reason.country];
    const each = whose.get(`${what} ${at}`) ?? { what, at, by: [] };
    const who = reason.partyName ?? partyNames[reason.party];
    if (!each.by.includes(who)) each.by.push(who);
    whose.set(`${what} ${at}`, each);
  }
  const why = [...whose.values()].map(
    ({ what, at, by }) => `${what}: ${listed(by)}${at && `, ${at}`}`,
  );
  const from = `Moved from ${dayLabel(gapAlone)}`;
  return why.length === 0 ? from : `${from} (${why.join("; ")})`;
}
