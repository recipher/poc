import type { Asker } from "@poc/fga";
import type { Kysely } from "kysely";
import { createContext } from "react-router";

import type { DB } from "../../db/types.ts";
import {
  type ActivePayRun,
  countPayRuns,
  listActivePayRuns,
  type PayRunCounts,
} from "./pay-runs.server.ts";
import {
  type Hats,
  resolveSections,
  type Sections,
} from "./sections.server.ts";
import { countAccounts, countAll, countWorkers } from "./totals.server.ts";
import {
  countMisassigned,
  listLeavers,
  listStarters,
  type WorkforceChange,
} from "./workforce.server.ts";

/** What an Administrator's Home shows from the Copies, of the whole business. */
export interface AdministratorPulse {
  /** Of those not Archived, how many are Active. */
  workers: { active: number; total: number };
  /** Of those not Archived, how many are Active or on Trial. */
  accounts: { open: number; total: number };
  legalEntities: number;
  payGroups: number;
  misassigned: number;
  payRuns: PayRunCounts;
  activePayRuns: ActivePayRun[];
  starters: WorkforceChange[];
  leavers: WorkforceChange[];
}

/**
 * What Home's loaders read from its Copies. Each method composes the queries
 * of the modules beside this one, a module for each kind of record.
 */
export interface DashboardData {
  /** On `today`, a UTC date, as Track counts Overdue. */
  getAdministratorPulse(today: string): Promise<AdministratorPulse>;
  /**
   * The sections of anyone else, `asker`'s User, who wears `hats`, narrowed
   * to the Account `accountId` if it's one of theirs in use.
   */
  getSections(
    asker: Asker,
    hats: Hats,
    accountId: string | null,
  ): Promise<Sections>;
}

export function createDashboardData(db: Kysely<DB>): DashboardData {
  return {
    async getAdministratorPulse(today) {
      const [
        workers,
        accounts,
        legalEntities,
        payGroups,
        misassigned,
        payRuns,
        activePayRuns,
        starters,
        leavers,
      ] = await Promise.all([
        countWorkers(db),
        countAccounts(db),
        countAll(db, "legalEntityCopies"),
        countAll(db, "payGroupCopies"),
        countMisassigned(db),
        countPayRuns(db, today),
        listActivePayRuns(db, today),
        listStarters(db, today),
        listLeavers(db, today),
      ]);
      return {
        workers,
        accounts,
        legalEntities,
        payGroups,
        misassigned,
        payRuns,
        activePayRuns,
        starters,
        leavers,
      };
    },
    getSections: (asker, hats, accountId) =>
      resolveSections(db, asker, hats, accountId),
  };
}

/**
 * The request's `DashboardData`, which the root middleware sets. Loaders
 * read through it and never touch Kysely.
 */
export const dashboardDataContext = createContext<DashboardData>();
