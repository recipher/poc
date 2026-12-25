// The Legal Entities and Pay groups a Payroll manager sees, from Home's
// Copies.
import { type Kysely, sql } from "kysely";

import type { DB } from "../../db/types.ts";
import {
  belongsTo,
  type BelongsTo,
  legalEntityVisible,
  payGroupVisible,
} from "./visible.server.ts";

/** A Legal Entity as Home lists it. */
export interface ListedLegalEntity {
  id: string;
  legalName: string;
  country: string;
  belongsTo: BelongsTo;
  /** How many of its Pay groups they see, not counting Archived ones. */
  payGroups: number;
}

/** What a Payroll manager sees in Entities, leaving Archived ones out. */
export interface EntitiesSummary {
  /** Every one, their Accounts' Employers of record included. */
  legalEntities: number;
  employersOfRecord: number;
  /** Those of these Legal Entities. */
  payGroups: number;
  /** The first of them, by legal name. */
  listed: ListedLegalEntity[];
}

/** The most Legal Entities Home lists. */
const listed = 5;

/** The Legal Entities and Pay groups a Payroll manager of `accounts` sees. */
export async function summariseEntities(
  db: Kysely<DB>,
  accounts: string[],
): Promise<EntitiesSummary> {
  const visible = db
    .selectFrom("legalEntityCopies")
    .leftJoin(
      "accountCopies",
      "accountCopies.id",
      "legalEntityCopies.accountId",
    )
    .select((eb) => [
      "legalEntityCopies.id",
      "legalEntityCopies.legalName",
      "legalEntityCopies.country",
      "legalEntityCopies.accountId",
      "accountCopies.name as accountName",
      eb
        .selectFrom("payGroupCopies")
        .select((each) => each.fn.countAll<string>().as("count"))
        .whereRef("payGroupCopies.legalEntityId", "=", "legalEntityCopies.id")
        .where("payGroupCopies.archived", "=", false)
        .where(payGroupVisible(accounts))
        .as("payGroups"),
    ])
    .where("legalEntityCopies.archived", "=", false)
    .where(legalEntityVisible(accounts));
  const [counts, rows] = await Promise.all([
    db
      .selectFrom(visible.as("visible"))
      .select((eb) => [
        eb.fn.countAll<string>().as("legalEntities"),
        eb.fn
          .countAll<string>()
          .filterWhere("accountId", "is", null)
          .as("employersOfRecord"),
        sql<string>`coalesce(sum(${eb.ref("payGroups")}), 0)`.as("payGroups"),
      ])
      .executeTakeFirstOrThrow(),
    visible
      .orderBy("legalEntityCopies.legalName")
      .orderBy("legalEntityCopies.id")
      .limit(listed)
      .execute(),
  ]);
  return {
    legalEntities: Number(counts.legalEntities),
    employersOfRecord: Number(counts.employersOfRecord),
    payGroups: Number(counts.payGroups),
    listed: rows.map((row) => ({
      id: row.id,
      legalName: row.legalName,
      country: row.country,
      belongsTo: belongsTo(accounts, row),
      payGroups: Number(row.payGroups),
    })),
  };
}
