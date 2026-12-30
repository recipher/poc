import { newId, SYSTEM } from "@poc/db";
import { addChange, type ChangeFields } from "@poc/history";
import type { Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import {
  type CarryOver,
  carryOverRecord,
  expiryDateOf,
  ruleEnding,
} from "../lib/carry-overs.ts";
import { addDays } from "../lib/days.ts";
import { leaveYearsWith, type WorkerLeaveYear } from "../lib/leave-year.ts";
import type { CarryOverRule } from "../lib/policies.ts";
import {
  type RedrawnYears,
  redrawnYearsOf,
  sameLeaveYear,
} from "../lib/redrawn-years.ts";
import { heldInMinutes } from "../lib/unit-facts.ts";
import {
  allowanceOf,
  carryOverColumns,
  type CarryOverRow,
  changeFieldsOf,
  columnsOf,
} from "./carry-over-rows.server.ts";
import { announcesNothing } from "./carry-overs.server.ts";
import {
  carryOverCauses,
  fixChain,
  readChain,
} from "./carry-overs-fixed-again.server.ts";
import { writeParts } from "./protected-days.server.ts";
import { writeTierParts } from "./tier-parts.server.ts";
import { createTimeOffReads } from "./time-off-reads.server.ts";
import { readHeldRows, type HeldRow } from "./held-carry-overs.server.ts";
import { writeCarryOverSteps } from "./step-columns.server.ts";
import {
  moveYearlyAdditions,
  writeClosedAdditions,
} from "./yearly-additions.server.ts";

export interface RedrawnCarryOvers {
  from: string;
  before: Map<string, ChangeFields | null>;
}

interface Held extends HeldRow<CarryOverRow & { version: number }> {
  before: ChangeFields;
}

async function readHeld(
  trx: Transaction<DB>,
  workerId: string,
): Promise<Held[]> {
  const rows = await trx
    .selectFrom("carryOvers")
    .select([...carryOverColumns, "version"])
    .where("workerId", "=", workerId)
    .orderBy("anchor")
    .orderBy("typeId")
    .execute();
  return (await readHeldRows(trx, rows)).map((held) => ({
    ...held,
    before: changeFieldsOf(held.row, held),
  }));
}

const wholeRuleOf = ({ row, carryOver }: Held): CarryOverRule =>
  row.wholeRule ?? carryOver.rule;

const yearColumns = (
  { bounds, cutFrom }: WorkerLeaveYear,
  wholeRule: CarryOverRule,
) => ({
  yearFirstDay: bounds.start,
  yearLastDay: bounds.end,
  anchor: addDays(bounds.end, 1),
  cutFromFirstDay: cutFrom?.start ?? null,
  cutFromLastDay: cutFrom?.end ?? null,
  wholeRule: cutFrom ? JSON.stringify(wholeRule) : null,
  deficitCarries: ruleEnding(wholeRule, cutFrom).deficitCarries,
});

/**
 * `moves` in an order each can be written in without meeting another still
 * to move, as an anchor is one Carry-over's alone: those going later from
 * the last, then those going earlier from the first.
 */
function inMovingOrder<T>(
  moves: readonly T[],
  datesOf: (move: T) => { was: string; is: string },
): T[] {
  const ascending = (a: T, b: T) => (datesOf(a).was < datesOf(b).was ? -1 : 1);
  const later = (move: T) => datesOf(move).is > datesOf(move).was;
  return [
    ...moves.filter(later).sort(ascending).reverse(),
    ...moves.filter((move) => !later(move)).sort(ascending),
  ];
}

const remindsAgain = (was: string | null, is: string | null, today: string) =>
  is !== was && (is === null || is >= today);

/**
 * Redraws, in `trx` on `today`, the closed Leave years of the Worker with
 * `workerId` whose Start date was `startDateWas` and is now as their Copy
 * holds it, as `redrawnYearsOf` has them. Each Carry-over out of one that
 * moves takes its new dates and anchor, and its parts' use-by dates follow,
 * each with its extensions, in it and wherever they've passed on, to be
 * reminded of again where that's still to come. One no longer closed is
 * removed, with a Removed Change by System. The days a redrawn year left
 * between two are closed, for each Type both closed, by what the later
 * stored. Adjustments made for a Leave year move with it, open or closed, and
 * so do the first and last Leave years of Yearly additions.
 * Its figures are left at nothing: call `fixRedrawnCarryOvers` next with
 * what this resolves to, `undefined` where no Carry-over moved. Nothing is
 * announced, and no Time off changes. Under the Worker's lock (ADR 0067).
 */
export async function redrawCarryOvers(
  trx: Transaction<DB>,
  {
    workerId,
    startDateWas,
    today,
  }: { workerId: string; startDateWas: string; today: string },
): Promise<RedrawnCarryOvers | undefined> {
  const reads = createTimeOffReads(trx, SYSTEM, announcesNothing);
  const found = await reads.workerPolicy(workerId);
  if (!found) return undefined;
  const { leaveYears } = found;
  if (
    leaveYears.leaveYear.from !== "startDate" &&
    leaveYears.closed.every(
      ({ monthsAfterStart }) => monthsAfterStart === undefined,
    )
  ) {
    return undefined;
  }
  const redrawn = redrawnYearsOf(
    leaveYearsWith(leaveYears, startDateWas),
    leaveYears.startDate,
    today,
  );
  await moveAdjustments(trx, workerId, redrawn);
  await moveYearlyAdditions(
    trx,
    workerId,
    redrawn.yearlyAdditionDay,
    carryOverCauses.startDateChanged,
  );
  const touched = [
    ...redrawn.closed.flatMap(({ was, is }) =>
      !is
        ? [was.bounds.start]
        : sameLeaveYear(was, is)
          ? []
          : [was.bounds.start, is.bounds.start],
    ),
    ...redrawn.filled.map(({ is }) => is.bounds.start),
  ].sort();
  if (touched.length === 0) return undefined;

  const held = await readHeld(trx, workerId);
  const yearOf = ({ row }: Held) =>
    redrawn.closed.find(
      ({ was }) =>
        was.bounds.start === row.yearFirstDay &&
        was.bounds.end === row.yearLastDay,
    )!;
  await removeCarryOvers(
    trx,
    held.filter((each) => !yearOf(each).is),
  );
  const staying = held.flatMap((each) => {
    const { was, is } = yearOf(each);
    return is ? [{ each, is, moves: !sameLeaveYear(was, is) }] : [];
  });
  for (const { each, is } of inMovingOrder(
    staying.filter(({ moves }) => moves),
    ({ each, is }) => ({ was: each.row.anchor, is: addDays(is.bounds.end, 1) }),
  )) {
    await trx
      .updateTable("carryOvers")
      .set({
        ...yearColumns(is, wholeRuleOf(each)),
        // Its figures are worked out again once every year has moved.
        ...columnsOf(each.carryOver.unit ?? "days", {
          deficit: 0,
          protectedDays: 0,
        }),
      })
      .where("id", "=", each.row.id)
      .execute();
  }
  const before: RedrawnCarryOvers["before"] = new Map();
  const passedOn = new PassedOn();
  // Oldest first, so that days passing through find where they came from.
  for (const { each, is, moves } of staying) {
    const passingMoved = await movePassing(trx, each, passedOn, today);
    if (moves) await moveOwnParts(trx, each, is, passedOn, today);
    if (moves || passingMoved) before.set(each.row.id, each.before);
  }
  for (const id of await fillBetween(trx, held, redrawn)) before.set(id, null);
  return { from: touched[0]!, before };
}

/**
 * Fixes again, in `trx`, the Worker's Carry-overs a corrected Start date has
 * `redrawn` (`redrawCarryOvers`), as `fixChain` does: every one from the first
 * it touched, one it wrote always with its Change, from its dates and days
 * before the redraw, an Added one where the redraw added it (ADR 0104); and
 * before those, what the Start date, moved between `from` and `to`, reaches
 * as `fixCarryOversAgain` has it. Under the same lock. Resolves to how many
 * it changed.
 */
export async function fixRedrawnCarryOvers(
  trx: Transaction<DB>,
  {
    workerId,
    from,
    to,
    today,
    redrawn,
  }: {
    workerId: string;
    from: string;
    to: string;
    today: string;
    redrawn: RedrawnCarryOvers;
  },
): Promise<number> {
  const cause = carryOverCauses.startDateChanged;
  const chain = await readChain(trx, workerId, { from, to, cause });
  if (!chain) return 0;
  return fixChain(trx, chain, today, (row) => {
    const redrawnFrom = redrawn.before.get(row.id);
    if (redrawnFrom !== undefined) {
      return { cause, countsHolidays: true, countsWeeks: true, redrawnFrom };
    }
    if (chain.touched(row)) return chain.reachedBy(row);
    return row.yearFirstDay >= redrawn.from
      ? { cause: carryOverCauses.carryOverChanged }
      : undefined;
  });
}

async function moveAdjustments(
  trx: Transaction<DB>,
  workerId: string,
  { adjustmentDay }: RedrawnYears,
) {
  const adjustments = await trx
    .selectFrom("adjustments")
    .select(["id", "leaveYearStart"])
    .where("workerId", "=", workerId)
    .execute();
  for (const { id, leaveYearStart: was } of adjustments) {
    const leaveYearStart = adjustmentDay(was);
    if (leaveYearStart === was) continue;
    await trx
      .updateTable("adjustments")
      .set({ leaveYearStart })
      .where("id", "=", id)
      .execute();
  }
}

async function removeCarryOvers(trx: Transaction<DB>, held: readonly Held[]) {
  for (const { row, before } of held) {
    await addChange(trx, {
      record: carryOverRecord,
      kind: "removed",
      by: SYSTEM,
      reason: carryOverCauses.startDateChanged,
      before,
      after: {
        ...Object.fromEntries(
          Object.keys(before).map((field) => [field, null]),
        ),
        id: row.id,
        version: row.version + 1,
      },
    });
    await trx.deleteFrom("carryOvers").where("id", "=", row.id).execute();
  }
}

interface CarriedDays {
  carriedFrom: string;
  useBy: string | null;
}

class PassedOn {
  readonly #moved = new Map<string, CarriedDays>();
  readonly #keyOf = (
    typeId: string,
    protectorTypeId: string | null,
    { carriedFrom, useBy }: CarriedDays,
  ) => [typeId, protectorTypeId, carriedFrom, useBy].join(" ");

  add(
    typeId: string,
    protectorTypeId: string | null,
    was: CarriedDays,
    is: CarriedDays,
  ) {
    this.#moved.set(this.#keyOf(typeId, protectorTypeId, was), is);
  }

  of(typeId: string, protectorTypeId: string | null, was: CarriedDays) {
    return this.#moved.get(this.#keyOf(typeId, protectorTypeId, was));
  }
}

