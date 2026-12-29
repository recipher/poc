// A Carry-over's parts beyond its Tiers' own rows, read with it and
// written when it's made or fixed again: its Protected days (ADR 0085),
// measured from the protecting Types' Standing Time off in the closed
// year, and the parts passing through from the Carry-over before (ADR
// 0088). They're stored in `carry_over_protected_days`, the table's name
// from before they held more than Protected days, which the server a
// deploy behind still reads.
import { newId } from "@poc/db";
import { mondayToFriday } from "@poc/ui/lib/working-weeks";
import { sql, type Kysely, type RawBuilder, type Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import type { Entitlement, StandingDay } from "../lib/balances.ts";
import {
  type CarryOver,
  ordinaryUseByOf,
  isKeptForGood,
  type CarryOverPart,
} from "../lib/carry-overs.ts";
import type { AmountUnit } from "../lib/average-working-day.ts";
import type { DayCount } from "../lib/day-counts.ts";
import type { LeaveYearBounds, WorkerLeaveYear } from "../lib/leave-year.ts";
import {
  calendarDaysCovered,
  type CoveringProtector,
  type PassingPart,
} from "../lib/protected-days.ts";
import { countTimeOff, standingStates } from "../lib/time-off.ts";
import type { LeaveYearUnit } from "../lib/policies.ts";
import { countsEveryDay, heldInMinutes, type Unit } from "../lib/unit-facts.ts";
import { type WorkingCalendar } from "../lib/working-days.ts";
import { groupedBy } from "../lib/grouped.ts";
import {
  type LeftOutDay,
  readTimeOffTouching,
} from "./standing-time-off.server.ts";
import { calendarFor } from "./time-off-core.server.ts";
import {
  amountFromColumns,
  inDaysColumn,
  inMinutesColumn,
} from "./unit-columns.server.ts";

/** A part as stored, with whose Carry-over it is. */
export type StoredCarryOverPart = CarryOverPart & {
  id: string;
  carryOverId: string;
};

/**
 * The last day of the Leave year from `carriedFrom` that days in the
 * Carry-over with id `carryOverId` were left in: where the same Type's
 * Carry-over out of it says it ended, or none without one.
 */
export const carriedToOf = (
  carryOverId: RawBuilder<unknown>,
  carriedFrom: RawBuilder<unknown>,
) => sql<string | null>`(
  select origin.year_last_day
  from carry_overs holder
  join carry_overs origin
    on origin.worker_id = holder.worker_id
    and origin.type_id = holder.type_id
    and origin.year_first_day = ${carriedFrom}
  where holder.id = ${carryOverId}
  order by origin.anchor
  limit 1
)`;

/**
 * The parts of the Carry-overs with `carryOverIds`, by Carry-over, in the
 * order they were filled: those passing through, the longest use-by date
 * first, the oldest year first on a tie, then those newly Protected, the
 * longest expiry first (for good longest of all), each by its protecting
 * Type's id on a tie, days carried by the ordinary rule first.
 */
export async function readParts(
  on: Kysely<DB>,
  carryOverIds: readonly string[],
): Promise<Map<string, StoredCarryOverPart[]>> {
  if (carryOverIds.length === 0) return new Map();
  const rows = await on
    .selectFrom("carryOverProtectedDays")
    .leftJoin("types", "types.id", "carryOverProtectedDays.protectorTypeId")
    .select([
      "carryOverProtectedDays.id",
      "carryOverProtectedDays.carryOverId",
      "carryOverProtectedDays.protectorTypeId",
      "types.name as protectorName",
      "carryOverProtectedDays.passing",
      "carryOverProtectedDays.carriedFrom",
      "carryOverProtectedDays.expiryMonths",
      "carryOverProtectedDays.useBy",
      "carryOverProtectedDays.unit",
      "carryOverProtectedDays.covered",
      "carryOverProtectedDays.coveredInWeeks",
      "carryOverProtectedDays.days",
      "carryOverProtectedDays.coveredMinutes",
      "carryOverProtectedDays.coveredInWeeksMinutes",
      "carryOverProtectedDays.minutes",
      "carryOverProtectedDays.remindedAt",
      carriedToOf(
        sql.ref("carryOverProtectedDays.carryOverId"),
        sql.ref("carryOverProtectedDays.carriedFrom"),
      ).as("carriedTo"),
    ])
    .where(
      "carryOverProtectedDays.carryOverId",
      "=",
      sql<string>`any(${[...carryOverIds]}::text[])`,
    )
    .execute();
  // Each in its unit, its Carry-over's: in hours, its minutes columns.
  const parts = rows
    .map((row): StoredCarryOverPart => {
      const covered = amountFromColumns(
        row.unit,
        row.covered,
        row.coveredMinutes,
      );
      const coveredInWeeks = amountFromColumns(
        row.unit,
        row.coveredInWeeks,
        row.coveredInWeeksMinutes,
      );
      return {
        id: row.id,
        carryOverId: row.carryOverId,
        protectorTypeId: row.protectorTypeId,
        protectorName: row.protectorName,
        carriedFrom: row.carriedFrom,
        ...(row.carriedTo === null ? {} : { carriedTo: row.carriedTo }),
        passing: row.passing,
        expiryMonths: row.expiryMonths,
        useBy: row.useBy,
        ...(covered === null
          ? {}
          : { covered, coveredInWeeks: coveredInWeeks ?? 0 }),
        days: amountFromColumns(row.unit, row.days, row.minutes)!,
        remindedAt:
          row.remindedAt === null ? null : row.remindedAt.toISOString(),
      };
    })
    .sort(fillOrder);
  return groupedBy(
    parts,
    ({ carryOverId }) => carryOverId,
    (part) => part,
  );
}

/** Later first, none (for good) latest of all. */
const laterFirst = (a: string | number | null, b: string | number | null) =>
  a === b ? 0 : a === null ? -1 : b === null ? 1 : a > b ? -1 : 1;

/** Earlier first, none first of all. */
const earlierFirst = (a: string | null, b: string | null) =>
  a === b ? 0 : a === null ? -1 : b === null ? 1 : a < b ? -1 : 1;

/** The order parts are filled in, as `fillCarryOver` fills them. */
const fillOrder = (a: StoredCarryOverPart, b: StoredCarryOverPart) =>
  Number(a.passing === false) - Number(b.passing === false) ||
  (a.passing
    ? laterFirst(a.useBy, b.useBy) ||
      earlierFirst(a.carriedFrom ?? null, b.carriedFrom ?? null)
    : laterFirst(a.expiryMonths, b.expiryMonths)) ||
  earlierFirst(a.protectorTypeId, b.protectorTypeId);

/**
 * The parts of `carryOvers`, which count in the Leave year `bounds`, that
 * outlast it, with how many of their days Standing Time off left unused
 * (`uses` and `partUses`, in their order): what passes into the Carry-over
 * out of the year. Each Carry-over's days carried by the ordinary rule
 * that outlast the year pass as a part with no protecting Type (ADR
 * 0088), as does a second Tier's part; those kept for good stay in
 * what's left, carried by the rule, but out of a cut-down year
 * (`cutFrom`), whose rule would end them with the next, they pass too, so
 * that they're still kept for good (ADR 0106).
 */
export function passingOf(
  carryOvers: readonly CarryOver[],
  { uses, partUses }: Pick<Entitlement, "uses" | "partUses">,
  { bounds, cutFrom }: Pick<WorkerLeaveYear, "bounds" | "cutFrom">,
): PassingPart[] {
  return carryOvers.flatMap((carryOver, index) => {
    const useBy = ordinaryUseByOf(carryOver);
    const ordinary: PassingPart[] =
      carryOver.days > 0 &&
      (useBy === null ? cutFrom !== undefined : useBy > bounds.end)
        ? [
            {
              protectorTypeId: null,
              protectorName: null,
              carriedFrom: carryOver.yearFirstDay,
              expiryMonths: carryOver.rule.tiers[0].expiryMonths,
              useBy,
              remindedAt: carryOver.remindedAt ?? null,
              unused: uses?.[index]?.unused ?? carryOver.days,
            },
          ]
        : [];
    return [
      ...ordinary,
      ...(carryOver.parts ?? []).flatMap((part, partIndex) => {
        if (part.useBy !== null && part.useBy <= bounds.end) return [];
        // A second Tier's kept for good stay in what's left, as the
        // first's do.
        if (isKeptForGood(part) && !cutFrom) return [];
        const unused = partUses?.[index]?.[partIndex]?.unused ?? part.days;
        return [
          {
            protectorTypeId: part.protectorTypeId,
            protectorName: part.protectorName,
            carriedFrom: part.carriedFrom ?? carryOver.yearFirstDay,
            expiryMonths: part.expiryMonths,
            useBy: part.useBy,
            remindedAt: part.remindedAt,
            unused,
          },
        ];
      }),
    ];
  });
}

/** Monday to Friday with no Holidays, where Time holds no Working days. */
const plainWeek: WorkingCalendar = {
  workingWeek: [...mondayToFriday],
  holidays: {},
  closures: {},
  workedHolidays: {},
  floatingHolidays: {},
};

/** Those of `leftOut`, as `readLeftOutDays` has them, but inside leave for an Arrival. */
export const notForArrivals = (leftOut: readonly LeftOutDay[]) =>
  leftOut.filter(({ arrivalId }) => arrivalId === null);

/** What a protecting Type's Standing Time off covered, in Working days, in minutes and in calendar days. */
export interface Covered {
  inDays: number;
  inWeeks: number;
  /** The minutes those days stored: what it covered in hours. */
  minutes: { inDays: number; inWeeks: number };
  /**
   * The days of it by its dates that a Day count counts, every day where
   * missing: what it covered of a Type in calendar days by it.
   */
  calendarDays: (dayCount: DayCount | undefined) => number;
}

/**
 * The Working days the Worker's Standing Time off of each of `typeIds`
 * covered in the Leave year `bounds`, Half days as halves, and the
 * minutes they stored, by Type: from
 * their Standing `days` (which Time off for an Arrival or an Occasion
 * isn't in) plus that in Working days, from its counted days (`inDays`);
 * and that in weeks or calendar days, counted now by the Worker's Working days, Monday to
 * Friday where Time holds none (`inWeeks`, ADR 0084). An Occasion's comes
 * in `occasionDays`, Open Absence's days so far among them, and with them
 * those a Day count leaves out of it or of Time off for neither
 * (`notForArrivals`); an Arrival's are read here. And,
 * for a Type in calendar days, all of it by its dates (`calendarDays`), less
 * what that Type's Day count leaves out by the Worker's calendar now, to the
 * year's end while it's Open, as the year has closed.
 */
export async function coveredByType(
  trx: Transaction<DB>,
  {
    workerId,
    bounds,
    typeIds,
    days,
    occasionDays,
  }: {
    workerId: string;
    bounds: LeaveYearBounds;
    typeIds: readonly string[];
    days: readonly StandingDay[];
    occasionDays: readonly (StandingDay & { unit: Unit })[];
  },
): Promise<Map<string, Covered>> {
  if (typeIds.length === 0) return new Map();
  const touching = await readTimeOffTouching(
    trx,
    [{ workerId, from: bounds.start, to: bounds.end }],
    standingStates,
  );
  const pieces = touching.get(workerId) ?? [];
  const calendar =
    (pieces.some(({ typeId }) => typeIds.includes(typeId))
      ? await calendarFor(trx, workerId, bounds.start, bounds.end)
      : undefined) ?? plainWeek;
  const covered = new Map(
    typeIds.map((typeId): [string, Covered] => [
      typeId,
      {
        inDays: 0,
        inWeeks: 0,
        minutes: { inDays: 0, inWeeks: 0 },
        calendarDays: (dayCount) =>
          calendarDaysCovered(typeId, bounds, pieces, bounds.end, {
            dayCount,
            calendar,
          }),
      },
    ]),
  );
  const inBounds = ({ date }: StandingDay) =>
    date >= bounds.start && date <= bounds.end;
  const itsInWeeks = occasionDays.filter(
    (day) =>
      countsEveryDay(day.unit) && covered.has(day.typeId) && inBounds(day),
  );
  for (const day of [
    ...days,
    ...occasionDays.filter(({ unit }) => !countsEveryDay(unit)),
  ]) {
    // In calendar days, one that isn't a Working day has no length.
    if (!inBounds(day) || day.minutes === 0) continue;
    const entry = covered.get(day.typeId);
    if (!entry) continue;
    entry.inDays += day.amount;
    entry.minutes.inDays += day.minutes;
  }
  const arrivalLeave = await trx
    .selectFrom("timeOff")
    .innerJoin("arrivalTypes", (join) =>
      join
        .onRef("arrivalTypes.arrivalId", "=", "timeOff.arrivalId")
        .onRef("arrivalTypes.typeId", "=", "timeOff.typeId"),
    )
    .select([
      "timeOff.id",
      "timeOff.typeId",
      "timeOff.firstDay",
      "timeOff.lastDay",
      "arrivalTypes.unit",
    ])
    .where("timeOff.workerId", "=", workerId)
    .where("timeOff.state", "in", ["requested", "approved", "recorded"])
    .where("timeOff.typeId", "=", sql<string>`any(${[...typeIds]}::text[])`)
    .where("timeOff.firstDay", "<=", bounds.end)
    .where("timeOff.lastDay", ">=", bounds.start)
    .execute();
  const inDays = arrivalLeave.filter(({ unit }) => !countsEveryDay(unit));
  if (inDays.length > 0) {
    const counted = await trx
      .selectFrom("timeOffDays")
      .innerJoin("timeOff", "timeOff.id", "timeOffDays.timeOffId")
      .select(["timeOff.typeId", "timeOffDays.amount", "timeOffDays.minutes"])
      .where(
        "timeOffDays.timeOffId",
        "=",
        sql<string>`any(${inDays.map(({ id }) => id)}::text[])`,
      )
      .where("timeOffDays.date", ">=", bounds.start)
      .where("timeOffDays.date", "<=", bounds.end)
      .execute();
    for (const { typeId, amount, minutes } of counted) {
      const entry = covered.get(typeId)!;
      entry.inDays += Number(amount);
      entry.minutes.inDays += minutes;
    }
  }
  const inWeeks = arrivalLeave.filter(({ unit }) => countsEveryDay(unit));
  if (inWeeks.length > 0 || itsInWeeks.length > 0) {
    const spans = [
      ...inWeeks.map(({ typeId, firstDay, lastDay }) => ({
        typeId,
        firstDay: firstDay > bounds.start ? firstDay : bounds.start,
        lastDay: lastDay! < bounds.end ? lastDay! : bounds.end,
      })),
      ...itsInWeeks.map(({ typeId, date }) => ({
        typeId,
        firstDay: date,
        lastDay: date,
      })),
    ];
    for (const { typeId, ...span } of spans) {
      const { total, days: countedDays } = countTimeOff(calendar, {
        ...span,
        startsAfternoon: false,
        endsMorning: false,
      });
      const entry = covered.get(typeId)!;
      entry.inWeeks += total;
      entry.minutes.inWeeks += countedDays.reduce(
        (sum, { minutes }) => sum + minutes,
        0,
      );
    }
  }
  return covered;
}

/**
 * The protecting Types of a rule, each with what it covered in `counts`:
 * `covered`'s count, or in hours its minutes, where given, else, for a
 * Carry-over fixed again for another cause, what its `stored` parts
 * counted inside leave in weeks or calendar days. In calendar days, by its
 * dates and the protected Type's Day count.
 */
export function coveringOf(
  protectors: readonly { typeId: string; expiryMonths: number | null }[],
  names: (typeId: string) => string,
  covered: Map<string, Covered>,
  counts: AmountUnit,
  storedInWeeks?: (typeId: string) => number,
): CoveringProtector[] {
  const { unit, dayCount } = counts;
  return protectors.map(({ typeId, expiryMonths }) => {
    const found = covered.get(typeId);
    if (countsEveryDay(unit)) {
      return {
        typeId,
        name: names(typeId),
        expiryMonths,
        covered: found?.calendarDays(dayCount) ?? 0,
        coveredInWeeks: 0,
      };
    }
    const count = !found
      ? { inDays: 0, inWeeks: 0 }
      : heldInMinutes(unit)
        ? found.minutes
        : found;
    const inWeeks = storedInWeeks ? storedInWeeks(typeId) : count.inWeeks;
    return {
      typeId,
      name: names(typeId),
      expiryMonths,
      covered: count.inDays + inWeeks,
      coveredInWeeks: inWeeks,
    };
  });
}

/**
 * One part's key: its protecting Type, whether it passes through, its
 * date, and the year it came from where it passes through.
 */
export const partKeyOf = (
  part: Pick<
    CarryOverPart,
    "protectorTypeId" | "passing" | "useBy" | "carriedFrom"
  >,
) =>
  `${part.protectorTypeId ?? ""}|${part.passing}|${part.useBy ?? ""}|${part.passing ? (part.carriedFrom ?? "") : ""}`;

/**
 * Writes `parts` as the Carry-over's with `id`, in `trx`, beside those it
 * has (`stored`): each matched by `partKeyOf` is updated, keeping its
 * reminded mark where it has one; any other is added, from the Leave year
 * starting `yearFirstDay` unless it says another, unless it passes through
 * keeping nothing. None is ever deleted: one no longer filled keeps nothing.
 * Resolves to the parts as they now stand, in `parts`' order then the rest.
 */
export async function writeParts(
  trx: Transaction<DB>,
  { id: carryOverId, yearFirstDay }: { id: string; yearFirstDay: string },
  unit: LeaveYearUnit,
  parts: readonly CarryOverPart[],
  stored: readonly StoredCarryOverPart[] = [],
): Promise<CarryOverPart[]> {
  const inDays = (value: number | undefined) => inDaysColumn(unit, value);
  const inMinutes = (value: number | undefined) => inMinutesColumn(unit, value);
  const left = new Map(stored.map((part) => [partKeyOf(part), part]));
  const written: CarryOverPart[] = [];
  for (const part of parts) {
    const there = left.get(partKeyOf(part));
    left.delete(partKeyOf(part));
    const remindedAt = there?.remindedAt ?? part.remindedAt;
    const id = there?.id ?? newId();
    const values = {
      expiryMonths: part.expiryMonths,
      unit,
      covered: inDays(part.covered),
      coveredInWeeks: inDays(part.coveredInWeeks),
      days: inDays(part.days),
      coveredMinutes: inMinutes(part.covered),
      coveredInWeeksMinutes: inMinutes(part.coveredInWeeks),
      minutes: inMinutes(part.days),
      remindedAt: remindedAt === null ? null : new Date(remindedAt),
    };
    if (there) {
      await trx
        .updateTable("carryOverProtectedDays")
        .set(values)
        .where("id", "=", there.id)
        .execute();
    } else if (part.passing && part.days === 0) {
      continue;
    } else {
      await trx
        .insertInto("carryOverProtectedDays")
        .values({
          id,
          carryOverId,
          protectorTypeId: part.protectorTypeId,
          passing: part.passing,
          useBy: part.useBy,
          carriedFrom: part.carriedFrom ?? yearFirstDay,
          ...values,
        })
        .execute();
    }
    written.push({
      ...part,
      partId: id,
      carriedFrom: part.carriedFrom ?? yearFirstDay,
      remindedAt,
    });
  }
  for (const part of left.values()) {
    if (part.days !== 0) {
      await trx
        .updateTable("carryOverProtectedDays")
        .set(heldInMinutes(unit) ? { minutes: 0 } : { days: "0" })
        .where("id", "=", part.id)
        .execute();
    }
    written.push({
      partId: part.id,
      protectorTypeId: part.protectorTypeId,
      protectorName: part.protectorName,
      carriedFrom: part.carriedFrom,
      passing: part.passing,
      expiryMonths: part.expiryMonths,
      useBy: part.useBy,
      ...(part.covered === undefined
        ? {}
        : { covered: part.covered, coveredInWeeks: part.coveredInWeeks ?? 0 }),
      days: 0,
      remindedAt: part.remindedAt,
    });
  }
  return written;
}

/**
 * Whether `filled` parts are what's `stored`: each the same days and
 * Working days covered, and no other stored part keeping any.
 */
export function sameParts(
  filled: readonly CarryOverPart[],
  stored: readonly StoredCarryOverPart[],
): boolean {
  const there = new Map(stored.map((part) => [partKeyOf(part), part]));
  for (const part of filled) {
    const was = there.get(partKeyOf(part));
    there.delete(partKeyOf(part));
    if (!was) {
      if (part.passing && part.days === 0) continue;
      return false;
    }
    if (
      was.days !== part.days ||
      was.covered !== part.covered ||
      was.coveredInWeeks !== part.coveredInWeeks
    ) {
      return false;
    }
  }
  return [...there.values()].every(({ days }) => days === 0);
}
