import { isDeepStrictEqual } from "node:util";

import { type Author, newId, SYSTEM } from "@poc/db";
import { addChange } from "@poc/history";
import { type Kysely, type Selectable, sql, type Transaction } from "kysely";

import type {
  CarryOverYearlyAdditions,
  DB,
  YearlyAdditions,
  YearlyAdditionsBefore,
} from "../../db/types.ts";
import { dayCountColumns, madeByDayCount } from "../lib/day-counts.ts";
import { groupedBy } from "../lib/grouped.ts";
import type { LeaveYearUnit } from "../lib/policies.ts";
import type {
  CountedAddition,
  TermsBefore,
  YearlyAddition,
  YearlyTerms,
} from "../lib/yearly-additions.ts";
import {
  amountFromColumns,
  inDaysColumn,
  inMinutesColumn,
} from "./unit-columns.server.ts";

/** What a Yearly addition is in its History. */
export const yearlyAdditionRecord = "yearly-addition";

export type HeldYearlyAddition = YearlyAddition & { workerId: string };

/** What stays as it was made: whose it is, of which Type, and what it's in. */
const keptOf = (row: Selectable<YearlyAdditions>) => ({
  id: row.id,
  workerId: row.workerId,
  typeId: row.typeId,
  country: row.country,
  ...(row.unit !== "days" && { unit: row.unit }),
  ...madeByDayCount(row.unit, row),
});

type TermsColumns = Pick<
  Selectable<YearlyAdditionsBefore>,
  "days" | "minutes" | "firstYearStart" | "lastYearStart" | "reason" | "stopped"
>;

/** The terms `row` holds of a Yearly addition in `unit`, now or before a change. */
export const termsOf = (
  unit: LeaveYearUnit,
  row: TermsColumns,
): YearlyTerms => ({
  days: amountFromColumns(unit, row.days, row.minutes)!,
  firstYearStart: row.firstYearStart,
  lastYearStart: row.lastYearStart,
  reason: row.reason,
  stopped: row.stopped,
});

const termsColumns = (
  unit: LeaveYearUnit,
  { days, ...terms }: YearlyTerms,
): TermsColumns => ({
  ...terms,
  days: inDaysColumn(unit, days),
  minutes: inMinutesColumn(unit, days),
});

export const yearlyAdditionOf = (
  row: Selectable<YearlyAdditions>,
  before: readonly Selectable<YearlyAdditionsBefore>[] = [],
): HeldYearlyAddition => ({
  ...keptOf(row),
  ...termsOf(row.unit, row),
  amountSetAt: row.amountSetAt.toISOString(),
  ...(before.length > 0 && {
    before: before.map((was): TermsBefore => ({
      ...termsOf(row.unit, was),
      amountSetAt: was.amountSetAt.toISOString(),
      changedOn: was.changedOn,
    })),
  }),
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
  const before = await readBefore(
    db,
    rows.map(({ id }) => id),
  );
  return rows.map((row) => yearlyAdditionOf(row, before.get(row.id)));
}

/** What each of those with `ids` was before its changes, oldest first. */
async function readBefore(db: Kysely<DB>, ids: readonly string[]) {
  if (ids.length === 0) {
    return new Map<string, Selectable<YearlyAdditionsBefore>[]>();
  }
  const rows = await db
    .selectFrom("yearlyAdditionsBefore")
    .selectAll()
    .where("yearlyAdditionId", "=", sql<string>`any(${[...ids]}::text[])`)
    .orderBy("yearlyAdditionId")
    .orderBy("version")
    .execute();
  return groupedBy(
    rows,
    ({ yearlyAdditionId }) => yearlyAdditionId,
    (row) => row,
  );
}

/**
 * Of these, those not stopped and made for the Country their Worker is in
 * now: the ones that may count, as they are now.
 */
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
    .where("yearlyAdditions.stopped", "=", false)
    .execute();
  return rows.map((row) => yearlyAdditionOf(row));
}

const changeFieldsOf = (row: Selectable<YearlyAdditions>) => ({
  ...keptOf(row),
  ...termsOf(row.unit, row),
  version: row.version,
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
  }: Omit<HeldYearlyAddition, "id" | "amountSetAt" | "stopped" | "before">,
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
 * Changes the Yearly addition `row` in `trx` to `terms`, by `author`, with its
 * Edited Change, keeping what it was for the Leave years that had ended by
 * `today`. Nothing is written where it's those already. It checks nothing: the
 * caller, holding the Worker's lock, says whether it may be changed.
 */
export async function updateYearlyAddition(
  trx: Transaction<DB>,
  row: Selectable<YearlyAdditions>,
  terms: YearlyTerms,
  author: Author,
  today: string,
): Promise<void> {
  const was = termsOf(row.unit, row);
  if (isDeepStrictEqual(terms, was)) return;
  await trx
    .insertInto("yearlyAdditionsBefore")
    .values({
      yearlyAdditionId: row.id,
      version: row.version,
      changedOn: today,
      amountSetAt: row.amountSetAt,
      ...termsColumns(row.unit, was),
    })
    .execute();
  const changed = await trx
    .updateTable("yearlyAdditions")
    .set({
      ...termsColumns(row.unit, terms),
      noEnd: terms.lastYearStart === null,
      ...(terms.days !== was.days && { amountSetAt: sql<Date>`now()` }),
      version: sql<number>`version + 1`,
      updatedAt: sql<Date>`now()`,
      updatedBy: author,
    })
    .where("id", "=", row.id)
    .returningAll()
    .executeTakeFirstOrThrow();
  await addChange(trx, {
    record: yearlyAdditionRecord,
    kind: "edited",
    by: author,
    before: changeFieldsOf(row),
    after: changeFieldsOf(changed),
  });
}

/**
 * Moves the first and last Leave years of the Worker's Yearly additions, and
 * of what each was before a change, in `trx`, to the days `dayNow` gives, as a
 * corrected Start date redraws them, each that moves with an Edited Change by
 * System for `reason`.
 */
export async function moveYearlyAdditions(
  trx: Transaction<DB>,
  workerId: string,
  dayNow: (day: string) => string,
  reason: string,
) {
  const yearsNow = ({
    firstYearStart,
    lastYearStart,
  }: Pick<YearlyAddition, "firstYearStart" | "lastYearStart">) => {
    if (lastYearStart === null) {
      return { firstYearStart: dayNow(firstYearStart), lastYearStart };
    }
    // A redraw can swap a cut-down Leave year with the next.
    const [first, last] = [
      dayNow(firstYearStart),
      dayNow(lastYearStart),
    ].sort();
    return { firstYearStart: first!, lastYearStart: last! };
  };
  const rows = await trx
    .selectFrom("yearlyAdditions")
    .selectAll()
    .where("workerId", "=", workerId)
    .forUpdate()
    .execute();
  const before = await readBefore(
    trx,
    rows.map(({ id }) => id),
  );
  for (const was of [...before.values()].flat()) {
    await trx
      .updateTable("yearlyAdditionsBefore")
      .set(yearsNow(was))
      .where("yearlyAdditionId", "=", was.yearlyAdditionId)
      .where("version", "=", was.version)
      .execute();
  }
  for (const row of rows) {
    const { firstYearStart, lastYearStart } = yearsNow(row);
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
