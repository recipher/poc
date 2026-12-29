// Fixing a Worker's Carry-overs again (ADR 0073), when what one was made by
// changes after its Leave year closed, and on down the chain of those it
// carried into. A corrected Start date redraws the years first, and fixes
// what it wrote by the same walk (`redrawn-carry-overs.server.ts`).
import { SYSTEM } from "@poc/db";
import { addChange, type ChangeFields } from "@poc/history";
import { sql, type Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import { waitingPeriodYoursFrom } from "../lib/accrual.ts";
import {
  type Employment,
  entitlementOf,
  proRatedRule,
} from "../lib/balances.ts";
import {
  type CarryOver,
  carryOverRecord,
  partsTotalOf,
  partsTotalOfCarryOver,
} from "../lib/carry-overs.ts";
import { countsAlike } from "../lib/day-counts.ts";
import { addDays } from "../lib/days.ts";
import { proRateByOf } from "../lib/effective-policy.ts";
import { floatingHolidaysCount } from "../lib/floating-holidays.ts";
import { fillCarryOver } from "../lib/protected-days.ts";
import { allowanceBySteps } from "../lib/steps.ts";
import { dayInUnit } from "../lib/units.ts";
import {
  allowanceOf,
  carryOverColumns,
  carryOverOf,
  type CarryOverRow,
  changeFieldsOf,
  closedStepsOf,
  columnsOf,
  partOf,
} from "./carry-over-rows.server.ts";
import {
  announcesNothing,
  averageDaysOf,
  tiersApart,
} from "./carry-overs.server.ts";
import { readAdjustments } from "./held-adjustments.server.ts";
import { readHeldRows, readStepsOf } from "./held-carry-overs.server.ts";
import { readHeldHolidays } from "./held-holidays.server.ts";
import {
  coveredByType,
  coveringOf,
  notForArrivals,
  passingOf,
  sameParts,
  writeParts,
} from "./protected-days.server.ts";
import {
  openSinceOf,
  readLeftOutDays,
  readOccasionDays,
  readStandingDays,
} from "./standing-time-off.server.ts";
import { writeTierParts } from "./tier-parts.server.ts";
import { createTimeOffReads } from "./time-off-reads.server.ts";
import { waitingPeriodFrom } from "./waiting-period-columns.server.ts";

/**
 * The causes System gives for fixing a Carry-over again, as its Changes'
 * `reason`: a fixed list, worded for the History (ADR 0073).
 */
export const carryOverCauses = {
  timeOffChanged: "Time off in the year changed",
  startDateChanged: "Start date changed",
  serviceDateChanged: "Service date changed",
  leavingDateChanged: "Leaving date changed",
  carryOverChanged: "Carry-over into the year changed",
  workingPatternChanged: "Working pattern changed",
} as const;

/** A cause System gives for fixing a Carry-over again. */
export type CarryOverCause =
  (typeof carryOverCauses)[keyof typeof carryOverCauses];

/** A cause that changed days, those from `from` to `to`, inclusive. */
interface DaysChanged {
  from: string;
  to: string;
  cause: Exclude<CarryOverCause, typeof carryOverCauses.serviceDateChanged>;
}

/**
 * A changed Service date: it changes only which Step a year has, so there are
 * no days to give.
 */
interface ServiceDateChanged {
  from?: undefined;
  to?: undefined;
  cause: typeof carryOverCauses.serviceDateChanged;
}

/**
 * Fixes again, in `trx`, the Carry-overs of the Worker with `workerId`
 * whose closed Leave year overlaps `from` to `to`, inclusive, or, where
 * its stored Waiting period ends after the year, the days to its end,
 * because of `cause`; for a changed Start date or Leaving date, also each
 * whose stored Steps now give its year another Allowance, whenever it was
 * (ADR 0105), which it's then fixed by, and for a changed Service date,
 * only those; then on down the chain, as `fixChain` does.
 * Nothing is announced. Call it in the write's transaction, under the
 * Worker's lock (`lockWorker`). Resolves to how many it changed.
 */
export async function fixCarryOversAgain(
  trx: Transaction<DB>,
  {
    workerId,
    today,
    ...changed
  }: { workerId: string; today: string } & (DaysChanged | ServiceDateChanged),
): Promise<number> {
  const chain = await readChain(trx, workerId, changed);
  if (!chain?.rows.some(chain.touched)) return 0;
  return fixChain(trx, chain, today, (row) =>
    chain.touched(row) ? chain.reachedBy(row) : undefined,
  );
}

/** Why, and by what, a Carry-over is fixed again. */
export interface FixingAgain {
  cause: CarryOverCause;
  /**
   * Whether its Floating Holidays, where it stored any, are counted again:
   * only for the dates that bound them.
   */
  countsHolidays?: boolean;
  /** Whether the Working days inside leave in weeks are counted again. */
  countsWeeks?: boolean;
  /**
   * Where a redraw wrote its dates (`redrawCarryOvers`), so it always has its
   * Change: its History's fields as they were, `null` for one it added.
   */
  redrawnFrom?: ChangeFields | null;
}

/** A Worker's Carry-overs, oldest first, as a change may reach them. */
interface Chain {
  workerId: string;
  rows: readonly StoredRow[];
  employment: Employment & { leavingDate: string | null };
  /** Whether the change reaches `row`, not only down the chain. */
  touched: (row: CarryOverRow) => boolean;
  /** How one the change reaches is fixed again. */
  reachedBy: (row: CarryOverRow) => FixingAgain;
  /**
   * The Allowance `row`'s stored Steps give its year by the dates as they
   * are now, where they give it another.
   */
  allowanceAgain: (row: CarryOverRow) => number | undefined;
}

type StoredRow = CarryOverRow & {
  version: number;
  capsProRatedPartYear: boolean;
};

/**
 * The Worker's Carry-overs and which of them `cause`, of `from` to `to`,
 * reaches; `undefined` where Time has no Copy of them.
 */
export async function readChain(
  trx: Transaction<DB>,
  workerId: string,
  { from, to, cause }: DaysChanged | ServiceDateChanged,
): Promise<Chain | undefined> {
  const rows = await trx
    .selectFrom("carryOvers")
    .select([...carryOverColumns, "version", "capsProRatedPartYear"])
    .where("workerId", "=", workerId)
    .orderBy("anchor")
    .orderBy("typeId")
    .execute();
  const employment = await trx
    .selectFrom("workerCopies")
    .select(["startDate", "serviceDate", "leavingDate"])
    .where("id", "=", workerId)
    .executeTakeFirst();
  if (!employment) return undefined;
  // A closed year reaches on to the end of the Waiting period it was fixed
  // by, where that's later: a Leaving date before then cuts it short, so
  // none of the year's Allowance is the Worker's (ADR 0098).
  const reachOf = (row: CarryOverRow) => {
    const waitingPeriod = waitingPeriodFrom(row);
    const waitedTo =
      waitingPeriod &&
      addDays(waitingPeriodYoursFrom(employment.startDate, waitingPeriod), -1);
    return waitedTo && waitedTo > row.yearLastDay ? waitedTo : row.yearLastDay;
  };
  const overlapping = (row: CarryOverRow) =>
    from !== undefined && row.yearFirstDay <= to && reachOf(row) >= from;
  const datesChanged =
    cause === carryOverCauses.startDateChanged ||
    cause === carryOverCauses.serviceDateChanged ||
    cause === carryOverCauses.leavingDateChanged;
  const steps = await readStepsOf(trx, rows);
  const allowanceAgain = (row: CarryOverRow) => {
    const closed = datesChanged && closedStepsOf(row, steps.get(row.id));
    if (!closed) return undefined;
    const { allowance } = allowanceBySteps({
      allowance: closed.ownAllowance,
      steps: closed,
      bounds: { start: row.yearFirstDay, end: row.yearLastDay },
      employment,
    });
    return allowance === allowanceOf(row) ? undefined : allowance;
  };
  return {
    workerId,
    rows,
    employment,
    touched: (row) => overlapping(row) || allowanceAgain(row) !== undefined,
    reachedBy: (row) => ({
      cause,
      countsHolidays: datesChanged && overlapping(row),
      countsWeeks: cause === carryOverCauses.timeOffChanged,
    }),
    allowanceAgain,
  };
}

/**
 * Fixes again, in `trx`, each Carry-over of `chain` that `fixingOf` says to,
 * oldest first, then on down the chain: a later one whose Leave year the days
 * carried of a fixed one count in, for "Carry-over into the year changed",
 * until nothing changes. One of a Type now counted per Rolling period in other
 * days than it closed by is left as it is. Each is fixed by its stored bounds, the twelve
 * months they were cut from where they were, Allowance,
 * Waiting period, Paused by list, Floating Holidays and rule, never
 * today's Policy, its year cut by the days its year's Standing Time off of
 * a Type on that list pauses now, the Allowance pro-rated
 * by the Worker's Start date and Leaving date as their Copy holds them now.
 * For a changed Start date or Leaving date, one whose Floating Holidays
 * were stored Floating counts them again, between the dates as they are
 * now, from the Holidays the Copies hold now (ADR 0078). What was left
 * is its year's Balance (Requested Leave counted as used, Open Absence
 * counted to `today`, the Lapse of what was carried into it taken off), and
 * the days carried its carry sum, or nothing when the Worker is no longer
 * employed on its anchor day. One whose
 * figures change sets `fixed_at` and adds an Edited Change by System, with
 * the cause as its reason; one that comes out the same is left alone, unless
 * a redraw wrote it. Resolves to how many it changed.
 */
export async function fixChain(
  trx: Transaction<DB>,
  { workerId, rows, employment, allowanceAgain }: Chain,
  today: string,
  fixingOf: (row: CarryOverRow) => FixingAgain | undefined,
): Promise<number> {
  const reads = createTimeOffReads(trx, SYSTEM, announcesNothing);
  const first = rows.map(({ yearFirstDay }) => yearFirstDay).sort()[0]!;
  const last = rows
    .map(({ yearLastDay }) => yearLastDay)
    .sort()
    .at(-1)!;
  const spans = [{ workerId, from: first, to: last }];
  // Read once, for all who read its days so far.
  const open = openSinceOf(trx, [workerId], today);
  const [
    standingDays,
    occasionDays,
    leftOutDays,
    adjustments,
    held,
    found,
    { standardDay, averageOn },
  ] = await Promise.all([
    readStandingDays(trx, spans, today, open),
    readOccasionDays(trx, spans, today, open),
    readLeftOutDays(trx, spans, today, open),
    readAdjustments(trx, [workerId]),
    readHeldHolidays(trx, [workerId]),
    reads.workerPolicy(workerId),
    averageDaysOf(trx, workerId, today),
  ]);
  const days = standingDays.get(workerId)!;
  // What pauses a closed year's Accrual, read only where one stored a
  // Paused by list (ADR 0097, ADR 0098).
  const pausing = rows.some(({ pausedBy }) => pausedBy.length > 0)
    ? await reads.standingTimeOff(workerId, first, last)
    : [];
  // With their extensions, as read: days passing on keep their date.
  const stored = await readHeldRows(trx, rows);
  const carryOvers = stored.map(({ carryOver }) => carryOver);
  const holidays = held.get(workerId);
  // What each Type's Allowance is pro-rated by, as today's Policy says
  // (ADR 0069): its Working patterns and Full-time week, where it pro-rates.
  const countingOf = (typeId: string) =>
    found?.policy.types.find(({ type }) => type.id === typeId)?.settings
      .counting;
  // Per Rolling period, a closed year's days count as today's Policy says
  // (ADR 0119), not as it closed: they say nothing of what was left of it.
  const countsOtherwise = (was: CarryOver) => {
    const counting = countingOf(was.typeId);
    return (
      counting?.per === "rolling" &&
      !countsAlike(
        { unit: counting.unit ?? "days", dayCount: counting.dayCount },
        { unit: was.unit ?? "days", dayCount: was.dayCount },
      )
    );
  };
  const proRateByFor = (typeId: string) => {
    const counting = countingOf(typeId);
    return found &&
      holidays &&
      counting?.per === "leaveYear" &&
      counting.proRate !== false
      ? proRateByOf(found.policy, holidays)
      : undefined;
  };
  const changedIds = new Set<string>();
  let fixed = 0;
  for (const [index, beside] of stored.entries()) {
    const { row, parts: storedParts, tierParts: storedTier } = beside;
    const was = carryOvers[index]!;
    const bounds = { start: was.yearFirstDay, end: was.yearLastDay };
    const ofType = carryOvers.filter(({ typeId }) => typeId === was.typeId);
    const carriedIn = ofType.some(
      (other) =>
        changedIds.has(other.id) &&
        other.anchor >= bounds.start &&
        other.anchor <= bounds.end,
    );
    const fixing =
      fixingOf(row) ??
      (carriedIn ? { cause: carryOverCauses.carryOverChanged } : undefined);
    if (fixing === undefined) continue;
    const { cause, countsHolidays, countsWeeks, redrawnFrom } = fixing;
    const isRedrawn = redrawnFrom !== undefined;
    if (!isRedrawn && countsOtherwise(was)) continue;
    // Counted again only where they were stored Floating.
    const floatingHolidays =
      countsHolidays && was.floatingHolidays !== undefined
        ? holidays
          ? floatingHolidaysCount(holidays, bounds, employment)
          : 0
        : was.floatingHolidays;
    const allowance = allowanceAgain(row) ?? was.allowance;
    const fixedWas = {
      ...was,
      allowance,
      ...(floatingHolidays === undefined ? {} : { floatingHolidays }),
    };
    // Fixed again in the unit it was fixed in, each day as that counts it.
    const unit = was.unit ?? "days";
    const inYear = days
      .filter(
        (day) =>
          day.typeId === was.typeId &&
          day.date >= bounds.start &&
          day.date <= bounds.end,
      )
      .map(dayInUnit(unit));
    // Less the Lapse of what was carried into it, as `balancesOf` counts
    // it when the Carry-over is first made.
    const proRateBy = proRateByFor(was.typeId);
    const entitlement = entitlementOf({
      allowance,
      // By the list it stored, as its closed year reads it.
      ...(was.pausedBy && { paused: { by: was.pausedBy, pieces: pausing } }),
      bounds,
      employment,
      adjustments: adjustments.filter(({ typeId }) => typeId === was.typeId),
      carryOvers: ofType.map((carryOver) =>
        carryOver.id === was.id ? fixedWas : carryOver,
      ),
      use: { days: inYear, today },
      unit,
      dayCount: was.dayCount,
      standardDay,
      averageOn,
      ...(proRateBy && { proRateBy }),
    });
    const used = inYear.reduce((total, { amount }) => total + amount, 0);
    const leftOver = entitlement.days - used;
    // A Worker no longer employed on the anchor day carries nothing.
    const employedOnAnchor =
      employment.startDate <= was.anchor &&
      (employment.leavingDate === null || employment.leavingDate >= was.anchor);
    // Filled again by its stored protecting Types, Working days inside
    // leave in weeks counted again only when Time off changed.
    const protectors = was.rule.protectedBy;
    const covered = await coveredByType(trx, {
      workerId,
      bounds,
      typeIds: protectors.map(({ typeId }) => typeId),
      days,
      occasionDays: [
        ...occasionDays.get(workerId)!,
        ...notForArrivals(leftOutDays.get(workerId)!),
      ],
    });
    // Cut as when it was made: one made before ADR 0088 by its pattern
    // ratio alone.
    const proRated = proRatedRule(
      was.rule,
      entitlement,
      unit,
      row.capsProRatedPartYear,
    );
    const filled = fillCarryOver({
      left: leftOver,
      rule: proRated,
      anchor: was.anchor,
      employed: employedOnAnchor,
      passing: passingOf(entitlement.carryOvers ?? [], entitlement, {
        bounds,
        cutFrom: was.cutFrom,
      }).filter(({ unused }) => unused > 0),
      protectors: coveringOf(
        protectors,
        (typeId) =>
          storedParts.find(({ protectorTypeId }) => protectorTypeId === typeId)
            ?.protectorName ?? typeId,
        covered,
        { unit, dayCount: was.dayCount },
        countsWeeks
          ? undefined
          : (typeId) =>
              storedParts.find(
                (part) => !part.passing && part.protectorTypeId === typeId,
              )?.coveredInWeeks ?? 0,
      ),
    });
    const carried = filled.days;
    const { parts: filledParts, second } = tiersApart(filled.parts);
    const secondWas = storedTier.find(({ tier }) => tier === 2)?.days ?? 0;
    const partsChanged = !sameParts(filledParts, storedParts);
    if (
      !isRedrawn &&
      allowance === was.allowance &&
      leftOver === was.leftOver &&
      carried === was.days &&
      second === secondWas &&
      floatingHolidays === was.floatingHolidays &&
      !partsChanged
    ) {
      // Its caps as pro-rated may move though its days don't, as a
      // Working pattern changes: kept in step, which is no Change.
      if (
        storedTier.some(
          ({ tier, proRatedCap }) =>
            proRatedCap !== proRated.tiers[tier - 1]?.cap,
        )
      ) {
        await writeTierParts(trx, was.id, {
          unit,
          rule: was.rule,
          proRated,
          anchor: was.anchor,
          cutFrom: was.cutFrom,
          days: carried,
          second,
        });
      }
      continue;
    }
    const added = redrawnFrom === null;
    const after = await trx
      .updateTable("carryOvers")
      .set({
        floatingHolidays: floatingHolidays ?? null,
        ...columnsOf(unit, {
          allowance,
          leftOver,
          deficit: Math.min(carried, 0),
          protectedDays: partsTotalOf(filledParts),
        }),
        ...(!added && {
          fixedAt: sql<Date>`now()`,
          version: sql<number>`version + 1`,
        }),
      })
      .where("id", "=", was.id)
      .returning([...carryOverColumns, "version"])
      .executeTakeFirstOrThrow();
    const parts = partsChanged
      ? await writeParts(trx, was, unit, filledParts, storedParts)
      : storedParts.map(partOf);
    const tierParts = await writeTierParts(trx, was.id, {
      unit,
      rule: was.rule,
      proRated,
      anchor: was.anchor,
      cutFrom: was.cutFrom,
      days: carried,
      second,
    });
    const now = { ...beside, parts, tierParts };
    await addChange(trx, {
      record: carryOverRecord,
      kind: added ? "added" : "edited",
      by: SYSTEM,
      reason: cause,
      before: isRedrawn ? redrawnFrom : changeFieldsOf(row, beside),
      after: changeFieldsOf(after, now),
    });
    carryOvers[index] = carryOverOf(after, now);
    if (
      isRedrawn ||
      carried !== was.days ||
      partsTotalOfCarryOver(was) !== partsTotalOf(parts) + second
    ) {
      changedIds.add(was.id);
    }
    fixed += 1;
  }
  return fixed;
}
