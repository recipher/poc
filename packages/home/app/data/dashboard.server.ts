import type { Asker } from "@poc/fga";
import type { Kysely } from "kysely";
import { createContext } from "react-router";

import type { DB } from "../../db/types.ts";
import { type EntitiesSummary, summariseEntities } from "./entities.server.ts";
import {
  type ActivePayRun,
  countPayRuns,
  listActivePayRuns,
  type PayRunCounts,
} from "./pay-runs.server.ts";
import {
  type Hats,
  type ManagedAccounts,
  resolveSections,
  type Sections,
} from "./sections.server.ts";
import { countAccounts, countAll, countWorkers } from "./totals.server.ts";
import { workersOf, workersWithIds } from "./visible.server.ts";
import {
  countHeads,
  countMisassigned,
  type Headcount,
  inSeveralCountries,
  listLeavers,
  listStarters,
  type WorkforceChange,
} from "./workforce.server.ts";

export interface AdministratorPulse {
  workers: { active: number; total: number };
  accounts: { open: number; total: number };
  legalEntities: number;
  payGroups: number;
  misassigned: number;
  payRuns: PayRunCounts;
  activePayRuns: ActivePayRun[];
  starters: WorkforceChange[];
  leavers: WorkforceChange[];
}

export interface WorkforcePulse {
  workers: Headcount;
  starters: WorkforceChange[];
  leavers: WorkforceChange[];
}

export interface CoveredPulse extends WorkforcePulse {
  severalCountries: boolean;
}

export interface AccountsPulse {
  payroll: {
    payRuns: PayRunCounts;
    activePayRuns: ActivePayRun[];
    entities: EntitiesSummary;
  } | null;
  workforce: WorkforcePulse | null;
}

export interface DashboardData {
  /** `today` is a UTC YYYY-MM-DD date, matching Track's Overdue boundary. */
  getAdministratorPulse(today: string): Promise<AdministratorPulse>;
  getSections(
    asker: Asker,
    hats: Hats,
    accountId: string | null,
  ): Promise<Sections>;
  getAccountsPulse(
    hats: ManagedAccounts["hats"],
    today: string,
  ): Promise<AccountsPulse>;
  getCoveredPulse(workerIds: string[], today: string): Promise<CoveredPulse>;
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
        countPayRuns(db, "all", today),
        listActivePayRuns(db, "all", today),
        listStarters(db, workersOf("all"), today),
        listLeavers(db, workersOf("all"), today),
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
    async getAccountsPulse(hats, today) {
      const [payroll, workforce] = await Promise.all([
        hats.payroll.length > 0 ? payrollPulse(db, hats.payroll, today) : null,
        hats.workforce.length > 0
          ? workforcePulse(db, workersOf(hats.workforce), today)
          : null,
      ]);
      return { payroll, workforce };
    },
    async getCoveredPulse(workerIds, today) {
      const covered = workersWithIds(workerIds);
      const [workforce, severalCountries] = await Promise.all([
        workforcePulse(db, covered, today),
        inSeveralCountries(db, covered),
      ]);
      return { ...workforce, severalCountries };
    },
  };
}

async function payrollPulse(db: Kysely<DB>, accounts: string[], today: string) {
  const [payRuns, activePayRuns, entities] = await Promise.all([
    countPayRuns(db, accounts, today),
    listActivePayRuns(db, accounts, today),
    summariseEntities(db, accounts),
  ]);
  return { payRuns, activePayRuns, entities };
}

async function workforcePulse(
  db: Kysely<DB>,
  which: ReturnType<typeof workersOf>,
  today: string,
): Promise<WorkforcePulse> {
  const [workers, starters, leavers] = await Promise.all([
    countHeads(db, which),
    listStarters(db, which, today),
    listLeavers(db, which, today),
  ]);
  return { workers, starters, leavers };
}

export const dashboardDataContext = createContext<DashboardData>();
