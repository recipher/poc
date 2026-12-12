// What a Legal Entity's Workers tab reads from Entities' Copy of Workers
// (ADR 0064). Only for showing Workers: Entities never refuses a change, or
// decides who is Misassigned, by it (ADR 0061).
import type { Kysely } from "kysely";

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
   * other.
   */
  listLegalEntityWorkers(legalEntityId: string): Promise<LegalEntityWorkers>;
}

export function createWorkersData(db: Kysely<DB>): WorkersData {
  return {
    async listLegalEntityWorkers(legalEntityId) {
      const rows = await db
        .selectFrom("workerCopies")
        .innerJoin("payGroups", "payGroups.id", "workerCopies.payGroupId")
        .leftJoin("accountCopies", "accountCopies.id", "workerCopies.accountId")
        .where("payGroups.legalEntityId", "=", legalEntityId)
        .where("workerCopies.archived", "=", false)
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
  };
}
