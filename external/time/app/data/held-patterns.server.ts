// A Worker's Working patterns as counting and the calendars read them:
// the whole dated series, since one in force long before a date still
// decides it.
import { sql, type Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import type { WorkingPattern } from "../lib/working-patterns.ts";

/** A Working pattern as Time holds it, with its `version`. */
export interface HeldPattern extends WorkingPattern {
  workerId: string;
  version: number;
}

/** The Working patterns of the Workers with `workerIds`, earliest first. */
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
