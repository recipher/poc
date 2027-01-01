import type { Tone } from "@poc/ui/lib/tone";

import { partyNameOf, type Party } from "../milestone-sets";
import { addDays, isoFrom, isoWeekdayOf, monthEnd, partsOf } from "./days";
import { closureInWords } from "./moves";
import { whyNotWorkingOn, type Calendar, type PlacedParty } from "./schedule";
import type { PeriodStatus } from "./status";

/** A Party of the Pay group, with its role, name and place. */
export interface CalendarParty extends PlacedParty {
  name: string;
}

/** A Milestone's date in a period's Schedule, as the calendars show it. */
export interface CalendarDate {
  milestone: string;
  /** Where it landed (ISO). */
  on: string;
  payDate?: boolean;
  /** The Live date (ISO) a replacing Draft moves it from, should it. */
  live?: string | undefined;
  /** Where its gap alone put it, and why it moved, should it have. */
  moved?: string | undefined;
}

/** A Cycle as the calendars label its Schedules: its name and swatch. */
export interface CalendarCycle {
  name: string;
  /** Its swatch's classes (`cycleSwatchesOf`). */
  swatch: string;
  archived?: boolean;
}

/** A Cycle's name where there's no room for an Archived badge. */
export const cycleNameOf = ({
  name,
  archived,
}: Pick<CalendarCycle, "name" | "archived">) =>
  archived ? `${name} (Archived)` : name;

/**
 * A Pay period as the calendars show it: its key, which choosing it
 * names, its Cycle, its first day, label and status, the dates of the
 * Schedule shown (its Draft's, or else its Live one's), none should it
 * have no Schedule, and whether that's a Draft left out of those to
 * approve.
 */
export interface CalendarPeriod {
  key: string;
  cycle: CalendarCycle;
  first: string;
  label: string;
  status: PeriodStatus;
  dates: readonly CalendarDate[];
  unchosen?: boolean;
}

/**
 * The Parties' Category colours, fixed by role, for a Party's ring and its
 * piece of the line along the top of a day. They go from the last colour
 * down and the Cycles' (`cycleSwatches`) from the first up, so the two meet
 * as late as they can.
 */
export const partyColours: Record<Party, { ring: string; line: string }> = {
  legalEntity: { ring: "border-category-6", line: "bg-category-6" },
  account: { ring: "border-category-5", line: "bg-category-5" },
  payrollProvider: { ring: "border-category-4", line: "bg-category-4" },
  operationsTeam: { ring: "border-category-3", line: "bg-category-3" },
};

/**
 * The look of a Schedule's chip, by its status's Tone (`statusTone`): Live, Draft
 * or Out of date. A Draft's border is dashed, as it's not Live.
 */
export const chipLooks: Partial<Record<Tone, string>> = {
  success: "border-transparent bg-success-fill text-success-text",
  progress:
    "border-dashed border-progress-mark bg-progress-fill text-progress-text",
  critical:
    "border-dashed border-critical-mark bg-critical-fill text-critical-text",
};

/** The Live date a replacing Draft moves. */
export const ghostLook =
  "border-dashed border-muted-foreground/40 bg-background text-muted-foreground";

/** A Milestone on a day: its period and date, or the ghost of its Live date. */
export interface DayMilestone {
  period: CalendarPeriod;
  date: CalendarDate;
  ghost: boolean;
}

/**
 * Every period's Milestones by the day (ISO) they're on, in period then
 * Milestone order; a replacing Draft's moved Milestone also as a ghost on
 * its Live date.
 */
export function milestonesByDay(
  periods: readonly CalendarPeriod[],
): Map<string, DayMilestone[]> {
  const days = new Map<string, DayMilestone[]>();
  const add = (day: string, milestone: DayMilestone) =>
    days.set(day, [...(days.get(day) ?? []), milestone]);
  for (const period of periods) {
    for (const date of period.dates) {
      add(date.on, { period, date, ghost: false });
      if (date.live) add(date.live, { period, date, ghost: true });
    }
  }
  return days;
}

