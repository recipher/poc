// Workers from Home's Copies: who starts and leaves soon, and who is
// Misassigned.
import { type Kysely, sql } from "kysely";

import type { DB } from "../../db/types.ts";

/** A Worker who starts, or leaves, soon. */
export interface WorkforceChange {
  id: string;
  /** Their name, or their id while Home's Copy doesn't hold it. */
  name: string;
  /** Their Start date, or their Leaving date. */
  date: string;
  /** Their Account's name, or its id, as above; `null` when Unallocated. */
  account: string | null;
}

/** How many days ahead Home looks for starters and leavers. */
const lookahead = 30;

/** The most starters, and the most leavers, Home lists. */
const listed = 5;

/**
 * The Workers, none Archived, whose `date` is from `today` to `lookahead`
 * days on, soonest first.
 */
async function changing(
  db: Kysely<DB>,
  date: "startDate" | "leavingDate",
  today: string,
): Promise<WorkforceChange[]> {
  const rows = await db
    .selectFrom("workerCopies")
    .leftJoin("accountCopies", "accountCopies.id", "workerCopies.accountId")
    .select((eb) => [
      "workerCopies.id",
      eb.fn.coalesce("workerCopies.name", "workerCopies.id").as("name"),
      eb.ref(`workerCopies.${date}`).$notNull().as("date"),
      eb.fn
        .coalesce("accountCopies.name", "workerCopies.accountId")
        .as("account"),
    ])
    .where("workerCopies.archived", "=", false)
    .where(`workerCopies.${date}`, ">=", today)
    .where(
      `workerCopies.${date}`,
      "<=",
      sql<string>`${today}::date + ${sql.lit(lookahead)}`,
    )
    .orderBy(`workerCopies.${date}`)
    .orderBy("workerCopies.name")
    .orderBy("workerCopies.id")
    .limit(listed)
    .execute();
  return rows;
}

/** The first Workers to start from `today`. */
export const listStarters = (db: Kysely<DB>, today: string) =>
  changing(db, "startDate", today);

/** The first Workers to leave from `today`. */
export const listLeavers = (db: Kysely<DB>, today: string) =>
  changing(db, "leavingDate", today);

/**
 * How many Workers are Misassigned, by Worker's own rule (ADR 0061,
 * `isMisassigned` in its `workers.server.ts`), so its list shows as many:
 * their Pay group or its Legal Entity is Archived, or the Legal Entity is in
 * another Country, or neither Internal nor of their Account. One whose Pay
 * group or Legal Entity Home's Copies don't hold isn't. Change one rule,
 * change the other.
 */
export async function countMisassigned(db: Kysely<DB>): Promise<number> {
  const { count } = await db
    .selectFrom("workerCopies")
    .innerJoin("payGroupCopies", "payGroupCopies.id", "workerCopies.payGroupId")
    .innerJoin(
      "legalEntityCopies",
      "legalEntityCopies.id",
      "payGroupCopies.legalEntityId",
    )
    .select((eb) => eb.fn.countAll<string>().as("count"))
    .where("workerCopies.archived", "=", false)
    .where((eb) =>
      eb.or([
        eb("payGroupCopies.archived", "=", true),
        eb("legalEntityCopies.archived", "=", true),
        eb("legalEntityCopies.country", "<>", eb.ref("workerCopies.country")),
        eb.and([
          eb("legalEntityCopies.accountId", "is not", null),
          eb(
            "legalEntityCopies.accountId",
            "is distinct from",
            eb.ref("workerCopies.accountId"),
          ),
        ]),
      ]),
    )
    .executeTakeFirstOrThrow();
  return Number(count);
}
