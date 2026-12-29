/**
 * The Schedule calculation (ADRs 0049, 0051, 0058 and 0063): pure and
 * synchronous, plain data in and out, ISO `YYYY-MM-DD` dates. Everything
 * that makes, compares or recalculates a Schedule goes through it. The Pay
 * date rule, moving dates and the chain stay private.
 */

import type { Country } from "@poc/ui/lib/countries";
import {
  type IsoWeekday,
  isoWeekdays,
  mondayToFriday,
  type WorkingWeek,
} from "@poc/ui/lib/working-weeks";

import { partyKinds, type Milestone, type Party } from "../milestone-sets";
import {
  weekdays,
  type PayDateRule,
  type PayDateStructure,
} from "../pay-groups";
import { addDays, isoFrom, isoWeekdayOf, monthEnd, partsOf } from "./days";
import type { PayPeriod } from "./pay-periods";

/** A Closure: one date its Party doesn't work, named or not (ADR 0063). */
export interface Closure {
  date: string;
  name: string | null;
}

/**
 * A Party's place: its id, its Country, its Region's code, if it has one,
 * and its own Closures and Worked Holidays, by date (ADR 0063), a missing
 * list meaning none. Only a Legal Entity, an Account or a Payroll provider
 * has them.
 */
export interface PartyPlace {
  id: string;
  country: Country;
  region: string | null;
  closures?: readonly Closure[];
  workedHolidays?: readonly string[];
}

/**
 * A Pay group's Parties: its Legal Entity, its Account (none for an Internal
 * one), its effective Payroll provider (ADR 0050) and its Legal Entity's
 * Operations team, each if it has one. A Party it hasn't is `null`.
 */
export type ScheduleParties = Record<Party, PartyPlace | null> & {
  legalEntity: PartyPlace;
};

/**
 * A Holiday as the Copy holds it: its name, its date, its Observed date if
 * it has one, and the codes of the Regions that keep it, none for one kept
 * by the whole Country.
 */
export interface Holiday {
  name: string;
  date: string;
  observed?: string | null;
  regions: readonly string[];
}

/** A Country-year the Copy holds: no Holidays still counts as held. */
export interface CountryYear {
  country: Country;
  year: number;
  holidays: readonly Holiday[];
}

/**
 * What decides the Working days: the Working weeks set, Monday to Friday
 * for a Country not among them (ADR 0122), and the Country-years held.
 */
export interface Calendar {
  workingWeeks: readonly WorkingWeek[];
  countryYears: readonly CountryYear[];
}

/** What every Schedule is calculated from, whatever its shape. */
export interface CommonInput {
  milestoneSetVersion: { id: string; milestones: readonly Milestone[] };
  parties: ScheduleParties;
  calendar: Calendar;
}

/** Everything a Cycle's Schedule is calculated from, as plain data. */
export interface ScheduleInput extends CommonInput {
  structure: PayDateStructure;
}

/**
 * Everything an Off-cycle's Schedule is calculated from (ADR 0089): its
 * picked Pay date, before any move, in place of a Cycle's Pay date
 * structure and Pay period.
 */
export interface OffCycleScheduleInput extends CommonInput {
  payDate: string;
}

/**
 * Why a date moved off a day, for one of its Parties: a Holiday kept in
 * `place` (its Country's code, or its Region's for a Region's Holiday),
 * one of its own Closures, by its name should it have one (ADR 0063), or
 * a day outside its Country's Working week. `partyName` is the Party as
 * said once its moves are explained (`movesOf`): the Operations team by
 * its name now (ADR 0059), the others by role.
 */
export type MoveReason = { party: Party; partyName?: string } & (
  | { kind: "holiday"; name: string; place: string }
  | { kind: "closure"; name: string | null }
  | { kind: "outside-working-week"; country: Country }
);

/**
 * One Milestone's dates, the Pay date included: where its gap alone put
 * it, counted from where its neighbour landed (the Pay date's from its
 * rule), and where it landed, moved off non-working days away from the Pay
 * date. `movedBecause` says why its gap-alone date wasn't a working day,
 * empty when it didn't move. Reasons are shown, never stored (ADR 0059).
 */
export interface ScheduleDate {
  milestone: string;
  gapAlone: string;
  landed: string;
  movedBecause: MoveReason[];
}

/**
 * What a Schedule was built from (ADR 0059, as 0063 amends it): its
 * Milestone set version, the Pay date structure, the Parties its
 * Milestones keep, with their places, each with its Closures and Worked
 * Holidays from the Schedule's first date to its last (no list when it
 * has none there), and
 * the Working week of each of their Countries.
 */
export interface ScheduleInputs extends CommonInputs {
  frequency: PayDateStructure["frequency"];
  periodStart: string | null;
  rule: PayDateRule;
}

