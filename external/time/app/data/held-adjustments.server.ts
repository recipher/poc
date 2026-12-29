import type { Author } from "@poc/db";
import { sql, type Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { type DayCountColumns, madeByDayCount } from "../lib/day-counts.ts";
import type { LeaveYearUnit } from "../lib/policies.ts";
import { amountFromColumns } from "./unit-columns.server.ts";

export const adjustmentColumns = [
  "adjustments.id",
  "adjustments.workerId",
  "adjustments.typeId",
  "adjustments.unit",
  "adjustments.dayCount",
  "adjustments.restDay",
  "adjustments.days",
  "adjustments.minutes",
  "adjustments.reason",
  "adjustments.leaveYearStart",
  "adjustments.madeAt",
  "adjustments.madeBy",
] as const;

export const adjustmentOf = (
  row: DayCountColumns & {
    id: string;
    workerId: string;
    typeId: string;
    unit: LeaveYearUnit;
    days: string | null;
    minutes: number | null;
    reason: string;
    leaveYearStart: string;
    madeAt: Date;
    madeBy: Author;
  },
) => ({
  id: row.id,
  workerId: row.workerId,
  typeId: row.typeId,
  ...(row.unit !== "days" && { unit: row.unit }),
  ...madeByDayCount(row.unit, row),
  days: amountFromColumns(row.unit, row.days, row.minutes)!,
  reason: row.reason,
  leaveYearStart: row.leaveYearStart,
  madeAt: row.madeAt.toISOString(),
  madeBy: row.madeBy,
});

export async function readAdjustments(
  db: Kysely<DB>,
  workerIds: readonly string[],
) {
  if (workerIds.length === 0) return [];
  const rows = await db
    .selectFrom("adjustments")
    .select(adjustmentColumns)
    .where("workerId", "=", sql<string>`any(${[...workerIds]}::text[])`)
    .orderBy("madeAt")
    .orderBy("id")
    .execute();
  return rows.map(adjustmentOf);
}
