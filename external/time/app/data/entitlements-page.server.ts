import type { Country } from "@poc/ui/lib/countries";

import type { Adjustment } from "../lib/balances.ts";
import type { CarryOver } from "../lib/carry-overs.ts";
import type { CarryOverHistory } from "../lib/carry-overs-explained.ts";
import {
  carryOverRowsOf,
  type CarryOverRow,
  type ComingYearEnd,
  comingYearEndsOf,
} from "../lib/carry-overs-view.ts";
import { addDays } from "../lib/days.ts";
import {
  workerEntitlements,
  type WorkerEntitlements,
} from "../lib/entitlements.ts";
import type { PolicyLayer } from "../lib/effective-policy.ts";
import type { HeldHolidays } from "../lib/floating-holidays.ts";
import type { Type } from "../lib/policies.ts";
import type { EntitlementsSearch } from "../lib/search.ts";
import type {
  EntitlementsData,
  EntitlementsWorker,
  MadeAdjustment,
} from "./entitlements.server.ts";
import type { PoliciesData } from "./policies.server.ts";

/** A Worker's row in the Entitlements tab. */
export interface EntitlementsRow extends WorkerEntitlements {
  id: string;
  name: string;
  country: Country;
  accountId: string | null;
  accountName: string | null;
  /** The Histories of the Carry-overs into the Leave year they're in. */
  histories: CarryOverHistory[];
}

/** What the Entitlements tab shows. */
export interface EntitlementsPageData {
  /** The Types that count for any Worker shown, in the Types' order. */
  types: Pick<Type, "id" | "name">[];
  rows: EntitlementsRow[];
  page: number;
  pages: number;
  /** The Adjustments listed beneath, newest first, and whether there are more. */
  made: { adjustments: MadeAdjustment[]; more: boolean };
}

/**
 * The rows of `workers` on `today`: each with their Entitlements in the
 * Leave year they're in and the next, under the Policies in use and the
 * Types there are, Carry-overs and their Lapses included, with the
 * Histories of the Carry-overs into it.
 */
async function entitledRowsOf(
  entitlements: EntitlementsData,
  {
    policies,
    types,
  }: { policies: readonly PolicyLayer[]; types: readonly Type[] },
  workers: readonly EntitlementsWorker[],
  today: string,
): Promise<EntitlementsRow[]> {
  const workerIds = workers.map(({ id }) => id);
  // The Leave year today falls in, whenever it starts, is within a year of it.
  const [adjustments, carryOvers, days, goLive, held] = await Promise.all([
    entitlements.adjustmentsOf(workerIds),
    entitlements.carryOversOf(workerIds),
    entitlements.standingDaysOf(
      workerIds,
      addDays(today, -366),
      addDays(today, 366),
      today,
    ),
    entitlements.carryOverGoLive(),
    entitlements.heldHolidaysOf(workerIds),
  ]);
  const shown = workers.map((worker) => ({
    worker,
    ...workerEntitlements({
      policies,
      types,
      worker,
      adjustments: adjustments.filter(({ workerId }) => workerId === worker.id),
      carryOvers: carryOvers.filter(({ workerId }) => workerId === worker.id),
      days: days.filter(({ workerId }) => workerId === worker.id),
      goLive,
      holidays: held.get(worker.id),
      today,
    }),
  }));
  const histories = await entitlements.carryOverHistories(
    shown.flatMap(({ entitlements }) =>
      entitlements.flatMap(({ current }) =>
        (current.carryOvers ?? []).map(({ id }) => id),
      ),
    ),
  );
  return shown.map(({ worker, ...entitled }) => {
    const ids = new Set(
      entitled.entitlements.flatMap(({ current }) =>
        (current.carryOvers ?? []).map(({ id }) => id),
      ),
    );
    return {
      id: worker.id,
      name: worker.name,
      country: worker.country,
      accountId: worker.accountId,
      accountName: worker.accountName,
      ...entitled,
      histories: histories.filter(({ carryOverId }) => ids.has(carryOverId)),
    };
  });
}

/** The most Workers the Carry-overs view looks across. */
const carryOverWorkersMost = 1000;