/**
 * Parties in words, `Legal entity and Payroll provider`: each by its role,
 * but the Operations team by its name among `named`, the Pay group's
 * Parties, should it be there, `Legal entity and UK Payroll Team`.
 */
export const partiesInWords = (
  parties: readonly Party[],
  named: readonly CalendarParty[],
) =>
  new Intl.ListFormat("en-GB").format(
    parties.map((party) =>
      partyNameOf(
        party,
        named.find((each) => each.party === "operationsTeam")?.name,
      ),
    ),
  );

/**
 * A Holiday on a day, once, with the Parties that keep it; or a Closure,
 * named as `closureInWords` says, with the Parties closed then.
 */
export interface DayHoliday {
  name: string;
  kind: "holiday" | "closure";
  parties: Party[];
}

export const hasClosure = (holidays: readonly DayHoliday[]) =>
  holidays.some(({ kind }) => kind === "closure");

/** A day of the calendar: its Holidays, and the Parties it's non-working for. */
export interface CalendarDay {
  holidays: DayHoliday[];
  off: Party[];
}

/**
 * `date` for `parties`, as the calculation reads `calendar` and their
 * places: each Holiday kept that day (on its Observed date, should it have
 * one) and each of their Closures that day, once, with the Parties that
 * keep it (a Holiday they work left out), in `parties`' order; and the Parties
 * for which it's not a working day, by a Holiday, a Closure or their
 * Working week.
 */
export function calendarDayOf(
  calendar: Calendar,
  parties: readonly PlacedParty[],
  date: string,
): CalendarDay {
  const holidays = new Map<string, DayHoliday>();
  const off: Party[] = [];
  for (const party of parties) {
    const reasons = whyNotWorkingOn(calendar, [party], date);
    if (reasons.length > 0) off.push(party.party);
    for (const reason of reasons) {
      if (reason.kind === "outside-working-week") continue;
      const name =
        reason.kind === "holiday" ? reason.name : closureInWords(reason.name);
      const holiday = holidays.get(name) ?? {
        name,
        kind: reason.kind,
        parties: [],
      };
      if (!holiday.parties.includes(party.party)) {
        holiday.parties.push(party.party);
      }
      holidays.set(name, holiday);
    }
  }
  return {
    holidays: [...holidays.values()],
    off,
  };
}

/**
 * The days a Month view shows for the month starting `month` (its 1st):
 * whole weeks, Monday first, from the week of its 1st to that of its last.
 */
export function monthDays(month: string): string[] {
  const first = addDays(month, 1 - isoWeekdayOf(month));
  const last = monthEnd(month);
  const end = addDays(last, 7 - isoWeekdayOf(last));
  const days: string[] = [];
  for (let day = first; day <= end; day = addDays(day, 1)) days.push(day);
  return days;
}

/** The 1st of the month `iso` is in. */
export const monthOf = (iso: string) => {
  const { year, month } = partsOf(iso);
  return isoFrom(year, month, 1);
};

/** The 1st of the month `by` months on from `month`'s, back for a negative. */
export const monthsOn = (month: string, by: number) => {
  const { year, month: number } = partsOf(month);
  return isoFrom(year, number + by, 1);
};

/**
 * The months the calendars move over, by their 1sts: from the month of the
 * earliest of `firsts` (the first days of the periods that have a
 * Schedule), or of `today` should that be earlier, to December of next
 * year, the last Generate offers.
 */
export function calendarSpan(
  firsts: readonly string[],
  today: string,
): { from: string; to: string } {
  const earliest = [...firsts, today].sort()[0]!;
  return {
    from: monthOf(earliest),
    to: isoFrom(partsOf(today).year + 1, 12, 1),
  };
}

/** A period's label with its last year short: `Mar 2027` as `Mar ’27`. */
export const shortPeriodLabel = (label: string) =>
  label.replace(/ 20(\d\d)$/, " ’$1");

/** A period named by its Cycle, `Quarterly bonus Oct – Dec 2026`. */
export const periodNameOf = ({ cycle, label }: CalendarPeriod) =>
  `${cycleNameOf(cycle)} ${label}`;
