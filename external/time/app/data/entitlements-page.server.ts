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
import {
  arrivalEntitlementsOf,
  type ArrivalEntitlement,
} from "../lib/arrivals.ts";
import { addDays, partsOf } from "../lib/days.ts";
import {
  occasionEntitlementsOf,
  type OccasionEntitlement,
} from "../lib/occasion-figures.ts";
import { takingMoreBy } from "../lib/occasions.ts";
import {
  workingCalendarOf,
  type WorkingCalendarInput,
} from "../lib/working-days.ts";
import {
  workerEntitlements,
  type WorkerEntitlements,
} from "../lib/entitlements.ts";
import { effectivePolicy, type PolicyLayer } from "../lib/effective-policy.ts";
import type { HeldHolidays } from "../lib/floating-holidays.ts";
import type { Type } from "../lib/policies.ts";
import {
  type RollingEntitlement,
  rollingEntitlementsOf,
} from "../lib/rolling-entitlement.ts";
import { countsRolling } from "../lib/rolling-periods.ts";
import type { EntitlementsSearch } from "../lib/search.ts";
import type {
  EntitlementsData,
  EntitlementsWorker,
  MadeAdjustment,
} from "./entitlements.server.ts";
import type { PoliciesData } from "./policies-data.ts";

/** A Worker's row in the Entitlements Section. */
export interface EntitlementsRow extends WorkerEntitlements {
  id: string;
  name: string;
  country: Country;
  accountId: string | null;
  accountName: string | null;
  /** The Histories of the Carry-overs into the Leave year they're in. */
  histories: CarryOverHistory[];
  /** Each Type of each of their Arrivals still shown, to adjust. */
  arrivals: (ArrivalEntitlement & { typeName: string })[];
  /** Each of their Occasions with Standing Time off, by date, to adjust. */
  occasions: (OccasionEntitlement & { typeName: string })[];
  /** Each Type of theirs counted per Rolling period, to adjust. */
  rolling: RollingEntitlement[];
  /** Their first and last days employed, which one is dated between. */
  startDate: string;
  leavingDate: string | null;
}

/** What a Worker's Working days are made from, in the calendar `years`. */
export type CalendarInputOf = (
  workerId: string,
  years: readonly number[],
) => Promise<WorkingCalendarInput | undefined>;

/** What the Entitlements Section shows. */
export interface EntitlementsPageData {
  /** The Types that count for any Worker shown, in the Types' order. */
  types: Pick<Type, "id" | "name">[];
  rows: EntitlementsRow[];
  /** Whether any Worker shown has an Arrival to adjust. */
  anyArrivals: boolean;
  /** Whether any Worker shown has an Occasion to adjust. */
  anyOccasions: boolean;
  /** Whether any Type of any Worker shown counts per Rolling period. */
  anyRolling: boolean;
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
): Promise<Omit<EntitlementsRow, "arrivals" | "occasions" | "rolling">[]> {
  const workerIds = workers.map(({ id }) => id);
  // The Leave year today falls in, whenever it starts, is within a year of
  // it, and the next, whose Entitlement pauses and carries days too, ends
  // within two.
  const [from, to] = [addDays(today, -366), addDays(today, 2 * 366)];
  const [
    adjustments,
    carryOvers,
    days,
    protecting,
    pausing,
    goLive,
    held,
    patterns,
  ] = await Promise.all([
    entitlements.adjustmentsOf(workerIds),
    entitlements.carryOversOf(workerIds),
    entitlements.standingDaysOf(workerIds, from, to, today),
    entitlements.protectingDaysOf(workerIds, from, to, today),
    entitlements.standingTimeOffOf(workerIds, from, to),
    entitlements.carryOverGoLive(),
    entitlements.heldHolidaysOf(workerIds),
    entitlements.patternsOf(workerIds),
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
      protectingDays: protecting.filter(
        ({ workerId }) => workerId === worker.id,
      ),
      pausing: pausing.filter(({ workerId }) => workerId === worker.id),
      goLive,
      holidays: held.get(worker.id),
      patterns: patterns.filter(({ workerId }) => workerId === worker.id),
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
      startDate: worker.startDate,
      leavingDate: worker.leavingDate,
      ...entitled,
      histories: histories.filter(({ carryOverId }) => ids.has(carryOverId)),
    };
  });
}

/**
 * Each Type of each Arrival still shown of the Workers with `workerIds`,
 * by Worker, on `today`, with their Working days in every year its leave
 * spans, for its Blocks and the Holidays inside it.
 */
async function arrivalRowsOf(
  entitlements: EntitlementsData,
  calendarInputOf: CalendarInputOf,
  workerIds: readonly string[],
  today: string,
) {
  const arrivals = await entitlements.arrivalsOf(workerIds, today);
  const each = await Promise.all(
    [...arrivals].map(async ([workerId, theirs]) => {
      const shown = theirs.filter(({ shown }) => shown);
      if (shown.length === 0) return [workerId, []] as const;
      const spanned = shown.flatMap(({ types }) =>
        types.flatMap(({ standing }) =>
          standing.flatMap(({ firstDay, lastDay }) => [
            partsOf(firstDay).year,
            partsOf(lastDay).year,
          ]),
        ),
      );
      const years = [];
      for (
        let year = Math.min(partsOf(today).year, ...spanned);
        year <= Math.max(partsOf(today).year, ...spanned);
        year++
      ) {
        years.push(year);
      }
      const input = await calendarInputOf(workerId, years);
      if (!input) return [workerId, []] as const;
      return [
        workerId,
        arrivalEntitlementsOf(shown, workingCalendarOf(input), today),
      ] as const;
    }),
  );
  return new Map<string, ArrivalEntitlement[]>(
    each.map(([workerId, listed]) => [workerId, [...listed]]),
  );
}