/** What every Schedule keeps of what it was built from, whatever its shape. */
export interface CommonInputs {
  milestoneSetVersionId: string;
  parties: Partial<Record<Party, PartyPlace>>;
  workingWeeks: WorkingWeek[];
}

/**
 * What an Off-cycle's Schedule was built from: as a Cycle's, but its
 * picked Pay date, before any move, in place of the Pay date structure.
 */
export interface OffCycleScheduleInputs extends CommonInputs {
  payDate: string;
}

/** A Pay period's Schedule: each Milestone's dates, in order, and its inputs. */
export interface Schedule {
  period: PayPeriod;
  dates: ScheduleDate[];
  inputs: ScheduleInputs;
}

/** An Off-cycle's Schedule: each Milestone's dates, in order, and its inputs. */
export interface OffCycleSchedule {
  dates: ScheduleDate[];
  inputs: OffCycleScheduleInputs;
}

/**
 * Why a Schedule can't be made: a Country-year a day it checks needs that
 * isn't held; a Party a Milestone names that the Pay group hasn't: the
 * Operations team always, another only when the Milestone has none left;
 * or a Milestone whose Parties share no working day to land on, their
 * Working weeks never overlapping or none of their days working within a
 * month of its date.
 */
export type UnmadeReason =
  | { kind: "missing-country-year"; country: Country; year: number }
  | { kind: "missing-party"; party: Party }
  | { kind: "no-shared-working-day"; parties: Party[] };

/** A Schedule, or the reasons it can't be made. */
export type ScheduleOutcome =
  | { kind: "made"; schedule: Schedule }
  | { kind: "unmade"; reasons: UnmadeReason[] };

/** An Off-cycle's Schedule, or the reasons it can't be made. */
export type OffCycleScheduleOutcome =
  | { kind: "made"; schedule: OffCycleSchedule }
  | { kind: "unmade"; reasons: UnmadeReason[] };

/** How many days a date moves looking for a working day before giving up. */
const furthestMove = 31;

/** Where the Pay date rule puts the Pay date for `period`, before any move. */
function payDateByRule(rule: PayDateRule, { last }: PayPeriod) {
  switch (rule.kind) {
    case "last-day":
      return last;
    case "days-before-end":
      return addDays(last, -rule.days);
    case "days-after-end":
      return addDays(last, rule.days);
    case "weekday": {
      const weekday = weekdays.indexOf(rule.weekday) + 1;
      if (rule.placement === "last-of-period") {
        const back = (isoWeekdayOf(last) - weekday + 7) % 7;
        return addDays(last, -back);
      }
      const on = (weekday - isoWeekdayOf(last) + 7) % 7 || 7;
      return addDays(last, on);
    }
    case "day-of-month": {
      // In the period's last month, or the one after (ADR 0090): a Monthly
      // period's only month.
      const { year, month } = partsOf(last);
      const end = partsOf(
        monthEnd(
          isoFrom(year, rule.month === "period-month" ? month : month + 1, 1),
        ),
      );
      return isoFrom(end.year, end.month, Math.min(rule.day, end.day));
    }
  }
}

/** One Party, with its role and place. */
export interface PlacedParty extends PartyPlace {
  party: Party;
}

/**
 * Why `date` isn't a working day for each of `parties` in `calendar`, as
 * a calculation would say: empty when every one of them works then.
 */
export function whyNotWorkingOn(
  calendar: Calendar,
  parties: readonly PlacedParty[],
  date: string,
): MoveReason[] {
  const { whyNotWorking } = workingDays(calendar);
  return parties.flatMap((party) => whyNotWorking(party, date));
}

/**
 * The Working days of a calendar, for one Party at a time: walking day by
 * day, it notes each Country-year it needed and doesn't hold.
 */
function workingDays({ workingWeeks, countryYears }: Calendar) {
  const missing = new Map<string, UnmadeReason>();
  const held = new Set(
    countryYears.map(({ country, year }) => `${country} ${year}`),
  );

  /**
   * Why `date` isn't a working day for `party`: empty when it is. Its
   * Holidays on a date it has as a Worked Holiday give no reason, but its
   * Closures and a day outside the Working week still do.
   */
  function whyNotWorking(party: PlacedParty, date: string): MoveReason[] {
    const year = partsOf(date).year;
    if (!held.has(`${party.country} ${year}`)) {
      missing.set(`${party.country} ${year}`, {
        kind: "missing-country-year",
        country: party.country,
        year,
      });
    }
    const worked = party.workedHolidays?.includes(date) ?? false;
    const reasons: MoveReason[] = countryYears
      .filter(({ country }) => !worked && country === party.country)
      .flatMap(({ holidays }) => holidays)
      .filter(
        (holiday) =>
          (holiday.observed ?? holiday.date) === date &&
          (holiday.regions.length === 0 ||
            (party.region !== null && holiday.regions.includes(party.region))),
      )
      .map((holiday) => ({
        kind: "holiday",
        name: holiday.name,
        party: party.party,
        place: holiday.regions.length === 0 ? party.country : party.region!,
      }));
    for (const closure of party.closures ?? []) {
      if (closure.date !== date) continue;
      reasons.push({ kind: "closure", name: closure.name, party: party.party });
    }
    if (
      !workingWeekOf(workingWeeks, party.country).includes(isoWeekdayOf(date))
    ) {
      reasons.push({
        kind: "outside-working-week",
        party: party.party,
        country: party.country,
      });
    }
    return reasons;
  }

  return { whyNotWorking, missing };
}

