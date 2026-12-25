// Carry-overs' rows with everything stored beside each (ADR 0085, ADR
// 0088, ADR 0105): the one place that reads their parts, Tier parts,
// extensions and Steps together, so no reader leaves one out.
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import type { CarryOver, CarryOverExtension } from "../lib/carry-overs.ts";
import { readExtensions } from "./carry-over-extensions.server.ts";
import { carryOverOf, type CarryOverRow } from "./carry-over-rows.server.ts";
import {
  readParts,
  type StoredCarryOverPart,
} from "./protected-days.server.ts";
import { readCarryOverSteps, type StepColumns } from "./step-columns.server.ts";
import { readTierParts, type TierPart } from "./tier-parts.server.ts";

/** A Carry-over's row, all stored beside it, and the Carry-over they are. */
export interface HeldRow<Row extends CarryOverRow = CarryOverRow> {
  row: Row;
  parts: readonly StoredCarryOverPart[];
  tierParts: readonly TierPart[];
  extensions: readonly CarryOverExtension[];
  steps: readonly StepColumns[];
  carryOver: CarryOver & { workerId: string };
}

/** The Steps the Carry-overs in `rows` closed by, by id, of those that did. */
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

/** Each of `rows`, in order, with all stored beside it on `db`. */
export async function readHeldRows<Row extends CarryOverRow>(
  db: Kysely<DB>,
  rows: readonly Row[],
): Promise<HeldRow<Row>[]> {
  const ids = rows.map(({ id }) => id);
  const [parts, tierParts, extensions, steps] = await Promise.all([
    readParts(db, ids),
    readTierParts(db, ids),
    readExtensions(db, ids),
    readStepsOf(db, rows),
  ]);
  return rows.map((row) => {
    const beside = {
      parts: parts.get(row.id) ?? [],
      tierParts: tierParts.get(row.id)!,
      extensions: extensions.get(row.id) ?? [],
      steps: steps.get(row.id) ?? [],
    };
    return { row, ...beside, carryOver: carryOverOf(row, beside) };
  });
}
