import type { Seed } from "@poc/db";
import { applyCountryYear, applyToCopy, seedCopy } from "@poc/events/server";

import { seededAccounts } from "./seeded-accounts.ts";
import { seededLegalEntities, seededPayGroups } from "./seeded-entities.ts";
import { seededCountryYears } from "./seeded-holiday-country-years.ts";
import { seededWorkers } from "./seeded-workers.ts";
import { seededWorkingWeeks } from "./seeded-working-weeks.ts";
import type { DB } from "./types.ts";

/**
 * Time's seed, which the migrator runs off production: its Copies of the
 * platform's seeded Accounts and Workers, at `version` 1 through
 * `seedCopy`, and of Entities' seeded Country-years, at `version` 0 through
 * `applyCountryYear`, as `receive` applies a snapshot, so any real one
 * replaces them. Each adds what's missing and never rolls back what Events
 * moved on. Time owns no records, so there's nothing else to seed.
 *
 * It writes no Copy of Entities' Legal Entities, Pay groups or Working
 * weeks: on a deployed stage Entities' `npm run announce` fills them from
 * what Entities holds, which may not be its seed (`localSeed`).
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
  for (const countryYear of seededCountryYears) {
    await applyCountryYear(db, "holidayCountryYears", {
      ...countryYear,
      version: 0,
    });
  }
};

/**
 * `seed`, then Time's Copies of the Legal Entities and Pay groups Entities
 * seeds, at `version` 1, and of its Working weeks, at `version` 0, for
 * `db:seed`, `db:reset`, the test harness and Isolation, where no Entities
 * runs beside Time to announce them, so a Worker's page can name their Pay
 * group and their Country's Working week counts. Never on a deployed
 * stage: there Entities may hold another Pay group of a seeded one's name,
 * under another id, as one its Pay groups migration gave a Legal Entity,
 * and its Working weeks under ids of its own.
 */
export const localSeed: Seed<DB> = async (db) => {
  await seed(db);
  await seedCopy(db, "legalEntityCopies", seededLegalEntities);
  await seedCopy(db, "payGroupCopies", seededPayGroups);
  for (const workingWeek of seededWorkingWeeks) {
    await applyToCopy(db, "workingWeekCopies", {
      ...workingWeek,
      removed: false,
      version: 0,
    });
  }
};
