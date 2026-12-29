import { sql, type Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import type { WorkingPattern } from "../lib/working-patterns.ts";

export interface HeldPattern extends WorkingPattern {
  workerId: string;
  version: number;
}

export async function readPatterns(
  on: Kysely<DB>,
  workerIds: readonly string[],
): Promise<HeldPattern[]> {
  if (workerIds.length === 0) return [];
  return on
    .selectFrom("workingPatterns")
    .select([
      "id",
      "workerId",
      "fromDate as from",
      "weeks",
      "minutes",
      "version",
    ])
    .where("workerId", "=", sql<string>`any(${[...workerIds]}::text[])`)
    .orderBy("workerId")
    .orderBy("fromDate")
    .execute();
}

/** The Working patterns of the Worker with `workerId`, earliest first. */
export const workingPatternsOf = (on: Kysely<DB>, workerId: string) =>
  readPatterns(on, [workerId]);