/** What the Carry-overs view shows. */
export interface CarryOversViewData {
  /** A row per Worker and Type with a Carry-over into the Leave year they're in. */
  rows: CarryOverRow[];
  /** Each Leave year ending in the next three months, as the Policy stands. */
  coming: ComingYearEnd[];
}

/**
 * What the Carry-overs view shows for `query` on `today`, across every
 * Worker in use it matches: a row per Worker and Type with a Carry-over
 * into the Leave year they're in, and the Leave years ending in the next
 * three months.
 */
export async function carryOversViewData(
  entitlements: EntitlementsData,
  policies: PoliciesData,
  query: string,
  today: string,
): Promise<CarryOversViewData> {
  const [found, inUse, types] = await Promise.all([
    entitlements.searchWorkers(query, { page: 1, size: carryOverWorkersMost }),
    policies.policiesInUse(),
    policies.listTypes(),
  ]);
  const rows = await entitledRowsOf(
    entitlements,
    { policies: inUse, types },
    found.workers,
    today,
  );
  const sources = rows.map((row) => ({
    ...row,
    worker: {
      id: row.id,
      name: row.name,
      accountId: row.accountId,
      accountName: row.accountName,
      country: row.country,
    },
  }));
  return {
    rows: carryOverRowsOf(sources, today),
    coming: comingYearEndsOf(sources),
  };
}

/**
 * What the Entitlements tab shows for `search` on `today`: page `page` of
 * the Workers in use matching it, each with their Entitlements in the
 * Leave year they're in and the next, Carry-overs and their Lapses
 * included, with the Histories of the Carry-overs into it, and the newest
 * Adjustments, the chosen Worker's alone or else those among the Workers
 * matched.
 */
export async function entitlementsPageData(
  entitlements: EntitlementsData,
  policies: PoliciesData,
  search: EntitlementsSearch,
  today: string,
): Promise<EntitlementsPageData> {
  const [found, inUse, types, made] = await Promise.all([
    entitlements.searchWorkers(search.query, { page: search.page }),
    policies.policiesInUse(),
    policies.listTypes(),
    entitlements.madeAdjustments({
      workerId: search.worker,
      query: search.query,
      limit: search.adjustments,
    }),
  ]);
  const rows = await entitledRowsOf(
    entitlements,
    { policies: inUse, types },
    found.workers,
    today,
  );
  const counting = new Set(
    rows.flatMap((row) => row.entitlements.map(({ type }) => type.id)),
  );
  return {
    types: types
      .filter(({ id }) => counting.has(id))
      .map(({ id, name }) => ({ id, name })),
    rows,
    page: found.page,
    pages: found.pages,
    made,
  };
}

/**
 * The Entitlements, in the Leave year `today` falls in, of each of
 * `workers` under a Policy, from the Policies in use and their
 * `adjustments` and `carryOvers`, and Floating Holidays counted from what
 * `held` holds of them.
 */
export async function entitlementsOfWorkers(
  policies: PoliciesData,
  {
    workers,
    adjustments,
    carryOvers,
    held,
    today,
  }: {
    workers: readonly {
      id: string;
      country: string;
      accountId: string | null;
      accountArchived: boolean;
      startDate: string;
      leavingDate: string | null;
    }[];
    adjustments: readonly (Adjustment & { workerId: string })[];
    carryOvers: readonly (CarryOver & { workerId: string })[];
    held: ReadonlyMap<string, HeldHolidays>;
    today: string;
  },
) {
  const [inUse, types] = await Promise.all([
    policies.policiesInUse(),
    policies.listTypes(),
  ]);
  return new Map(
    workers.map((worker) => [
      worker.id,
      workerEntitlements({
        policies: inUse,
        types,
        worker,
        adjustments: adjustments.filter(
          ({ workerId }) => workerId === worker.id,
        ),
        carryOvers: carryOvers.filter(({ workerId }) => workerId === worker.id),
        holidays: held.get(worker.id),
        today,
      }).entitlements.map(({ type, current }) => ({
        type,
        entitlement: current,
      })),
    ]),
  );
}
