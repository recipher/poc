/**
 * Adjustments to a Rolling period (ADR 0103): an Administrator's amount on
 * a date, in the unit the Type counts in when it's made, with a reason the
 * Worker reads. Insert-only, no Change, no Event. A table of its own, so a
 * Leave year's Adjustments are never read as these.
 */
import { newId, type Author, type Result } from "@poc/db";
import { type ExpressionOrFactory, type Kysely, sql } from "kysely";

import type { DB } from "../../db/types.ts";
import {
  type DayCountColumns,
  dayCountColumns,
  dayCountOf,
  madeByDayCount,
} from "../lib/day-counts.ts";
import { isIsoDate } from "../lib/days.ts";
import {
  effectivePolicy,
  resolveType,
  stackOf,
} from "../lib/effective-policy.ts";
import type { LeaveYearUnit } from "../lib/policies.ts";
import type { RollingAdjustment } from "../lib/rolling-adjustments.ts";
import { ulid } from "../lib/ulid.ts";
import { heldInMinutes, partsOfOne } from "../lib/unit-facts.ts";
import type { PoliciesData } from "./policies-data.ts";
import { amountFromColumns } from "./unit-columns.server.ts";

/** An Adjustment to make to a Worker's Rolling periods of a Type. */
export interface NewRollingAdjustment {
  workerId: string;
  typeId: string;
  /** The day it counts by, from the Start date to the Leaving date. */
  date: string;
  /** What `amount` is in, which must be what the Type counts in. */
  unit: LeaveYearUnit;
  /** Signed, never 0: halves of Working days, whole calendar days, or whole minutes for hours. */
  amount: number;
  reason: string;
}

/**
 * What making an Adjustment to a Rolling period did: made it, or refused
 * it, because its amount is 0 or isn't whole in its unit (`notWhole`), it
 * has no reason (`noReason`), its date isn't one (`notADate`), Time holds no
 * such Worker in use, not Archived (`workerNotFound`), the Type doesn't
 * count per Rolling period in their Effective Policy (`typeNotCounted`), or
 * counts in another unit (`wrongUnit`), or its date is before their Start
 * date (`beforeStartDate`) or after their Leaving date
 * (`afterLeavingDate`). Never because a Leave year is closed.
 */
export type AddRollingAdjustmentResult = Result<
  RollingAdjustment & { workerId: string },
  | "notWhole"
  | "noReason"
  | "notADate"
  | "workerNotFound"
  | "typeNotCounted"
  | "wrongUnit"
  | "beforeStartDate"
  | "afterLeavingDate"
>;

/** The columns one is read with. */
const columns = [
  "rollingAdjustments.id",
  "rollingAdjustments.workerId",
  "rollingAdjustments.typeId",
  "rollingAdjustments.date",
  "rollingAdjustments.unit",
  "rollingAdjustments.dayCount",
  "rollingAdjustments.restDay",
  "rollingAdjustments.amount",
  "rollingAdjustments.amountMinutes",
  "rollingAdjustments.reason",
  "rollingAdjustments.madeAt",
  "rollingAdjustments.madeBy",
] as const;

/** One from its row, its amount in the unit it was made in. */
const rollingAdjustmentOf = (
  row: DayCountColumns & {
    id: string;
    workerId: string;
    typeId: string;
    date: string;
    unit: LeaveYearUnit;
    amount: string | null;
    amountMinutes: number | null;
    reason: string;
    madeAt: Date;
    madeBy: Author;
  },
): RollingAdjustment & { workerId: string } => ({
  id: row.id,
  workerId: row.workerId,
  typeId: row.typeId,
  date: row.date,
  unit: row.unit,
  ...madeByDayCount(row.unit, row),
  amount: amountFromColumns(row.unit, row.amount, row.amountMinutes)!,
  reason: row.reason,
  madeAt: row.madeAt.toISOString(),
  madeBy: row.madeBy,
});

/**
 * Every Adjustment to the Rolling periods of the Workers with `workerIds`,
 * of every Type, by date and then oldest first. It doesn't check who's
 * asking: the caller must.
 */
export async function readRollingAdjustments(
  db: Kysely<DB>,
  workerIds: readonly string[],
) {
  if (workerIds.length === 0) return [];
  const rows = await db
    .selectFrom("rollingAdjustments")
    .select(columns)
    .where("workerId", "=", sql<string>`any(${[...workerIds]}::text[])`)
    .orderBy("date")
    .orderBy("madeAt")
    .orderBy("id")
    .execute();
  return rows.map(rollingAdjustmentOf);
}

