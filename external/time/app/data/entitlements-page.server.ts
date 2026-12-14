import type { Country } from "@poc/ui/lib/countries";

import type { Adjustment } from "../lib/balances.ts";
import type { CarryOver } from "../lib/carry-overs.ts";
import {
  workerEntitlements,
  type WorkerEntitlements,
} from "../lib/entitlements.ts";
import type { Type } from "../lib/policies.ts";
import type { EntitlementsSearch } from "../lib/search.ts";
import type {
  EntitlementsData,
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
 * What the Entitlements tab shows for `search` on `today`: page `page` of
 * the Workers in use matching it, each with their Entitlements in the
 * Leave year they're in and the next, and the newest Adjustments, the
 * chosen Worker's alone or else those among the Workers matched.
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
  const workerIds = found.workers.map(({ id }) => id);
  const [adjustments, carryOvers] = await Promise.all([
    entitlements.adjustmentsOf(workerIds),
    entitlements.carryOversOf(workerIds),
  ]);
  const rows = found.workers.map((worker) => ({
    id: worker.id,
    name: worker.name,
    country: worker.country,
    accountId: worker.accountId,
    accountName: worker.accountName,
    ...workerEntitlements({
      policies: inUse,
      types,
      worker,
      adjustments: adjustments.filter(({ workerId }) => workerId === worker.id),
      carryOvers: carryOvers.filter(({ workerId }) => workerId === worker.id),
      today,
    }),
  }));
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
 * The Entitlements, in the Leave year today falls in, of each of
 * `workers` under a Policy, from the Policies in use and their
 * `adjustments` and `carryOvers`.
 */
export async function entitlementsOfWorkers(
  policies: PoliciesData,
  workers: readonly {
    id: string;
    country: string;
    accountId: string | null;
    accountArchived: boolean;
    startDate: string;
    leavingDate: string | null;
  }[],
  adjustments: readonly (Adjustment & { workerId: string })[],
  carryOvers: readonly (CarryOver & { workerId: string })[],
  today: string,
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
        today,
      }).entitlements.map(({ type, current }) => ({
        type,
        entitlement: current,
      })),
    ]),
  );
}
