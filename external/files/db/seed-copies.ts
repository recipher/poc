import type { Seed } from "@poc/db";
import { applyToCopy } from "@poc/events/server";

import { ukDateOf } from "../app/lib/file-kinds.ts";
import {
  providersWithBasis,
  seededAccounts,
  seededLegalEntities,
  seededOperationsTeams,
  seededPayGroups,
  seededPayrollProviders,
  seededWorkers,
} from "./seeded-copies.ts";
import type { DB } from "./types.ts";

/** None Archived, at a `version` below every Event's, so any replaces it. */
const seeded = { archived: false, version: 0 };

/**
 * Fills Files' six Copies as Events would, with each kind of Counterparty.
 * It adds what's missing, and never rolls back what Events moved on.
 */
export const seedCopies: Seed<DB> = async (db) => {
  for (const row of seededAccounts) {
    await applyToCopy(db, "accountCopies", { ...row, ...seeded });
  }
  // Counted from today, as a fixed date would pass.
  const overseasBasisReviewDate = ukDateOf(
    new Date(Date.now() + 180 * 24 * 60 * 60 * 1000),
  );
  for (const row of seededPayrollProviders) {
    await applyToCopy(db, "payrollProviderCopies", { ...row, ...seeded });
    if (!providersWithBasis.includes(row.name)) continue;
    // One seeded before gets it too, or a later date, unless an Event has
    // moved it on.
    await db
      .updateTable("payrollProviderCopies")
      .set({ overseasBasisCountry: row.country, overseasBasisReviewDate })
      .where("id", "=", row.id)
      .where("version", "=", seeded.version)
      .execute();
  }
  for (const row of seededOperationsTeams) {
    await applyToCopy(db, "operationsTeamCopies", { ...row, ...seeded });
  }
  for (const row of seededLegalEntities) {
    await applyToCopy(db, "legalEntityCopies", { ...row, ...seeded });
  }
  for (const row of seededPayGroups) {
    await applyToCopy(db, "payGroupCopies", { ...row, ...seeded });
  }
  for (const row of seededWorkers) {
    await applyToCopy(db, "workerCopies", { ...row, ...seeded });
  }
};