/** `country`'s Working week: Monday to Friday unless one is set. */
function workingWeekOf(workingWeeks: readonly WorkingWeek[], country: Country) {
  return (
    workingWeeks.find((each) => each.country === country)?.days ??
    mondayToFriday
  );
}

/**
 * The Schedule of `period` for `input`: the Pay date by its rule, then each
 * Milestone out from it by its gap from where its neighbour landed, each
 * moved off its Parties' non-working days, away from the Pay date (the Pay
 * date earlier, unless its rule puts it after the period ends). Or the
 * reasons it can't be made.
 */
export function calculateSchedule(
  input: ScheduleInput,
  period: PayPeriod,
): ScheduleOutcome {
  const { structure } = input;
  const payDate = payDateByRule(structure.rule, period);
  const outcome = calculate(input, payDate, payDate > period.last ? 1 : -1);
  if (outcome.kind === "unmade") return outcome;
  const { milestoneSetVersionId, ...kept } = outcome.inputs;
  return {
    kind: "made",
    schedule: {
      period,
      dates: outcome.dates,
      inputs: {
        milestoneSetVersionId,
        frequency: structure.frequency,
        periodStart: structure.periodStart,
        rule: structure.rule,
        ...kept,
      },
    },
  };
}

/**
 * The Schedule of an Off-cycle for `input`: its picked Pay date, moved to
 * the working day before should it not be one, then each Milestone out
 * from it as a Cycle's are (ADR 0051). Or the reasons it can't be made.
 */
export function calculateOffCycleSchedule(
  input: OffCycleScheduleInput,
): OffCycleScheduleOutcome {
  const outcome = calculate(input, input.payDate, -1);
  if (outcome.kind === "unmade") return outcome;
  const { milestoneSetVersionId, ...kept } = outcome.inputs;
  return {
    kind: "made",
    schedule: {
      dates: outcome.dates,
      inputs: { milestoneSetVersionId, payDate: input.payDate, ...kept },
    },
  };
}

/**
 * The dates out from `payDate`, before any move, for `input`: the Pay date
 * moved by `step` off non-working days, then each Milestone by its gap
 * from where its neighbour landed, each moved away from the Pay date. With
 * what they were built from, or the reasons they can't be made.
 */