const extendedBy = (
  { carryOver }: Held,
  of: { tier: number } | { partId: string },
) =>
  (carryOver.extensions ?? [])
    .filter((extension) =>
      "tier" in of
        ? extension.tier === of.tier
        : extension.partId === of.partId,
    )
    .reduce((total, { extensionDays }) => total + extensionDays, 0);

const extended = (useBy: string | null, days: number) =>
  useBy === null ? null : addDays(useBy, days);

async function movePassing(
  trx: Transaction<DB>,
  each: Held,
  passedOn: PassedOn,
  today: string,
): Promise<boolean> {
  const { typeId } = each.row;
  const moves = each.parts.flatMap((part) => {
    if (!part.passing) return [];
    const { protectorTypeId, useBy } = part;
    const was = { carriedFrom: part.carriedFrom!, useBy };
    const is = passedOn.of(typeId, protectorTypeId, was);
    if (!is) return [];
    const by = extendedBy(each, { partId: part.id });
    const wasUseBy = extended(was.useBy, by);
    const isUseBy = extended(is.useBy, by);
    passedOn.add(
      typeId,
      protectorTypeId,
      { ...was, useBy: wasUseBy },
      { ...is, useBy: isUseBy },
    );
    return is.useBy === was.useBy && is.carriedFrom === was.carriedFrom
      ? []
      : [
          {
            id: part.id,
            was,
            is,
            remind: remindsAgain(wasUseBy, isUseBy, today),
          },
        ];
  });
  for (const { id, is, remind } of inMovingOrder(moves, ({ was, is }) => ({
    was: was.carriedFrom,
    is: is.carriedFrom,
  }))) {
    await trx
      .updateTable("carryOverProtectedDays")
      .set({
        carriedFrom: is.carriedFrom,
        useBy: is.useBy,
        ...(remind && { remindedAt: null }),
      })
      .where("id", "=", id)
      .execute();
  }
  return moves.length > 0;
}

