import { type Author, newId, SYSTEM } from "@poc/db";
import { addChange } from "@poc/history";
import { type Kysely, type Selectable, sql, type Transaction } from "kysely";

import type {
  CarryOverYearlyAdditions,
  DB,
  YearlyAdditions,
} from "../../db/types.ts";
import { dayCountColumns, madeByDayCount } from "../lib/day-counts.ts";
import { groupedBy } from "../lib/grouped.ts";
import type { LeaveYearUnit } from "../lib/policies.ts";
import type {
  CountedAddition,
  YearlyAddition,
} from "../lib/yearly-additions.ts";
import {
  amountFromColumns,
  inDaysColumn,
  inMinutesColumn,
} from "./unit-columns.server.ts";

/** What a Yearly addition is in its History. */
export const yearlyAdditionRecord = "yearly-addition";

export type HeldYearlyAddition = YearlyAddition & { workerId: string };

export const yearlyAdditionOf = (
  row: Selectable<YearlyAdditions>,
): HeldYearlyAddition => ({
  id: row.id,
  workerId: row.workerId,
  typeId: row.typeId,
  country: row.country,
  ...(row.unit !== "days" && { unit: row.unit }),
  ...madeByDayCount(row.unit, row),
  days: amountFromColumns(row.unit, row.days, row.minutes)!,
  firstYearStart: row.firstYearStart,
  lastYearStart: row.lastYearStart,
  reason: row.reason,
  madeAt: row.createdAt.toISOString(),
});

export async function readYearlyAdditions(
  db: Kysely<DB>,
  workerIds: readonly string[],
): Promise<HeldYearlyAddition[]> {
  if (workerIds.length === 0) return [];
  const rows = await db
    .selectFrom("yearlyAdditions")
    .selectAll()
    .where("workerId", "=", sql<string>`any(${[...workerIds]}::text[])`)
    .orderBy("createdAt")
    .orderBy("id")
    .execute();
  return rows.map(yearlyAdditionOf);
}

/** Of these, those made for the Country their Worker is in now: the ones that may count. */
export async function readYearlyAdditionsHere(
  db: Kysely<DB>,
  workerIds: readonly string[],
): Promise<HeldYearlyAddition[]> {
  if (workerIds.length === 0) return [];
  const rows = await db
    .selectFrom("yearlyAdditions")
    .innerJoin("workerCopies", (join) =>
      join
        .onRef("workerCopies.id", "=", "yearlyAdditions.workerId")
        .onRef("workerCopies.country", "=", "yearlyAdditions.country"),
    )
    .selectAll("yearlyAdditions")
    .where(
      "yearlyAdditions.workerId",
      "=",
      sql<string>`any(${[...workerIds]}::text[])`,
    )
    .execute();
  return rows.map(yearlyAdditionOf);
}

const changeFieldsOf = (row: Selectable<YearlyAdditions>) => ({
  id: row.id,
  version: row.version,
  workerId: row.workerId,
  typeId: row.typeId,
  country: row.country,
  ...(row.unit !== "days" && { unit: row.unit }),
  ...madeByDayCount(row.unit, row),
  days: amountFromColumns(row.unit, row.days, row.minutes)!,
  firstYearStart: row.firstYearStart,
  lastYearStart: row.lastYearStart,
  reason: row.reason,
});

/**
 * Stores a Yearly addition in `trx`, by `author`, with its Added Change. It
 * checks nothing but what the table does: under the Worker's lock, the caller
 * says whether it may be made.
 */
export async function insertYearlyAddition(
  trx: Transaction<DB>,
  {
    workerId,
    typeId,
    country,
    unit = "days",
    dayCount,
    days,
    firstYearStart,
    lastYearStart,
    reason,
  }: Omit<HeldYearlyAddition, "id" | "madeAt">,
  author: Author,
): Promise<HeldYearlyAddition> {
  const row = await trx
    .insertInto("yearlyAdditions")
    .values({
      id: newId(),
      workerId,
      typeId,
      country,
      unit,
      ...dayCountColumns(dayCount),
      days: inDaysColumn(unit, days),
      minutes: inMinutesColumn(unit, days),
      firstYearStart,
      lastYearStart,
      noEnd: lastYearStart === null,
      reason,
      createdBy: author,
      updatedBy: author,
    })
    .returningAll()
    .executeTakeFirstOrThrow();
  await addChange(trx, {
    record: yearlyAdditionRecord,
    kind: "added",
    by: author,
    before: null,
    after: changeFieldsOf(row),
  });
  return yearlyAdditionOf(row);
}

