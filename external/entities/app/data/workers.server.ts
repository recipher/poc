// What a Legal Entity's Workers tab and the Assistant's `find_paid_workers`
// read from Entities' Copy of Workers (ADR 0064). Only for showing Workers:
// Entities never refuses a change, or decides who is Misassigned, by it
// (ADR 0061).
import { offsetOf, pageSize, pagesOf, shownPage } from "@poc/db";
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

/** Whose Workers paid are asked for: an Account's, a Legal Entity's or a Pay group's. */
export type PaidBy =
  | { by: "account"; accountId: string }
  | { by: "legalEntity"; legalEntityId: string }
  | { by: "payGroup"; payGroupId: string };

/** A Worker paid: one in a Pay group, with the Legal Entity that pays them. */
export interface PaidWorker extends WorkerListing {
  legalEntity: { id: string; legalName: string };
}

/** A page of Workers paid. */
export interface PaidWorkersPage {
  /** At most a page's size of Workers, by name, then id. */
  workers: PaidWorker[];
  /** How many Workers match, on every page together. */
  total: number;
  /** The page shown: the last, for one past the end. */
  page: number;
  /** How many pages they fill: at least 1, even when there are none. */
  pages: number;
}

export interface WorkersData {
  /**
   * Page `page` (1 by default) of the Workers paid, `size` (`pageSize` by
   * default) to a page: the Workers, not Archived, in a Pay group, an
   * Archived one included, as Entities' Copy holds them now, who work for
   * the Account `paidBy` names, or are in its Pay group, or in a Pay group
   * of its Legal Entity. A Worker with no Pay group is never among them.
   * Only the Workers of the Accounts `accounts` names, if it does, and, of
   * an Account's, only those paid by a Legal Entity that belongs to one of
   * them or is Internal, their Employer of record (ADR 0064). A page past
   * the end is the last.
   */
  searchPaidWorkers(
    paidBy: PaidBy,
    options?: { accounts?: Viewable; page?: number; size?: number },
  ): Promise<PaidWorkersPage>;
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

/**
 * The Account a Worker's row says they work for, by its name in Entities'
 * Copy of Accounts, or its id if the Copy hasn't heard of it: null when
 * they're Unallocated.
 */
const accountOf = (row: {
  accountId: string | null;
  accountName: string | null;
}) =>
  row.accountId === null
    ? null
    : { id: row.accountId, name: row.accountName ?? row.accountId };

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
          account: accountOf(row),
        })),
        payGroups: [...payGroups.values()].sort(
          (a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id),
        ),
      };
    },

    async searchPaidWorkers(
      paidBy,
      { accounts = "all", page = 1, size = pageSize } = {},
    ) {
      const matching = db
        .selectFrom("workerCopies")
        .innerJoin("payGroups", "payGroups.id", "workerCopies.payGroupId")
        .innerJoin(
          "legalEntities",
          "legalEntities.id",
          "payGroups.legalEntityId",
        )
        .where(workingFor(accounts))
        .where((eb) =>
          paidBy.by === "payGroup"
            ? eb("payGroups.id", "=", paidBy.payGroupId)
            : paidBy.by === "legalEntity"
              ? eb("legalEntities.id", "=", paidBy.legalEntityId)
              : eb.and([
                  eb("workerCopies.accountId", "=", paidBy.accountId),
                  accounts === "all"
                    ? eb.lit(true)
                    : eb.or([
                        eb("legalEntities.accountId", "is", null),
                        eb(
                          "legalEntities.accountId",
                          "=",
                          sql<string>`any(${accounts}::text[])`,
                        ),
                      ]),
                ]),
        );
      // Counted first, so a page past the end can show the last instead.
      const { count } = await matching
        .select((eb) => eb.fn.countAll<string>().as("count"))
        .executeTakeFirstOrThrow();
      const total = Number(count);
      const pages = pagesOf(total, size);
      const shownAt = shownPage(page, pages);
      const rows = await matching
        .leftJoin("accountCopies", "accountCopies.id", "workerCopies.accountId")
        .select([
          "workerCopies.id",
          "workerCopies.name",
          "workerCopies.accountId",
          "accountCopies.name as accountName",
          "payGroups.id as payGroupId",
          "payGroups.name as payGroupName",
          "legalEntities.id as legalEntityId",
          "legalEntities.legalName",
        ])
        .orderBy("workerCopies.name")
        .orderBy("workerCopies.id")
        .limit(size)
        .offset(offsetOf(shownAt, size))
        .execute();
      return {
        workers: rows.map((row) => ({
          id: row.id,
          name: row.name,
          payGroup: { id: row.payGroupId, name: row.payGroupName },
          legalEntity: { id: row.legalEntityId, legalName: row.legalName },
          account: accountOf(row),
        })),
        total,
        page: shownAt,
        pages,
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