async function moveOwnParts(
  trx: Transaction<DB>,
  each: Held,
  is: WorkerLeaveYear,
  passedOn: PassedOn,
  today: string,
) {
  const { row, parts, tierParts, carryOver } = each;
  const unit = carryOver.unit ?? "days";
  const rule = ruleEnding(wholeRuleOf(each), is.cutFrom);
  const anchor = addDays(is.bounds.end, 1);
  await trx
    .updateTable("carryOverTierParts")
    .set(heldInMinutes(unit) ? { minutes: 0 } : { days: "0" })
    .where("carryOverId", "=", row.id)
    .execute();
  const written = await writeTierParts(trx, row.id, {
    unit,
    rule,
    proRated: rule,
    anchor,
    cutFrom: is.cutFrom,
    days: 0,
  });
  for (const { tier, useBy } of written) {
    const was = tierParts.find((part) => part.tier === tier);
    if (!was) continue;
    const by = extendedBy(each, { tier });
    const wasUseBy = extended(was.useBy, by);
    const isUseBy = extended(useBy, by);
    passedOn.add(
      row.typeId,
      null,
      { carriedFrom: row.yearFirstDay, useBy: wasUseBy },
      { carriedFrom: is.bounds.start, useBy: isUseBy },
    );
    if (!remindsAgain(wasUseBy, isUseBy, today)) continue;
    await trx
      .updateTable("carryOverTierParts")
      .set({ remindedAt: null })
      .where("carryOverId", "=", row.id)
      .where("tier", "=", tier)
      .execute();
  }
  const own = parts.filter(({ passing }) => !passing);
  for (const part of own) {
    const by = extendedBy(each, { partId: part.id });
    const useBy = expiryDateOf(anchor, part.expiryMonths);
    const wasUseBy = extended(part.useBy, by);
    const isUseBy = extended(useBy, by);
    passedOn.add(
      row.typeId,
      part.protectorTypeId,
      { carriedFrom: row.yearFirstDay, useBy: wasUseBy },
      { carriedFrom: is.bounds.start, useBy: isUseBy },
    );
    await trx
      .updateTable("carryOverProtectedDays")
      .set({
        carriedFrom: is.bounds.start,
        useBy,
        ...(remindsAgain(wasUseBy, isUseBy, today) && { remindedAt: null }),
      })
      .where("id", "=", part.id)
      .execute();
  }
  // A year cut down stores only those protecting Types that count in one.
  await addProtected(
    trx,
    { id: row.id, yearFirstDay: is.bounds.start, anchor, unit },
    rule.protectedBy.filter(
      ({ typeId }) =>
        !own.some(({ protectorTypeId }) => protectorTypeId === typeId),
    ),
  );
}