/**
 * Makes `input`'s Adjustment, by `author`, by the Worker's Effective Policy
 * in `policies`. Refused as `AddRollingAdjustmentResult` says. The caller
 * asks first that they're an Administrator.
 */
export async function addRollingAdjustment(
  db: Kysely<DB>,
  author: Author,
  policies: Pick<PoliciesData, "policiesInUse" | "listTypes">,
  input: NewRollingAdjustment,
): Promise<AddRollingAdjustmentResult> {
  const { workerId, typeId, date, unit, amount } = input;
  if (amount === 0 || !Number.isInteger(amount * partsOfOne(unit))) {
    return { ok: false, failure: "notWhole" };
  }
  const reason = input.reason.trim();
  if (reason === "") return { ok: false, failure: "noReason" };
  if (!isIsoDate(date)) return { ok: false, failure: "notADate" };
  if (!ulid.test(workerId)) return { ok: false, failure: "workerNotFound" };
  const worker = await db
    .selectFrom("workerCopies")
    .leftJoin("accountCopies", "accountCopies.id", "workerCopies.accountId")
    .select((eb) => [
      "workerCopies.country",
      "workerCopies.region",
      "workerCopies.accountId",
      "workerCopies.startDate",
      "workerCopies.leavingDate",
      eb.fn
        .coalesce("accountCopies.archived", eb.val(false))
        .as("accountArchived"),
    ])
    .where("workerCopies.id", "=", workerId)
    .where("workerCopies.archived", "=", false)
    .executeTakeFirst();
  if (!worker) return { ok: false, failure: "workerNotFound" };
  const [inUse, types] = await Promise.all([
    policies.policiesInUse(),
    policies.listTypes(),
  ]);
  const counting = effectivePolicy({
    policies: inUse,
    types,
    worker,
    accountArchived: worker.accountArchived,
  }).types.find(({ type }) => type.id === typeId)?.settings.counting;
  if (counting?.per !== "rolling") {
    return { ok: false, failure: "typeNotCounted" };
  }
  if ((counting.unit ?? "days") !== unit) {
    return { ok: false, failure: "wrongUnit" };
  }
  if (date < worker.startDate) {
    return { ok: false, failure: "beforeStartDate" };
  }
  if (worker.leavingDate !== null && date > worker.leavingDate) {
    return { ok: false, failure: "afterLeavingDate" };
  }
  const row = await db
    .insertInto("rollingAdjustments")
    .values({
      id: newId(),
      workerId,
      typeId,
      date,
      unit,
      ...dayCountColumns(dayCountOf(counting)),
      ...(heldInMinutes(unit)
        ? { amountMinutes: amount }
        : { amount: String(amount) }),
      reason,
      madeBy: author,
    })
    .returning(columns)
    .executeTakeFirstOrThrow();
  return { ok: true, value: rollingAdjustmentOf(row) };
}

/** One listed as made, with whose, its Type and whether it counts now. */
export type MadeRollingAdjustment = RollingAdjustment & {
  workerId: string;
  workerName: string;
  typeName: string;
  /** Only while its Type counts per Rolling period. */
  counts: boolean;
};

/**
 * The newest `limit` Adjustments to Rolling periods of the Workers whose
 * ids `workers` has, newest first, under the Policies `inUse`.
 */
export async function madeRollingAdjustments(
  db: Kysely<DB>,
  inUse: Awaited<ReturnType<PoliciesData["policiesInUse"]>>,
  workers:
    readonly string[] | ExpressionOrFactory<DB, "rollingAdjustments", string>,
  limit: number,
): Promise<MadeRollingAdjustment[]> {
  const rows = await db
    .selectFrom("rollingAdjustments")
    .innerJoin("workerCopies", "workerCopies.id", "rollingAdjustments.workerId")
    .innerJoin("types", "types.id", "rollingAdjustments.typeId")
    .leftJoin("accountCopies", "accountCopies.id", "workerCopies.accountId")
    .select(columns)
    .select((eb) => [
      "workerCopies.name as workerName",
      "workerCopies.country",
      "workerCopies.region",
      "workerCopies.accountId",
      eb.fn
        .coalesce("accountCopies.archived", eb.val(false))
        .as("accountArchived"),
      "types.name as typeName",
    ])
    .where("rollingAdjustments.workerId", "in", workers)
    .orderBy("rollingAdjustments.madeAt", "desc")
    .orderBy("rollingAdjustments.id", "desc")
    .limit(limit)
    .execute();
  return rows.map((row) => ({
    ...rollingAdjustmentOf(row),
    workerName: row.workerName,
    typeName: row.typeName,
    counts:
      resolveType(stackOf(inUse, row), row.typeId)?.settings.counting.per ===
      "rolling",
  }));
}
