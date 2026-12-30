import { SYSTEM } from "@poc/db";
import { addChange, type ChangeFields } from "@poc/history";
import { sql, type Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import { waitingPeriodYoursFrom } from "../lib/accrual.ts";
import { type Employment, entitlementOf } from "../lib/balances.ts";
import {
  type CarryOver,
  carryOverRecord,
  partsTotalOf,
} from "../lib/carry-overs.ts";
import { countsAlike } from "../lib/day-counts.ts";
import { addDays } from "../lib/days.ts";
import { proRateByOf } from "../lib/effective-policy.ts";
import { floatingHolidaysCount } from "../lib/floating-holidays.ts";
import { type LeaveYearEnding, leaveYearOf } from "../lib/leave-year.ts";
import { carryOverAtEnd } from "../lib/protected-days.ts";
import { allowanceBySteps } from "../lib/steps.ts";
import { dayInUnit } from "../lib/units.ts";
import { noYearlyAdditions } from "../lib/yearly-additions.ts";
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
import { correctedParts, correctUseBy, PassedOn } from "./passed-on.server.ts";
import {
  coveredByType,
  coveringOf,
  notForArrivals,
  sameParts,
  type StoredCarryOverPart,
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

export const carryOverCauses = {
  timeOffChanged: "Time off in the year changed",
  startDateChanged: "Start date changed",
  serviceDateChanged: "Service date changed",
  leavingDateChanged: "Leaving date changed",
  carryOverChanged: "Carry-over into the year changed",
  workingPatternChanged: "Working pattern changed",
} as const;

export type CarryOverCause =
  (typeof carryOverCauses)[keyof typeof carryOverCauses];

interface DaysChanged {
  from: string;
  to: string;
  cause: Exclude<CarryOverCause, typeof carryOverCauses.serviceDateChanged>;
}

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
 * only those; for a changed Start date, also one they left in whose Policy
 * gave leavers the whole of it from some Leave year; then on down the chain, as `fixChain` does.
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

export interface FixingAgain {
  cause: CarryOverCause;
  countsHolidays?: boolean;
  countsWeeks?: boolean;
  redrawnFrom?: ChangeFields | null;
}

interface Chain {
  workerId: string;
  rows: readonly StoredRow[];
  employment: Employment & { leavingDate: string | null };
  touched: (row: CarryOverRow) => boolean;
  reachedBy: (row: CarryOverRow) => FixingAgain;
  allowanceAgain: (row: CarryOverRow) => number | undefined;
}

type StoredRow = CarryOverRow & {
  version: number;
  capsProRatedPartYear: boolean;
};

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
  // The Start date says which of their Leave years one they left in is, which
  // may be all that decides whether it was given whole.
  const countedAgain = (row: CarryOverRow) =>
    cause === carryOverCauses.startDateChanged &&
    row.wholeLastYearFrom !== null &&
    employment.leavingDate !== null &&
    employment.leavingDate >= row.yearFirstDay &&
    employment.leavingDate < row.yearLastDay;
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
    touched: (row) =>
      overlapping(row) ||
      countedAgain(row) ||
      allowanceAgain(row) !== undefined,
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
 * months they were cut from where they were, Allowance, Yearly additions,
 * Waiting period, Paused by list, whether its leave was taken only from the
 * next, Floating Holidays and rule, never
 * today's Policy, its year cut by the days its year's Standing Time off of
 * a Type on that list pauses now, the Allowance pro-rated
 * by the Worker's Start date and Leaving date as their Copy holds them now.
 * For a changed Start date or Leaving date, one whose Floating Holidays
 * were stored Floating counts them again, between the dates as they are
 * now, from the Holidays the Copies hold now (ADR 0078). What was left
 * is its year's Balance (Requested Leave counted as used, Open Absence
 * counted to `today`, the Lapse of what was carried into it taken off, but
 * for what it keeps as Protected days), and
 * the days carried its carry sum, or nothing when the Worker is no longer
 * employed on its anchor day. One whose
 * figures change sets `fixed_at` and adds an Edited Change by System, with
 * the cause as its reason; one that comes out the same is left alone, unless
 * a redraw wrote it. One stored with a use-by date from before whole years ran
 * to a Leave year's end (ADR 0104) keeps it until its figures change, then
 * takes the new one with its parts, their extensions and reminders, on in each
 * later Carry-over they passed into. Resolves to how many it changed.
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
  const passedOn = new PassedOn();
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
      // Closed, it reads those its Carry-over stored, never today's (ADR 0124).
      yearlyAdditions: noYearlyAdditions,
      // By the list it stored, as its closed year reads it.
      ...(was.pausedBy && { paused: { by: was.pausedBy, pieces: pausing } }),
      // Whatever it earned to be taken in the next, all that's left carries.
      closes: true,
      bounds,
      employment,
      leaveYears: found?.leaveYears,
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
    const covering = coveringOf(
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
    );
    const secondWas = storedTier.find(({ tier }) => tier === 2)?.days ?? 0;
    /** What it comes to out of `leaveYear`, `parts` its stored ones. */
    const filledOutOf = (
      leaveYear: LeaveYearEnding,
      parts: readonly StoredCarryOverPart[],
    ) => {
      // Cut as when it was made: one made before ADR 0088 by its pattern
      // ratio alone.
      const { proRated, ...filled } = carryOverAtEnd({
        entitlement,
        leaveYear,
        left: entitlement.days - used,
        rule: was.rule,
        unit,
        capsProRatedPartYear: row.capsProRatedPartYear,
        employed: employedOnAnchor,
        protectors: covering,
        takenNextYear: was.takenNextYear,
        was: carryOverOf(row, { ...beside, parts }),
      });
      const { left: leftOver, days: carried } = filled;
      const { parts: filledParts, second } = tiersApart(filled.parts);
      const partsChanged = !sameParts(filledParts, parts);
      return {
        proRated,
        leftOver,
        carried,
        filledParts,
        second,
        partsChanged,
        changed:
          allowance !== was.allowance ||
          leftOver !== was.leftOver ||
          carried !== was.days ||
          second !== secondWas ||
          floatingHolidays !== was.floatingHolidays ||
          partsChanged,
      };
    };
    const leaveYear = leaveYearOf(bounds, {
      cutFrom: was.cutFrom,
      startDate: employment.startDate,
      monthsAfterStart: was.monthsAfterStart,
    });
    // Its parts by the dates they'd have now, which is no change by itself
    // but where days passing on were given another.
    const corrected = correctedParts(
      was.typeId,
      storedParts,
      leaveYear,
      passedOn,
    );
    const partsNow = storedParts.map((part) => ({
      ...part,
      ...corrected.find(({ id }) => id === part.id)?.is,
    }));
    const passingMoved = partsNow.some(
      ({ passing, useBy }, at) => passing && useBy !== storedParts[at]!.useBy,
    );
    const now = filledOutOf(leaveYear, partsNow);
    // One stored by the dates that whole years had before stands where it still
    // comes out the same by them: nothing about it has changed.
    const stands = () =>
      leaveYear.shortFebruary &&
      !filledOutOf({ bounds, cutFrom: leaveYear.cutFrom }, storedParts).changed;
    const { proRated, leftOver, carried, filledParts, second } = now;
    const partsChanged = now.partsChanged || passingMoved;
    if (!isRedrawn && !passingMoved && (!now.changed || stands())) {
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
          leaveYear,
          keepsDatesOf: storedTier,
          days: Math.max(was.days, 0),
          second: secondWas,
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
    await correctUseBy(trx, corrected);
    const parts =
      partsChanged || corrected.length > 0
        ? await writeParts(trx, was, unit, filledParts, partsNow)
        : storedParts.map(partOf);
    const tierParts = await writeTierParts(trx, was.id, {
      unit,
      rule: was.rule,
      proRated,
      leaveYear,
      days: carried,
      second,
    });
    const carriedFrom = was.yearFirstDay;
    const tiersMoved = tierParts.flatMap(({ tier, useBy }) => {
      const before = storedTier.find((part) => part.tier === tier);
      return before && before.useBy !== useBy
        ? [
            {
              tier,
              was: { carriedFrom, useBy: before.useBy },
              is: { carriedFrom, useBy },
            },
          ]
        : [];
    });
    for (const { tier, ...dates } of tiersMoved) {
      passedOn.add(was, { tier }, null, dates.was, dates.is);
    }
    for (const { id, ...dates } of corrected) {
      const { protectorTypeId } = storedParts.find((part) => part.id === id)!;
      passedOn.add(was, { partId: id }, protectorTypeId, dates.was, dates.is);
    }
    const besideNow = { ...beside, parts, tierParts };
    await addChange(trx, {
      record: carryOverRecord,
      kind: added ? "added" : "edited",
      by: SYSTEM,
      reason: cause,
      before: isRedrawn ? redrawnFrom : changeFieldsOf(row, beside),
      after: changeFieldsOf(after, besideNow),
    });
    carryOvers[index] = carryOverOf(after, besideNow);
    // How long its days last counts too: some may have moved between passing on
    // and Protected, the total the same (ADR 0125).
    if (
      isRedrawn ||
      carried !== was.days ||
      second !== secondWas ||
      partsChanged ||
      tiersMoved.length > 0 ||
      corrected.length > 0
    ) {
      changedIds.add(was.id);
    }
    fixed += 1;
  }
  return fixed;
}
