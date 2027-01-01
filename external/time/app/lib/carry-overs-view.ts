/**
 * The Entitlements Section's Carry-overs view (ADR 0073): a row per Worker and
 * Type with a Carry-over into the Leave year they're in, the filters that
 * narrow them, and the Leave years ending in the next three months, as
 * the Policy stands. Pure and client-safe.
 */
import { pageSize } from "@poc/db/paging";
import type { Country } from "@poc/ui/lib/countries";
import type { Filter } from "@poc/ui/patterns/filters";

import type { Adjustment } from "./balances.ts";
import {
  unusedExpiring,
  type CarriedUse,
  type CarryOver,
  type CarryOverExtension,
  type YearEnd,
} from "./carry-overs.ts";
import {
  carryOverFixesOf,
  type CarryOverFix,
  type CarryOverHistory,
  carryOverStatusOf,
  type EmployedDates,
  missedOf,
  policyChangedText,
} from "./carry-overs-explained.ts";
import type { TypeEntitlement, WorkerEntitlements } from "./entitlements.ts";
import type { LeaveYearBounds } from "./leave-year.ts";
import { pageOfItems } from "./paging.ts";

export interface CarryOverWorker extends EmployedDates {
  id: string;
  name: string;
  accountId: string | null;
  accountName: string | null;
  country: Country;
}

export interface CarryOverSource extends WorkerEntitlements {
  worker: CarryOverWorker;
  histories: CarryOverHistory[];
}

export interface CarryOverRow {
  worker: CarryOverWorker;
  entitlement: TypeEntitlement;
  current: LeaveYearBounds;
  next: LeaveYearBounds;
  histories: CarryOverHistory[];
  carryOver: CarryOver;
  use?: CarriedUse;
  partUses: CarriedUse[];
  history?: CarryOverHistory;
  policyChanged?: string;
  adjustedSince: Adjustment[];
  /** The extensions of its parts' use-by dates made since (ADR 0088). */
  extendedSince: CarryOverExtension[];
  expiring: boolean;
  lapse: number;
  wantsLook: boolean;
  looks: { ordinary: boolean; parts: boolean[] };
  fix?: CarryOverFix;
}

export function carryOverRowsOf(
  sources: readonly CarryOverSource[],
  today: string,
): CarryOverRow[] {
  return sources.flatMap(({ worker, entitlements, histories, current, next }) =>
    entitlements.flatMap((entitlement) => {
      const {
        carryOvers = [],
        uses,
        partUses,
        adjustments = [],
      } = entitlement.current;
      const index = carryOvers.length - 1;
      if (index < 0) return [];
      const carryOver = carryOvers[index]!;
      const use = uses?.[index];
      // Each part's use, worked out with the ordinary days' where there
      // are parts, otherwise as it was fixed, none used.
      const parts = (carryOver.parts ?? []).map(
        (part, partIndex): CarriedUse =>
          partUses?.[index]?.[partIndex] ?? {
            expiryDate: part.useBy,
            used: 0,
            unused: part.days,
            expired: false,
            lapse: 0,
          },
      );
      const expiring =
        unusedExpiring(use, today) ||
        parts.some((part) => unusedExpiring(part, today));
      const lapse =
        (use?.lapse ?? 0) +
        parts.reduce((total, part) => total + part.lapse, 0);
      const looks = {
        ordinary:
          carryOverStatusOf(carryOver, worker, use, today)?.amber ?? false,
        parts: parts.map(
          (part) => part.lapse > 0 || unusedExpiring(part, today),
        ),
      };
      // A cut-down year's went by no Policy's Tiers (ADR 0106).
      const policyChanged = carryOver.cutFrom
        ? undefined
        : policyChangedText(carryOver.rule, entitlement.rule);
      const history = histories.find(
        ({ carryOverId }) => carryOverId === carryOver.id,
      );
      return [
        {
          worker,
          entitlement,
          current,
          next,
          histories,
          carryOver,
          ...(use ? { use } : {}),
          partUses: parts,
          ...(history ? { history } : {}),
          ...(policyChanged ? { policyChanged } : {}),
          adjustedSince: adjustments.filter(
            ({ madeAt }) => !history || madeAt > history.madeAt,
          ),
          extendedSince: [...(carryOver.extensions ?? [])],
          expiring,
          lapse,
          wantsLook: looks.ordinary || looks.parts.some(Boolean),
          looks,
          fix: carryOverFixesOf(carryOver, worker, use, parts)[0],
        },
      ];
    }),
  );
}