/**
 * Moves the first and last Leave years of the Worker's Yearly additions, in
 * `trx`, to the days `dayNow` gives, as a corrected Start date redraws them,
 * each that moves with an Edited Change by System for `reason`.
 */
export async function moveYearlyAdditions(
  trx: Transaction<DB>,
  workerId: string,
  dayNow: (day: string) => string,
  reason: string,
) {
  const rows = await trx
    .selectFrom("yearlyAdditions")
    .selectAll()
    .where("workerId", "=", workerId)
    .forUpdate()
    .execute();
  for (const row of rows) {
    const firstYearStart = dayNow(row.firstYearStart);
    const lastYearStart = row.lastYearStart && dayNow(row.lastYearStart);
    if (
      firstYearStart === row.firstYearStart &&
      lastYearStart === row.lastYearStart
    ) {
      continue;
    }
    const moved = await trx
      .updateTable("yearlyAdditions")
      .set({
        firstYearStart,
        lastYearStart,
        version: sql<number>`version + 1`,
        updatedAt: sql<Date>`now()`,
        updatedBy: SYSTEM,
      })
      .where("id", "=", row.id)
      .returningAll()
      .executeTakeFirstOrThrow();
    await addChange(trx, {
      record: yearlyAdditionRecord,
      kind: "edited",
      by: SYSTEM,
      reason,
      before: changeFieldsOf(row),
      after: changeFieldsOf(moved),
    });
  }
}

/** A Yearly addition as a Carry-over holds it, in the Carry-over's unit. */
export type ClosedAdditionColumns = Omit<
  Selectable<CarryOverYearlyAdditions>,
  "carryOverId"
>;

export const closedAdditionColumns = (
  additions: readonly CountedAddition[],
  unit: LeaveYearUnit,
): ClosedAdditionColumns[] =>
  additions.map(({ id, days, reason }) => ({
    yearlyAdditionId: id,
    days: inDaysColumn(unit, days),
    minutes: inMinutesColumn(unit, days),
    reason,
  }));

export const closedAdditionsFrom = (
  rows: readonly ClosedAdditionColumns[],
  unit: LeaveYearUnit,
): CountedAddition[] =>
  rows.map(({ yearlyAdditionId, days, minutes, reason }) => ({
    id: yearlyAdditionId,
    days: amountFromColumns(unit, days, minutes)!,
    reason,
  }));

export async function readClosedAdditions(
  db: Kysely<DB>,
  carryOverIds: readonly string[],
): Promise<Map<string, ClosedAdditionColumns[]>> {
  if (carryOverIds.length === 0) return new Map();
  const rows = await db
    .selectFrom("carryOverYearlyAdditions")
    .selectAll()
    .where("carryOverId", "=", sql<string>`any(${[...carryOverIds]}::text[])`)
    .orderBy("yearlyAdditionId")
    .execute();
  return groupedBy(
    rows,
    ({ carryOverId }) => carryOverId,
    ({ yearlyAdditionId, days, minutes, reason }) => ({
      yearlyAdditionId,
      days,
      minutes,
      reason,
    }),
  );
}

/** Stores `rows` in `trx` as those the Carry-over with `carryOverId` closed with. */
export async function writeClosedAdditions(
  trx: Transaction<DB>,
  carryOverId: string,
  rows: readonly ClosedAdditionColumns[],
) {
  if (rows.length === 0) return;
  await trx
    .insertInto("carryOverYearlyAdditions")
    .values(rows.map((row) => ({ ...row, carryOverId })))
    .execute();
}
