// How many records Home's Copies hold, leaving Archived ones out.
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";

/** Counts a Copy's records, and those with one of `statuses`. */
async function tally(
  db: Kysely<DB>,
  table: "workerCopies" | "accountCopies",
  statuses: string[],
) {
  const { matching, total } = await db
    .selectFrom(table)
    .select((eb) => [
      eb.fn
        .countAll<string>()
        .filterWhere("status", "in", statuses)
        .as("matching"),
      eb.fn.countAll<string>().as("total"),
    ])
    .where("archived", "=", false)
    .executeTakeFirstOrThrow();
  return { matching: Number(matching), total: Number(total) };
}

/** Counts every Worker, and the Active ones. */
export async function countWorkers(db: Kysely<DB>) {
  const { matching, total } = await tally(db, "workerCopies", ["Active"]);
  return { active: matching, total };
}

/** Counts every Account, and the open ones: Active or Trial. */
export async function countAccounts(db: Kysely<DB>) {
  const { matching, total } = await tally(db, "accountCopies", [
    "Active",
    "Trial",
  ]);
  return { open: matching, total };
}

/** Counts Entities' Legal Entities, or its Pay groups. */
export async function countAll(
  db: Kysely<DB>,
  table: "legalEntityCopies" | "payGroupCopies",
): Promise<number> {
  const { total } = await db
    .selectFrom(table)
    .select((eb) => eb.fn.countAll<string>().as("total"))
    .where("archived", "=", false)
    .executeTakeFirstOrThrow();
  return Number(total);
}