export const carryOverFilters = [
  {
    key: "capped",
    name: "Didn’t all carry",
    test: ({ worker, carryOver }: CarryOverRow) => {
      const { cappedOff, notCarried } = missedOf(carryOver, worker);
      return cappedOff > 0 || (notCarried > 0 && carryOver.leftOver > 0);
    },
  },
  {
    key: "unused",
    name: "Unused expiring",
    test: ({ expiring }: CarryOverRow) => expiring,
  },
  {
    key: "lapsed",
    name: "Lapsed",
    test: ({ lapse }: CarryOverRow) => lapse > 0,
  },
  {
    key: "over",
    name: "Over",
    test: ({ carryOver }: CarryOverRow) => carryOver.leftOver < 0,
  },
  {
    key: "fixed-again",
    name: "Fixed again",
    test: ({ history }: CarryOverRow) => (history?.fixings.length ?? 0) > 0,
  },
  {
    key: "adjusted",
    name: "Adjusted since",
    test: ({ adjustedSince, extendedSince }: CarryOverRow) =>
      adjustedSince.length + extendedSince.length > 0,
  },
  {
    key: "protected",
    name: "Protected",
    // Protected days alone: not a second Tier's, nor days carried passing
    // through (ADR 0088).
    test: ({ carryOver }: CarryOverRow) =>
      (carryOver.parts ?? []).some(
        ({ protectorTypeId, days }) => protectorTypeId !== null && days > 0,
      ),
  },
] as const;

export type CarryOverFilter = (typeof carryOverFilters)[number]["key"];

/** The view's one filter, each choice with how many of `rows` it leaves. */
export const carryOverFiltersOf = (rows: readonly CarryOverRow[]) =>
  [
    {
      kind: "select",
      name: "filter",
      label: "Show",
      all: "All Carry-overs",
      options: carryOverFilters.map(({ key, name, test }) => ({
        value: key,
        label: `${name} (${rows.filter(test).length})`,
      })),
    },
  ] as const satisfies readonly Filter[];

export const isCarryOverFilter = (value: unknown): value is CarryOverFilter =>
  carryOverFilters.some(({ key }) => key === value);

export interface CarryOverPage<Row = CarryOverRow> {
  rows: Row[];
  page: number;
  pages: number;
  size: number;
  /** How many Workers the rows are of, on every page together. */
  total: number;
}

export function carryOverPageOf<Row extends { worker: { id: string } }>(
  rows: readonly Row[],
  page: number,
  size = pageSize,
): CarryOverPage<Row> {
  const workerIds = [...new Set(rows.map(({ worker }) => worker.id))];
  const shown = pageOfItems(workerIds, page, size);
  const onPage = new Set(shown.items);
  return {
    rows: rows.filter(({ worker }) => onPage.has(worker.id)),
    page: shown.page,
    pages: shown.pages,
    size: shown.size,
    total: shown.total,
  };
}

export interface ComingYearEnd {
  worker: CarryOverWorker;
  type: TypeEntitlement["type"];
  /** What its figures are in: days, or in hours, minutes. */
  unit: TypeEntitlement["unit"];
  forecast: YearEnd;
}

export function comingYearEndsOf(
  sources: readonly CarryOverSource[],
): ComingYearEnd[] {
  const byDay = (a: ComingYearEnd, b: ComingYearEnd) =>
    a.forecast.lastDay < b.forecast.lastDay
      ? -1
      : a.forecast.lastDay > b.forecast.lastDay
        ? 1
        : 0;
  return sources
    .map(({ worker, entitlements }) =>
      entitlements
        .flatMap(({ type, unit, forecast }) =>
          forecast && forecast.left !== 0
            ? [{ worker, type, unit, forecast }]
            : [],
        )
        .sort(byDay),
    )
    .filter((ends) => ends.length > 0)
    .sort((a, b) => byDay(a[0]!, b[0]!))
    .flat();
}
