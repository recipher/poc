import { type Kysely, sql } from "kysely";

import type { DB } from "../../db/types.ts";
import type { CarryOver, CarryOverExtension } from "../lib/carry-overs.ts";
import { readExtensions } from "./carry-over-extensions.server.ts";
import {
  carryOverColumns,
  carryOverOf,
  type CarryOverRow,
} from "./carry-over-rows.server.ts";
import {
  readParts,
  type StoredCarryOverPart,
} from "./protected-days.server.ts";
import { readCarryOverSteps, type StepColumns } from "./step-columns.server.ts";
import { readTierParts, type TierPart } from "./tier-parts.server.ts";
import {
  type ClosedAdditionColumns,
  readClosedAdditions,
} from "./yearly-additions.server.ts";

export interface HeldRow<Row extends CarryOverRow = CarryOverRow> {
  row: Row;
  parts: readonly StoredCarryOverPart[];
  tierParts: readonly TierPart[];
  extensions: readonly CarryOverExtension[];
  steps: readonly StepColumns[];
  yearlyAdditions: readonly ClosedAdditionColumns[];
  carryOver: CarryOver & { workerId: string };
}

export const readStepsOf = (
  db: Kysely<DB>,
  rows: readonly Pick<CarryOverRow, "id" | "stepsCountFrom">[],
) =>
  readCarryOverSteps(
    db,
    rows.flatMap(({ id, stepsCountFrom }) =>
      stepsCountFrom === null ? [] : [id],
    ),
  );

export async function readHeldRows<Row extends CarryOverRow>(
  db: Kysely<DB>,
  rows: readonly Row[],
): Promise<HeldRow<Row>[]> {
  const ids = rows.map(({ id }) => id);
  const [parts, tierParts, extensions, steps, additions] = await Promise.all([
    readParts(db, ids),
    readTierParts(db, ids),
    readExtensions(db, ids),
    readStepsOf(db, rows),
    readClosedAdditions(db, ids),
  ]);
  return rows.map((row) => {
    const beside = {
      parts: parts.get(row.id) ?? [],
      tierParts: tierParts.get(row.id)!,
      extensions: extensions.get(row.id) ?? [],
      steps: steps.get(row.id) ?? [],
      yearlyAdditions: additions.get(row.id) ?? [],
    };
    return { row, ...beside, carryOver: carryOverOf(row, beside) };
  });
}

export async function readCarryOvers(
  db: Kysely<DB>,
  workerIds: readonly string[],
): Promise<(CarryOver & { workerId: string })[]> {
  if (workerIds.length === 0) return [];
  const rows = await db
    .selectFrom("carryOvers")
    .select(carryOverColumns)
    .where("workerId", "=", sql<string>`any(${[...workerIds]}::text[])`)
    .orderBy("anchor")
    .orderBy("typeId")
    .execute();
  return (await readHeldRows(db, rows)).map(({ carryOver }) => carryOver);
}
