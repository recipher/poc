import type { Seed } from "@poc/db";
import { applyToCopy } from "@poc/events/server";

import {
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
  for (const row of seededPayrollProviders) {
    await applyToCopy(db, "payrollProviderCopies", { ...row, ...seeded });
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
