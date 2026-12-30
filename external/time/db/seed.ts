import type { Seed } from "@poc/db";
import { applyCountryYear, applyToCopy, seedCopy } from "@poc/events/server";
import type { Kysely } from "kysely";

import { localTodayOf, todayOf } from "../app/lib/today.server.ts";
import { seedCalendarDays } from "./seed-calendar-days.ts";
import { seedCountryTemplates } from "./seed-country-templates.ts";
import { seedLeaveYears } from "./seed-leave-years.ts";
import { seedOccasionLeave } from "./seed-occasion-leave.ts";
import { seedParentalLeave } from "./seed-parental-leave.ts";
import { seedRecords } from "./seed-records.ts";
import { seedRegionLeave } from "./seed-region-leave.ts";
import { seedRollingLeave } from "./seed-rolling-leave.ts";
import { seedSteps } from "./seed-steps.ts";
import { seedTimesheets } from "./seed-timesheets.ts";
import { seedWorkingPatterns } from "./seed-working-patterns.ts";
import { seedYearlyAdditions } from "./seed-yearly-additions.ts";
import { seededAccounts } from "./seeded-accounts.ts";
import { seededLegalEntities, seededPayGroups } from "./seeded-entities.ts";
import { seededCountryYears } from "./seeded-holiday-country-years.ts";
import { seededWorkers } from "./seeded-workers.ts";
import { seededWorkingWeeks } from "./seeded-working-weeks.ts";
import type { DB } from "./types.ts";

/**
 * Time's own records (`seedRecords`), parental leave (`seedParentalLeave`),
 * Timesheets (`seedTimesheets`), Working patterns and hours
 * (`seedWorkingPatterns`), leave for an Occasion (`seedOccasionLeave`) and
 * in a Rolling period (`seedRollingLeave`), dated from `today`, Steps
 * (`seedSteps`), Leave years by each Worker's Start date
 * (`seedLeaveYears`), and Yearly additions (`seedYearlyAdditions`), each once, in the order each needs what's before it.
 */
async function seedOwn(db: Kysely<DB>, today: string) {
  await seedRecords(db, today);
  await seedParentalLeave(db, today);
  await seedTimesheets(db, today);
  await seedWorkingPatterns(db, today);
  await seedOccasionLeave(db, today);
  await seedRollingLeave(db, today);
  await seedSteps(db, today);
  await seedLeaveYears(db, today);
  await seedYearlyAdditions(db, today);
}

/**
 * Time's seed, which the migrator runs off production: `seedCopies`, then
 * what's its own (`seedOwn`), then a Policy from each Country template
 * (`seedCountryTemplates`), then leave in calendar days on some of them
 * (`seedCalendarDays`) and Region Policies (`seedRegionLeave`), dated from
 * today.
 */
export const seed: Seed<DB> = async (db) => {
  const today = todayOf();
  await seedCopies(db);
  await seedOwn(db, today);
  await seedCountryTemplates(db, today);
  await seedCalendarDays(db, today);
  await seedRegionLeave(db, today);
};

/**
 * Time's Copies of the platform's seeded Accounts and Workers, at
 * `version` 1 through `seedCopy`, and of Entities' seeded Country-years, at
 * `version` 0 through `applyCountryYear`, as `receive` applies a snapshot,
 * so any real one replaces them. Each adds what's missing and never rolls
 * back what Events moved on.
 *
 * It writes no Copy of Entities' Legal Entities, Pay groups or Working
 * weeks: on a deployed stage Entities' `npm run announce` fills them from
 * what Entities holds, which may not be its seed (`localCopies`).
 */
export const seedCopies: Seed<DB> = async (db) => {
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
 * `localCopies`, then what's Time's own (`seedOwn`), dated from
 * `today`: for `localSeed`, and for the e2e run from its fixed today. It
 * adopts no Country template and adds no Region Policy, as the e2e specs set
 * up Countries and Regions with no Policy, whichever have templates by then.
 */
export const localSeedOn =
  (today: string): Seed<DB> =>
  async (db) => {
    await localCopies(db);
    await seedOwn(db, today);
  };

/**
 * `localSeedOn`, then a Policy from each Country template
 * (`seedCountryTemplates`), leave in calendar days on some of them
 * (`seedCalendarDays`) and Region Policies (`seedRegionLeave`), for `db:seed`,
 * `db:reset` and Isolation: dated
 * from the day it runs, or from `TIME_TODAY` when it's set, as Isolation's
 * dev server reads it (`localTodayOf`).
 */
export const localSeed: Seed<DB> = async (db) => {
  const today = localTodayOf();
  await localSeedOn(today)(db);
  await seedCountryTemplates(db, today);
  await seedCalendarDays(db, today);
  await seedRegionLeave(db, today);
};

/**
 * `seedCopies`, then Time's Copies of the Legal Entities and Pay groups Entities
 * seeds, at `version` 1, and of its Working weeks, at `version` 0, for
 * `db:seed`, `db:reset`, the test harness and Isolation, where no Entities
 * runs beside Time to announce them, so a Worker's page can name their Pay
 * group and their Country's Working week counts. Never on a deployed
 * stage: there Entities may hold another Pay group of a seeded one's name,
 * under another id, as one its Pay groups migration gave a Legal Entity,
 * and its Working weeks under ids of its own.
 */
export const localCopies: Seed<DB> = async (db) => {
  await seedCopies(db);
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
