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
import {
  countHeads,
  countMisassigned,
  type Headcount,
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
 * What the Accounts a User manages show from the Copies: `null` for the side
 * of a hat they don't wear there.
 */
export interface AccountsPulse {
  /** For a Payroll manager, or an Account Owner. */
  payroll: {
    payRuns: PayRunCounts;
    activePayRuns: ActivePayRun[];
    entities: EntitiesSummary;
  } | null;
  /** For a Workforce manager, or an Account Owner. */
  workforce: {
    workers: Headcount;
    starters: WorkforceChange[];
    leavers: WorkforceChange[];
  } | null;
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
  /**
   * What the Accounts section shows on `today`, a UTC date, each side of
   * only the Accounts `hats` says that hat is worn on.
   */
  getAccountsPulse(
    hats: ManagedAccounts["hats"],
    today: string,
  ): Promise<AccountsPulse>;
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
        listStarters(db, "all", today),
        listLeavers(db, "all", today),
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
          ? workforcePulse(db, hats.workforce, today)
          : null,
      ]);
      return { payroll, workforce };
    },
  };
}

/** What a Payroll manager of `accounts` sees on `today`. */
async function payrollPulse(db: Kysely<DB>, accounts: string[], today: string) {
  const [payRuns, activePayRuns, entities] = await Promise.all([
    countPayRuns(db, accounts, today),
    listActivePayRuns(db, accounts, today),
    summariseEntities(db, accounts),
  ]);
  return { payRuns, activePayRuns, entities };
}

/** What a Workforce manager of `accounts` sees on `today`. */
async function workforcePulse(
  db: Kysely<DB>,
  accounts: string[],
  today: string,
) {
  const [workers, starters, leavers] = await Promise.all([
    countHeads(db, accounts),
    listStarters(db, accounts, today),
    listLeavers(db, accounts, today),
  ]);
  return { workers, starters, leavers };
}

/**
 * The request's `DashboardData`, which the root middleware sets. Loaders
 * read through it and never touch Kysely.
 */
export const dashboardDataContext = createContext<DashboardData>();
