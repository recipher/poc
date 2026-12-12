// What a Legal Entity's Workers tab reads from Entities' Copy of Workers
// (ADR 0064). Only for showing Workers: Entities never refuses a change, or
// decides who is Misassigned, by it (ADR 0061).
import type { Viewable } from "@poc/fga";
import { expressionBuilder, sql, type Kysely } from "kysely";

import type { DB } from "../../db/types.ts";

/** A Worker, as a Legal Entity's Workers tab lists them. */
export interface WorkerListing {
  id: string;
  name: string;
  payGroup: { id: string; name: string };
  /**
   * The Account the Worker works for, by its name in Entities' Copy of
   * Accounts (its id if the Copy hasn't heard of it), or null when they're
   * Unallocated.
   */
  account: { id: string; name: string } | null;
}

/** A Pay group the Workers tab's filter offers. */
export interface WorkersPayGroup {
  id: string;
  name: string;
  archived: boolean;
}

/** A Legal Entity's Workers, and the Pay groups to filter them by. */
export interface LegalEntityWorkers {
  /** By name, then id. */
  workers: WorkerListing[];
  /**
   * Its Pay groups, Archived ones too, that have a Worker not Archived, by
   * name, then id: what the filter offers beside All.
   */
  payGroups: WorkersPayGroup[];
}

export interface WorkersData {
  /**
   * The Workers, not Archived, in the Legal Entity `legalEntityId`'s Pay
   * groups, Archived Pay groups included, as Entities' Copy holds them now,
   * and the Pay groups they're in. Misassigned Workers are listed like any
   * other. Only the Workers of the Accounts `accounts` names, if it does,
   * so only their Pay groups: an Employer of record's (ADR 0064).
   */
  listLegalEntityWorkers(
    legalEntityId: string,
    options?: { accounts?: Viewable },
  ): Promise<LegalEntityWorkers>;
  /**
   * Of the Accounts `accountIds`, those with a Worker, not Archived, in the
   * Pay group `within` names, or in one of the Pay groups, Archived ones
   * too, of the Legal Entity it names, as Entities' Copy holds them now:
   * whom it pays EOR workers for, when it's Internal (ADR 0064).
   */
  employingAccounts(
    within: { legalEntityId: string } | { payGroupId: string },
    accountIds: readonly string[],
  ): Promise<string[]>;
}

/**
 * Whether the outer query's `worker_copies` row is a Worker, not Archived,
 * of one of the Accounts `accounts` names, or of any for `all`.
 */
function workingFor(accounts: Viewable | readonly string[]) {
  const eb = expressionBuilder<DB, "workerCopies">();
  const notArchived = eb("workerCopies.archived", "=", false);
  return accounts === "all"
    ? notArchived
    : eb.and([
        notArchived,
        eb(
          "workerCopies.accountId",
          "=",
          sql<string>`any(${accounts}::text[])`,
        ),
      ]);
}

/**
 * Whether the outer query's `legal_entities` row is one the User viewing
 * the Accounts `viewable` names may view: every one for `all`, else one
 * belonging to one of those Accounts, or an Internal one with a Worker of
 * one of them, not Archived, in one of its Pay groups, Archived ones too,
 * as Entities' Copy holds them now: their EOR workers' Employer of record
 * (ADR 0064).
 */
export function legalEntityViewable(viewable: Viewable) {
  const eb = expressionBuilder<DB, "legalEntities">();
  if (viewable === "all") return eb.lit(true);
  return eb.or([
    eb("legalEntities.accountId", "=", sql<string>`any(${viewable}::text[])`),
    eb.and([
      eb("legalEntities.accountId", "is", null),
      eb.exists(
        eb
          .selectFrom("workerCopies")
          .innerJoin("payGroups", "payGroups.id", "workerCopies.payGroupId")
          .whereRef("payGroups.legalEntityId", "=", "legalEntities.id")
          .where(workingFor(viewable))
          .select(sql`1`.as("one")),
      ),
    ]),
  ]);
}

/**
 * Whether the outer query's `pay_groups` row has a Worker of one of the
 * Accounts `viewable` names, not Archived, as Entities' Copy holds them
 * now, so whether, in an Internal Legal Entity, it pays their EOR workers
 * (ADR 0064): always, for `all`.
 */
export function paysWorkersOf(viewable: Viewable) {
  const eb = expressionBuilder<DB, "payGroups">();
  if (viewable === "all") return eb.lit(true);
  return eb.exists(
    eb
      .selectFrom("workerCopies")
      .whereRef("workerCopies.payGroupId", "=", "payGroups.id")
      .where(workingFor(viewable))
      .select(sql`1`.as("one")),
  );
}

export function createWorkersData(db: Kysely<DB>): WorkersData {
  return {
    async listLegalEntityWorkers(legalEntityId, { accounts = "all" } = {}) {
      const rows = await db
        .selectFrom("workerCopies")
        .innerJoin("payGroups", "payGroups.id", "workerCopies.payGroupId")
        .leftJoin("accountCopies", "accountCopies.id", "workerCopies.accountId")
        .where("payGroups.legalEntityId", "=", legalEntityId)
        .where(workingFor(accounts))
        .select([
          "workerCopies.id",
          "workerCopies.name",
          "workerCopies.accountId",
          "accountCopies.name as accountName",
          "payGroups.id as payGroupId",
          "payGroups.name as payGroupName",
          "payGroups.archived as payGroupArchived",
        ])
        .orderBy("workerCopies.name")
        .orderBy("workerCopies.id")
        .execute();
      const payGroups = new Map<string, WorkersPayGroup>();
      for (const row of rows) {
        payGroups.set(row.payGroupId, {
          id: row.payGroupId,
          name: row.payGroupName,
          archived: row.payGroupArchived,
        });
      }
      return {
        workers: rows.map((row) => ({
          id: row.id,
          name: row.name,
          payGroup: { id: row.payGroupId, name: row.payGroupName },
          account:
            row.accountId === null
              ? null
              : { id: row.accountId, name: row.accountName ?? row.accountId },
        })),
        payGroups: [...payGroups.values()].sort(
          (a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id),
        ),
      };
    },

    async employingAccounts(within, accountIds) {
      if (accountIds.length === 0) return [];
      const rows = await db
        .selectFrom("workerCopies")
        .innerJoin("payGroups", "payGroups.id", "workerCopies.payGroupId")
        .where((eb) =>
          "payGroupId" in within
            ? eb("payGroups.id", "=", within.payGroupId)
            : eb("payGroups.legalEntityId", "=", within.legalEntityId),
        )
        .where(workingFor(accountIds))
        .select("workerCopies.accountId")
        .distinct()
        .execute();
      return rows.flatMap(({ accountId }) =>
        accountId === null ? [] : [accountId],
      );
    },
  };
}