function calculate(
  input: CommonInput,
  payDate: string,
  step: 1 | -1,
):
  | { kind: "made"; dates: ScheduleDate[]; inputs: CommonInputs }
  | { kind: "unmade"; reasons: UnmadeReason[] } {
  const { milestoneSetVersion, calendar } = input;
  const { milestones } = milestoneSetVersion;
  const { whyNotWorking, missing } = workingDays(calendar);
  const missingParties = new Set<Party>();
  const unshared = new Map<string, UnmadeReason>();

  /**
   * A Milestone's Parties the Pay group has, noting the missing ones: the
   * Operations team whenever it names one and the Legal Entity has none,
   * as every Legal Entity is to have one, and the others only when it
   * keeps none of its Parties.
   */
  function partiesOf(milestone: Milestone): PlacedParty[] {
    const named = partyKinds.filter((party) => milestone[party]);
    const kept = named.flatMap((party) => {
      const place = input.parties[party];
      return place ? [{ party, ...place }] : [];
    });
    const missing =
      kept.length === 0
        ? named
        : named.filter(
            (party) => party === "operationsTeam" && !input.parties[party],
          );
    for (const party of missing) missingParties.add(party);
    return kept;
  }

  /**
   * `gapAlone` moved a day at a time by `step` until every Party works.
   * When their Working weeks share no day, or no day within `furthestMove`
   * works, it notes them and leaves the date where it was.
   */
  function land(milestone: Milestone, gapAlone: string, step: 1 | -1) {
    const kept = partiesOf(milestone);
    const reasonsOn = (date: string) =>
      kept.flatMap((party) => whyNotWorking(party, date));
    const movedBecause = reasonsOn(gapAlone);
    const at = (landed: string) => ({
      milestone: milestone.name,
      gapAlone,
      landed,
      movedBecause,
    });
    const giveUp = () => {
      const named = kept.map(({ party }) => party);
      unshared.set(named.join(" "), {
        kind: "no-shared-working-day",
        parties: named,
      });
      return at(gapAlone);
    };
    const sharedDays = kept.reduce<readonly IsoWeekday[]>(
      (days, { country }) => {
        const week = workingWeekOf(calendar.workingWeeks, country);
        return days.filter((day) => week.includes(day));
      },
      isoWeekdays,
    );
    if (sharedDays.length === 0) return giveUp();
    let landed = gapAlone;
    const worksOn = (date: string) =>
      kept.every((party) => whyNotWorking(party, date).length === 0);
    for (let moved = 0; !worksOn(landed); moved++) {
      if (moved === furthestMove) return giveUp();
      landed = addDays(landed, step);
    }
    return at(landed);
  }

  const payDateAt = milestones.findIndex(({ side }) => side === "pay-date");
  const dates: ScheduleDate[] = [];
  dates[payDateAt] = land(milestones[payDateAt]!, payDate, step);
  for (let index = payDateAt - 1; index >= 0; index--) {
    const milestone = milestones[index]!;
    const from = dates[index + 1]!.landed;
    dates[index] = land(milestone, addDays(from, -milestone.days), -1);
  }
  for (let index = payDateAt + 1; index < milestones.length; index++) {
    const milestone = milestones[index]!;
    const from = dates[index - 1]!.landed;
    dates[index] = land(milestone, addDays(from, milestone.days), 1);
  }

  if (missingParties.size > 0 || missing.size > 0 || unshared.size > 0) {
    return {
      kind: "unmade",
      reasons: [
        ...partyKinds
          .filter((party) => missingParties.has(party))
          .map((party): UnmadeReason => ({ kind: "missing-party", party })),
        ...[...missing.keys()].sort().map((key) => missing.get(key)!),
        ...unshared.values(),
      ],
    };
  }

  // Its span: from its first date, gap-alone or landed, to its last.
  const spanned = dates.flatMap(({ gapAlone, landed }) => [gapAlone, landed]);
  const first = spanned.reduce((a, b) => (a < b ? a : b));
  const last = spanned.reduce((a, b) => (a > b ? a : b));
  const used = new Map<Party, PartyPlace>();
  const inSpan = (date: string) => date >= first && date <= last;
  for (const milestone of milestones) {
    for (const {
      party,
      closures = [],
      workedHolidays = [],
      ...place
    } of partiesOf(milestone)) {
      // A list with none in the span is left out, as a Schedule stored
      // before Parties had them has none.
      const closed = closures.filter(({ date }) => inSpan(date));
      const worked = workedHolidays.filter(inSpan);
      used.set(party, {
        ...place,
        ...(closed.length > 0 && { closures: closed }),
        ...(worked.length > 0 && { workedHolidays: worked }),
      });
    }
  }
  const countries = [
    ...new Set([...used.values()].map((each) => each.country)),
  ];
  return {
    kind: "made",
    dates,
    inputs: {
      milestoneSetVersionId: milestoneSetVersion.id,
      parties: Object.fromEntries(
        partyKinds
          .filter((party) => used.has(party))
          .map((party) => [party, used.get(party)!]),
      ),
      workingWeeks: countries.sort().map((country) => ({
        country,
        days: workingWeekOf(calendar.workingWeeks, country),
      })),
    },
  };
}

/** `value` as JSON with every object's keys in order, as storage may not keep them. */
function canonical(value: unknown): string {
  return JSON.stringify(value, (_, each: unknown) =>
    each && typeof each === "object" && !Array.isArray(each)
      ? Object.fromEntries(
          Object.entries(each).sort(([a], [b]) => (a < b ? -1 : 1)),
        )
      : each,
  );
}

/**
 * Whether `a` and `b` are the same Schedule: the same period (none for an
 * Off-cycle's, which is never the same as a Cycle's), each
 * Milestone's gap-alone and landed dates, and the same inputs. Why a date
 * moved is ignored, as it's never stored (ADR 0059). It decides whether a
 * period matches its Live Schedule or Draft, and whether a Draft is Out of
 * date.
 */
export function sameSchedule(
  a: Schedule | OffCycleSchedule,
  b: Schedule | OffCycleSchedule,
): boolean {
  const compared = ({
    period,
    dates,
    inputs,
  }: Schedule | (OffCycleSchedule & { period?: undefined })) =>
    canonical({
      period,
      dates: dates.map(({ milestone, gapAlone, landed }) => ({
        milestone,
        gapAlone,
        landed,
      })),
      inputs,
    });
  return compared(a) === compared(b);
}
