// Steps (ADR 0105) as `policy_type_steps` and `carry_over_steps` both hold
// them: a row for each, its Length of service in months and its Allowance
// in the Type's unit, in one of a pair of columns.
import { type Kysely, sql, type Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import { groupedBy } from "../lib/grouped.ts";
import type { LeaveYearUnit } from "../lib/policies.ts";
import {
  defaultStepsCountFrom,
  inOrderOfService,
  type Step,
  type Steps,
  type StepsCountFrom,
} from "../lib/steps.ts";
import {
  amountFromColumns,
  inDaysColumn,
  inMinutesColumn,
} from "./unit-columns.server.ts";

/** The columns that hold one Step. */
export interface StepColumns {
  months: number;
  allowance: string | null;
  allowanceMinutes: number | null;
}

/** The columns that hold each of `steps`, in `unit`. */
export const stepColumns = (
  steps: readonly Step[],
  unit: LeaveYearUnit,
): StepColumns[] =>
  steps.map(({ months, allowance }) => ({
    months,
    allowance: inDaysColumn(unit, allowance),
    allowanceMinutes: inMinutesColumn(unit, allowance),
  }));

/**
 * The Steps `rows` hold in `unit`, counting from the year `countFrom` says,
 * the default where it doesn't: none without rows, or where they're in the
 * other unit, as the server a deploy behind leaves them when it changes a
 * Type's.
 */
export function stepsFromRows(
  rows: readonly StepColumns[],
  unit: LeaveYearUnit,
  countFrom: StepsCountFrom | null,
): Steps | undefined {
  const list = rows.flatMap((row): Step[] => {
    const allowance = amountFromColumns(
      unit,
      row.allowance,
      row.allowanceMinutes,
    );
    return allowance === null ? [] : [{ months: row.months, allowance }];
  });
  return list.length === 0
    ? undefined
    : {
        countFrom: countFrom ?? defaultStepsCountFrom,
        list: inOrderOfService(list),
      };
}

/** The `carry_over_steps` rows of the Carry-overs with `ids`, by Carry-over. */
export async function readCarryOverSteps(
  db: Kysely<DB>,
  ids: readonly string[],
): Promise<Map<string, StepColumns[]>> {
  if (ids.length === 0) return new Map();
  const rows = await db
    .selectFrom("carryOverSteps")
    .selectAll()
    .where("carryOverId", "=", sql<string>`any(${[...ids]}::text[])`)
    .execute();
  return groupedBy(
    rows,
    ({ carryOverId }) => carryOverId,
    (row) => row,
  );
}

/** Stores `steps` in `trx` as those the Carry-over with `carryOverId` closed by: none for none. */
export async function writeCarryOverSteps(
  trx: Transaction<DB>,
  carryOverId: string,
  steps: readonly StepColumns[],
) {
  if (steps.length === 0) return;
  await trx
    .insertInto("carryOverSteps")
    .values(steps.map((step) => ({ ...step, carryOverId })))
    .execute();
}
