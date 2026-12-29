import { type Kysely, type RawBuilder, sql } from "kysely";

import type { DB } from "../../db/types.ts";
import { mostListed } from "./visible.server.ts";

/** Which `workerCopies` rows a figure is of, as `visible.server.ts` says it. */
type WhichWorkers = RawBuilder<boolean>;

export interface WorkforceChange {
  id: string;
  name: string;
  date: string;
  accountName: string | null;
  country: string | null;
}

/** Days ahead for starters and leavers. */
const lookahead = 30;

async function changing(
  db: Kysely<DB>,
  which: WhichWorkers,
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
        .as("accountName"),
      "workerCopies.country",
    ])
    .where("workerCopies.archived", "=", false)
    .where(which)
    .where(`workerCopies.${date}`, ">=", today)
    .where(
      `workerCopies.${date}`,
      "<=",
      sql<string>`${today}::date + ${sql.lit(lookahead)}`,
    )
    .orderBy(`workerCopies.${date}`)
    .orderBy("workerCopies.name")
    .orderBy("workerCopies.id")
    .limit(mostListed)
    .execute();
  return rows;
}

export const listStarters = (
  db: Kysely<DB>,
  which: WhichWorkers,
  today: string,
) => changing(db, which, "startDate", today);

export const listLeavers = (
  db: Kysely<DB>,
  which: WhichWorkers,
  today: string,
) => changing(db, which, "leavingDate", today);

export interface Headcount {
  total: number;
  onLeave: number;
  inactive: number;
}

export async function countHeads(
  db: Kysely<DB>,
  which: WhichWorkers,
): Promise<Headcount> {
  const counts = await db
    .selectFrom("workerCopies")
    .select((eb) => [
      eb.fn.countAll<string>().as("total"),
      eb.fn
        .countAll<string>()
        .filterWhere("status", "=", "On leave")
        .as("onLeave"),
      eb.fn
        .countAll<string>()
        .filterWhere("status", "=", "Inactive")
        .as("inactive"),
    ])
    .where("archived", "=", false)
    .where(which)
    .executeTakeFirstOrThrow();
  return {
    total: Number(counts.total),
    onLeave: Number(counts.onLeave),
    inactive: Number(counts.inactive),
  };
}

export async function inSeveralCountries(
  db: Kysely<DB>,
  which: WhichWorkers,
): Promise<boolean> {
  const { countries } = await db
    .selectFrom("workerCopies")
    .select((eb) => eb.fn.count<string>("country").distinct().as("countries"))
    .where("archived", "=", false)
    .where(which)
    .executeTakeFirstOrThrow();
  return Number(countries) > 1;
}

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
