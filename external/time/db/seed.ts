import type { Seed } from "@poc/db";
import { applyCountryYear, seedCopy } from "@poc/events/server";

import { seededAccounts } from "./seeded-accounts.ts";
import { seededLegalEntities, seededPayGroups } from "./seeded-entities.ts";
import { seededCountryYears } from "./seeded-holiday-country-years.ts";
import { seededWorkers } from "./seeded-workers.ts";
import type { DB } from "./types.ts";

/**
 * Time's seed, which `db:seed`, `db:reset`, the test harness and the
 * migrator off production run: its Copies of the platform's seeded
 * Accounts, Workers, Legal Entities and Pay groups, at `version` 1 through
 * `seedCopy`, and of Entities' seeded Country-years, at `version` 0 through
 * `applyCountryYear`, as `receive` applies a snapshot, so any real one
 * replaces them. Each adds what's missing and never rolls back what Events
 * moved on. Time owns no records, so there's nothing else to seed.
 */
export const seed: Seed<DB> = async (db) => {
  await seedCopy(
    db,
    "accountCopies",
    seededAccounts.map(({ memberEmails, ...account }) => ({
      ...account,
      memberEmails: memberEmails ?? [],
    })),
  );
  await seedCopy(db, "workerCopies", seededWorkers);
  await seedCopy(db, "legalEntityCopies", seededLegalEntities);
  await seedCopy(db, "payGroupCopies", seededPayGroups);
  for (const countryYear of seededCountryYears) {
    await applyCountryYear(db, "holidayCountryYears", {
      ...countryYear,
      version: 0,
    });
  }
};