const addProtected = (
  trx: Transaction<DB>,
  {
    anchor,
    unit,
    ...carryOver
  }: {
    id: string;
    yearFirstDay: string;
    anchor: string;
    unit: NonNullable<CarryOver["unit"]>;
  },
  protectors: CarryOverRule["protectedBy"],
) =>
  writeParts(
    trx,
    carryOver,
    unit,
    protectors.map(({ typeId, expiryMonths }) => ({
      protectorTypeId: typeId,
      protectorName: null,
      passing: false,
      expiryMonths,
      useBy: expiryDateOf(anchor, expiryMonths),
      covered: 0,
      coveredInWeeks: 0,
      days: 0,
      remindedAt: null,
    })),
  );

async function fillBetween(
  trx: Transaction<DB>,
  held: readonly Held[],
  { filled }: RedrawnYears,
): Promise<string[]> {
  const added: string[] = [];
  for (const { is, before, after } of filled) {
    const outOf = ({ bounds }: WorkerLeaveYear) =>
      held.filter(
        ({ row }) =>
          row.yearFirstDay === bounds.start && row.yearLastDay === bounds.end,
      );
    const closedBefore = new Set(outOf(before).map(({ row }) => row.typeId));
    for (const like of outOf(after)) {
      if (!closedBefore.has(like.row.typeId)) continue;
      const { row, steps, yearlyAdditions } = like;
      const id = newId();
      const unit = like.carryOver.unit ?? "days";
      const wholeRule = wholeRuleOf(like);
      const rule = ruleEnding(wholeRule, is.cutFrom);
      const year = yearColumns(is, wholeRule);
      await trx
        .insertInto("carryOvers")
        .values({
          id,
          workerId: row.workerId,
          typeId: row.typeId,
          ...year,
          monthsAfterStart: row.monthsAfterStart,
          capsProRatedPartYear: true,
          waitingPeriodLength: row.waitingPeriodLength,
          waitingPeriodUnit: row.waitingPeriodUnit,
          waitingPeriodVariant: row.waitingPeriodVariant,
          pausedBy: row.pausedBy,
          takenNextYear: row.takenNextYear,
          wholeFirstYear: row.wholeFirstYear,
          firstYearMonthAmount: row.firstYearMonthAmount,
          firstYearMonthMinutes: row.firstYearMonthMinutes,
          firstYearMost: row.firstYearMost,
          firstYearMostMinutes: row.firstYearMostMinutes,
          wholeLastYearFrom: row.wholeLastYearFrom,
          dayCount: row.dayCount,
          restDay: row.restDay,
          scalesUp: row.scalesUp,
          floatingHolidays: row.floatingHolidays === null ? null : 0,
          unit,
          stepsCountFrom: row.stepsCountFrom,
          ownAllowance: row.ownAllowance,
          ownAllowanceMinutes: row.ownAllowanceMinutes,
          ...columnsOf(unit, {
            allowance: allowanceOf(row),
            leftOver: 0,
            deficit: 0,
            protectedDays: 0,
          }),
        })
        .execute();
      await writeCarryOverSteps(trx, id, steps);
      await writeClosedAdditions(trx, id, yearlyAdditions);
      await writeTierParts(trx, id, {
        unit,
        rule,
        proRated: rule,
        anchor: year.anchor,
        cutFrom: is.cutFrom,
        days: 0,
      });
      await addProtected(
        trx,
        { id, yearFirstDay: is.bounds.start, anchor: year.anchor, unit },
        rule.protectedBy,
      );
      added.push(id);
    }
  }
  return added;
}
