import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";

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

export async function countWorkers(db: Kysely<DB>) {
  const { matching, total } = await tally(db, "workerCopies", ["Active"]);
  return { active: matching, total };
}

export async function countAccounts(db: Kysely<DB>) {
  const { matching, total } = await tally(db, "accountCopies", [
    "Active",
    "Trial",
  ]);
  return { open: matching, total };
}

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
