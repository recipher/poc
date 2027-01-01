import type { Country } from "@poc/ui/lib/countries";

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
import { partsOf, beginning, endless } from "../lib/days.ts";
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
  thisYearAndNext,
  workerEntitlements,
  type WorkerEntitlements,
} from "../lib/entitlements.ts";
import type { Type } from "../lib/policies.ts";
import {
  type RollingEntitlement,
  rollingEntitlementsOf,
} from "../lib/rolling-entitlement.ts";
import { countsRolling } from "../lib/rolling-periods.ts";
import { listedAtFirst, type EntitlementsSearch } from "../lib/search.ts";
import type { WorkerLeaveYears } from "../lib/leave-year.ts";
import type { ListedYearlyAddition } from "../lib/yearly-additions.ts";
import type {
  EntitlementsData,
  EntitlementsWorker,
  MadeAdjustment,
} from "./entitlements.server.ts";
import type { WorkerFigures } from "./leave-year-figures.server.ts";
import type { PoliciesData } from "./policies-data.ts";

export interface EntitlementsRow extends WorkerEntitlements {
  id: string;
  name: string;
  country: Country;
  accountId: string | null;
  accountName: string | null;
  histories: CarryOverHistory[];
  arrivals: (ArrivalEntitlement & { typeName: string })[];
  occasions: (OccasionEntitlement & { typeName: string })[];
  rolling: RollingEntitlement[];
  startDate: string;
  leavingDate: string | null;
  leaveYears: WorkerLeaveYears;
}

export type CalendarInputOf = (
  workerId: string,
  years: readonly number[],
) => Promise<WorkingCalendarInput | undefined>;

export interface EntitlementsPageData {
  types: Pick<Type, "id" | "name">[];
  rows: EntitlementsRow[];
  anyArrivals: boolean;
  anyOccasions: boolean;
  anyRolling: boolean;
  page: number;
  pages: number;
  size: number;
  total: number;
  made: { adjustments: MadeAdjustment[]; more: boolean };
  yearly: { additions: ListedYearlyAddition[]; more: boolean };
}

type Figures = ReadonlyMap<string, WorkerFigures>;

const figuresOf = (
  entitlements: EntitlementsData,
  workers: readonly EntitlementsWorker[],
  today: string,
): Promise<Figures> =>
  entitlements.leaveYearFigures(
    workers.map(({ id }) => id),
    { today, years: thisYearAndNext(today) },
  );

async function entitledRowsOf(
  entitlements: EntitlementsData,
  { types, figures }: { types: readonly Type[]; figures: Figures },
  workers: readonly EntitlementsWorker[],
  today: string,
): Promise<Omit<EntitlementsRow, "arrivals" | "occasions" | "rolling">[]> {
  const goLive = await entitlements.carryOverGoLive();
  const shown = workers.flatMap((worker) => {
    const theirs = figures.get(worker.id);
    return theirs
      ? [
          {
            worker,
            leaveYears: theirs.leaveYears,
            ...workerEntitlements(theirs, { types, goLive, today }),
          },
        ]
      : [];
  });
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

async function occasionRowsOf(
  entitlements: EntitlementsData,
  figures: Figures,
  today: string,
) {
  const occasions = await entitlements.occasionsOf([...figures.keys()], today);
  return new Map(
    [...figures].map(([id, { worker, policy, holidays }]) => [
      id,
      occasionEntitlementsOf(
        takingMoreBy(occasions.get(id) ?? [], policy.types),
        {
          startDate: worker.startDate,
          patterns: holidays.patterns ?? [],
          today,
        },
      ),
    ]),
  );
}

async function rollingRowsOf(
  entitlements: EntitlementsData,
  figures: Figures,
  today: string,
) {
  const counted = [...figures].filter(([, { policy }]) =>
    countsRolling(policy),
  );
  if (counted.length === 0) return new Map<string, RollingEntitlement[]>();
  const workerIds = counted.map(([id]) => id);
  const [days, adjustments] = await Promise.all([
    entitlements.standingDaysOf(workerIds, beginning, endless, today),
    entitlements.rollingAdjustmentsOf(workerIds),
  ]);
  return new Map(
    counted.map(([id, { policy, holidays }]) => [
      id,
      rollingEntitlementsOf(policy, {
        days: days.filter(({ workerId }) => workerId === id),
        adjustments: adjustments.filter(({ workerId }) => workerId === id),
        calendar: holidays,
      }),
    ]),
  );
}

const carryOverWorkersMost = 1000;

export interface CarryOversViewData {
  rows: CarryOverRow[];
  coming: ComingYearEnd[];
}

export async function carryOversViewData(
  entitlements: EntitlementsData,
  policies: PoliciesData,
  query: string,
  today: string,
): Promise<CarryOversViewData> {
  const [found, types] = await Promise.all([
    entitlements.searchWorkers(query, { page: 1, size: carryOverWorkersMost }),
    policies.listTypes(),
  ]);
  const rows = await entitledRowsOf(
    entitlements,
    { types, figures: await figuresOf(entitlements, found.workers, today) },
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
      startDate: row.startDate,
      leavingDate: row.leavingDate,
    },
  }));
  return {
    rows: carryOverRowsOf(sources, today),
    coming: comingYearEndsOf(sources),
  };
}

export async function entitlementsPageData(
  entitlements: EntitlementsData,
  policies: PoliciesData,
  search: EntitlementsSearch,
  today: string,
  calendarInputOf: CalendarInputOf,
): Promise<EntitlementsPageData> {
  const [found, types, made, yearly] = await Promise.all([
    entitlements.searchWorkers(search.query, { page: search.page }),
    policies.listTypes(),
    entitlements.madeAdjustments({
      workerId: search.worker,
      query: search.query,
      limit: search.adjustments,
    }),
    entitlements.madeYearlyAdditions(
      {
        workerId: search.worker,
        query: search.query,
        limit: search.additions ?? listedAtFirst,
      },
      today,
    ),
  ]);
  const figures = await figuresOf(entitlements, found.workers, today);
  const rows = await entitledRowsOf(
    entitlements,
    { types, figures },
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
    occasionRowsOf(entitlements, figures, today),
    rollingRowsOf(entitlements, figures, today),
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
    size: found.size,
    total: found.total,
    made,
    yearly,
  };
}
