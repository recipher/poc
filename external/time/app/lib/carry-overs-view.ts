/**
 * The Entitlements tab's Carry-overs view (ADR 0073): a row per Worker and
 * Type with a Carry-over into the Leave year they're in, the filters that
 * narrow them, and the Leave years ending in the next three months, as
 * the Policy stands. Pure and client-safe.
 */
import { offsetOf, pagesOf, pageSize, shownPage } from "@poc/db/paging";
import type { Country } from "@poc/ui/lib/countries";

import type { Adjustment } from "./balances.ts";
import {
  unusedExpiring,
  type CarriedUse,
  type CarryOver,
  type YearEnd,
} from "./carry-overs.ts";
import {
  carryOverFixesOf,
  type CarryOverFix,
  type CarryOverHistory,
  carryOverStatusOf,
  missedOf,
  sameRule,
} from "./carry-overs-explained.ts";
import type { TypeEntitlement, WorkerEntitlements } from "./entitlements.ts";
import type { LeaveYearBounds } from "./leave-year.ts";

/** A Worker as the Carry-overs view names them, with their Account and Country. */
export interface CarryOverWorker {
  id: string;
  name: string;
  accountId: string | null;
  accountName: string | null;
  country: Country;
}

/** A Worker's Entitlements, and the Histories of the Carry-overs into them. */
export interface CarryOverSource extends WorkerEntitlements {
  worker: CarryOverWorker;
  histories: CarryOverHistory[];
}

/**
 * A row of the Carry-overs view: one Worker's Carry-over of one Type into
 * the Leave year they're in, how it's used, its History, whether today's
 * Policy has changed since it was fixed, the Adjustments of that year
 * made since, whether it wants a look, and the fix the dialog fills in.
 */
export interface CarryOverRow {
  worker: CarryOverWorker;
  entitlement: TypeEntitlement;
  /** The Leave year the Worker is in, and the next. */
  current: LeaveYearBounds;
  next: LeaveYearBounds;
  /** The Histories of all the Worker's Carry-overs into it, for the dialog. */
  histories: CarryOverHistory[];
  carryOver: CarryOver;
  use?: CarriedUse;
  history?: CarryOverHistory;
  policyChanged: boolean;
  adjustedSince: Adjustment[];
  /** Some days carried are unused near their expiry date: about to lapse. */
  expiring: boolean;
  /** Days lapsed, or `expiring`. */
  wantsLook: boolean;
  fix?: CarryOverFix;
}

/**
 * A row per Worker and Type of `sources` with a Carry-over into the Leave
 * year they're in (the last, where a changed Leave year has more), on
 * `today`, in `sources`' order and each Worker's Types' order.
 */
export function carryOverRowsOf(
  sources: readonly CarryOverSource[],
  today: string,
): CarryOverRow[] {
  return sources.flatMap(({ worker, entitlements, histories, current, next }) =>
    entitlements.flatMap((entitlement) => {
      const { carryOvers = [], uses, adjustments = [] } = entitlement.current;
      const index = carryOvers.length - 1;
      if (index < 0) return [];
      const carryOver = carryOvers[index]!;
      const use = uses?.[index];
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
          ...(history ? { history } : {}),
          policyChanged: !sameRule(carryOver.rule, entitlement.rule),
          adjustedSince: adjustments.filter(
            ({ madeAt }) => !history || madeAt > history.madeAt,
          ),
          expiring: unusedExpiring(use, today),
          wantsLook: carryOverStatusOf(carryOver, use, today)?.amber ?? false,
          fix: carryOverFixesOf(carryOver, use)[0],
        },
      ];
    }),
  );
}

/** The filters that narrow the Carry-overs view, in the order it shows them. */
export const carryOverFilters = [
  {
    key: "capped",
    name: "Didn’t all carry",
    test: ({ carryOver }: CarryOverRow) => missedOf(carryOver).cappedOff > 0,
  },
  {
    key: "unused",
    name: "Unused expiring",
    test: ({ expiring }: CarryOverRow) => expiring,
  },
  {
    key: "lapsed",
    name: "Lapsed",
    test: ({ use }: CarryOverRow) => (use?.lapse ?? 0) > 0,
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
    test: ({ adjustedSince }: CarryOverRow) => adjustedSince.length > 0,
  },
] as const;

/** A filter of the Carry-overs view, by its key. */
export type CarryOverFilter = (typeof carryOverFilters)[number]["key"];

/** Whether `value` is a filter's key. */
export const isCarryOverFilter = (value: unknown): value is CarryOverFilter =>
  carryOverFilters.some(({ key }) => key === value);

/** A page of the Carry-overs view's rows. */
export interface CarryOverPage {
  rows: CarryOverRow[];
  page: number;
  pages: number;
}

/**
 * Page `page` (the last, if past it) of `rows`, `size` Workers to a page
 * as the Entitlements view has, each Worker's rows together on one page.
 */
export function carryOverPageOf(
  rows: readonly CarryOverRow[],
  page: number,
  size = pageSize,
): CarryOverPage {
  const workerIds = [...new Set(rows.map(({ worker }) => worker.id))];
  const pages = pagesOf(workerIds.length, size);
  const shown = shownPage(page, pages);
  const offset = offsetOf(shown, size);
  const onPage = new Set(workerIds.slice(offset, offset + size));
  return {
    rows: rows.filter(({ worker }) => onPage.has(worker.id)),
    page: shown,
    pages,
  };
}

/** A Leave year ending in the next three months: one Worker's, of one Type. */
export interface ComingYearEnd {
  worker: CarryOverWorker;
  type: TypeEntitlement["type"];
  forecast: YearEnd;
}

/**
 * Of `sources`, each Worker and Type whose Leave year ends in the next
 * three months with something left or over, and what its end would carry
 * over and lapse as the Policy stands, soonest first, then in `sources`'
 * order.
 */
export function comingYearEndsOf(
  sources: readonly CarryOverSource[],
): ComingYearEnd[] {
  return sources
    .flatMap(({ worker, entitlements }) =>
      entitlements.flatMap(({ type, forecast }) =>
        forecast && forecast.left !== 0 ? [{ worker, type, forecast }] : [],
      ),
    )
    .sort((a, b) =>
      a.forecast.lastDay < b.forecast.lastDay
        ? -1
        : a.forecast.lastDay > b.forecast.lastDay
          ? 1
          : 0,
    );
}