/**
 * The Occasions of `workers` to adjust, by Worker, on `today`, each saying
 * so where its Type no longer counts per Occasion.
 */
async function occasionRowsOf(
  entitlements: EntitlementsData,
  {
    policies,
    types,
  }: { policies: readonly PolicyLayer[]; types: readonly Type[] },
  workers: readonly EntitlementsWorker[],
  today: string,
) {
  const workerIds = workers.map(({ id }) => id);
  const [occasions, patterns] = await Promise.all([
    entitlements.occasionsOf(workerIds, today),
    entitlements.patternsOf(workerIds),
  ]);
  return new Map(
    workers.map((worker) => {
      const { id, startDate, accountArchived } = worker;
      const policy = effectivePolicy({
        policies,
        types,
        worker,
        accountArchived,
      });
      return [
        id,
        occasionEntitlementsOf(
          takingMoreBy(occasions.get(id) ?? [], policy.types),
          {
            startDate,
            patterns: patterns.filter(({ workerId }) => workerId === id),
            today,
          },
        ),
      ];
    }),
  );
}

/**
 * Each Type counted per Rolling period of `workers` to adjust, by Worker,
 * on `today`, from their Standing days in every Leave year: nothing is read
 * for one whose Policy counts none so.
 */
async function rollingRowsOf(
  entitlements: EntitlementsData,
  {
    policies,
    types,
  }: { policies: readonly PolicyLayer[]; types: readonly Type[] },
  workers: readonly EntitlementsWorker[],
  today: string,
) {
  const counted = workers.flatMap((worker) => {
    const { id, accountArchived } = worker;
    const policy = effectivePolicy({
      policies,
      types,
      worker,
      accountArchived,
    });
    return countsRolling(policy) ? [{ id, policy }] : [];
  });
  if (counted.length === 0) return new Map<string, RollingEntitlement[]>();
  const workerIds = counted.map(({ id }) => id);
  const [days, adjustments, held] = await Promise.all([
    entitlements.standingDaysOf(workerIds, "0001-01-01", "9999-12-31", today),
    entitlements.rollingAdjustmentsOf(workerIds),
    entitlements.heldHolidaysOf(workerIds),
  ]);
  return new Map(
    counted.map(({ id, policy }) => {
      const calendar = held.get(id);
      return [
        id,
        calendar
          ? rollingEntitlementsOf(policy, {
              days: days.filter(({ workerId }) => workerId === id),
              adjustments: adjustments.filter(
                ({ workerId }) => workerId === id,
              ),
              calendar,
            })
          : [],
      ];
    }),
  );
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
 * What the Entitlements Section shows for `search` on `today`: page `page` of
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
  calendarInputOf: CalendarInputOf,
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
  const [arrivals, occasions, rolling] = await Promise.all([
    arrivalRowsOf(
      entitlements,
      calendarInputOf,
      rows.map(({ id }) => id),
      today,
    ),
    occasionRowsOf(
      entitlements,
      { policies: inUse, types },
      found.workers,
      today,
    ),
    rollingRowsOf(
      entitlements,
      { policies: inUse, types },
      found.workers,
      today,
    ),
  ]);
  const typeNames = new Map(types.map(({ id, name }) => [id, name]));
  const nameOf = (typeId: string) => typeNames.get(typeId) ?? "Time off";
  const listed = rows.map((row) => ({
    ...row,
    arrivals: (arrivals.get(row.id) ?? []).map((arrival) => ({
      ...arrival,
      typeName: nameOf(arrival.typeId),
    })),
    occasions: (occasions.get(row.id) ?? []).map((occasion) => ({
      ...occasion,
      typeName: nameOf(occasion.typeId),
    })),
    rolling: rolling.get(row.id) ?? [],
  }));
  return {
    types: types
      .filter(({ id }) => counting.has(id))
      .map(({ id, name }) => ({ id, name })),
    rows: listed,
    anyArrivals: listed.some((row) => row.arrivals.length > 0),
    anyOccasions: listed.some((row) => row.occasions.length > 0),
    anyRolling: listed.some((row) => row.rolling.length > 0),
    page: found.page,
    pages: found.pages,
    made,
  };
}

/** What a Policy's page lists of a Worker, of what `workerEntitlements` gives. */
const underPolicyOf = (input: Parameters<typeof workerEntitlements>[0]) => {
  const { current: leaveYear, entitlements } = workerEntitlements(input);
  return {
    leaveYear,
    entitlements: entitlements.map(({ type, unit, current, noneYet }) => ({
      type,
      unit,
      entitlement: current,
      ...(noneYet && { noneYet }),
    })),
  };
};

/**
 * The Leave year `today` falls in, and the Entitlements in it, of each of
 * `workers` under a Policy, from the Policies in use and their
 * `adjustments` and `carryOvers`, and Floating Holidays counted from what
 * `held` holds of them, with their Working patterns.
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
      serviceDate: string | null;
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
      underPolicyOf({
        policies: inUse,
        types,
        worker,
        adjustments: adjustments.filter(
          ({ workerId }) => workerId === worker.id,
        ),
        carryOvers: carryOvers.filter(({ workerId }) => workerId === worker.id),
        holidays: held.get(worker.id),
        // Amounts in the other unit convert at their average working day.
        patterns: held.get(worker.id)?.patterns,
        today,
      }),
    ]),
  );
}
