/**
 * The Entitlements Section's Carry-overs view (ADR 0073): a row per Worker and
 * Type with a Carry-over into the Leave year they're in, the filters that
 * narrow them, and the Leave years ending in the next three months, as
 * the Policy stands. Pure and client-safe.
 */
import { pageSize } from "@poc/db/paging";
import type { Country } from "@poc/ui/lib/countries";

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
  missedOf,
  policyChangedText,
} from "./carry-overs-explained.ts";
import type { TypeEntitlement, WorkerEntitlements } from "./entitlements.ts";
import type { LeaveYearBounds } from "./leave-year.ts";
import { pageOfItems } from "./paging.ts";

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
 * the Leave year they're in, how it and each part of its Protected days
 * are used, its History, whether today's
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
  /** How each part of its Protected days is used, in their order. */
  partUses: CarriedUse[];
  history?: CarryOverHistory;
  /** What's changed of the rule in today's Policy since it was fixed, if anything. */
  policyChanged?: string;
  adjustedSince: Adjustment[];
  /** The extensions of its parts' use-by dates made since (ADR 0088). */
  extendedSince: CarryOverExtension[];
  /**
   * Some days carried, or of a part of its Protected days, are unused
   * near their date: about to lapse.
   */
  expiring: boolean;
  /** The days lapsed, its Protected days' included. */
  lapse: number;
  /** Days lapsed, or `expiring`. */
  wantsLook: boolean;
  /** Whether the days carried by the ordinary rule want a look, and each part. */
  looks: { ordinary: boolean; parts: boolean[] };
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
        ordinary: carryOverStatusOf(carryOver, use, today)?.amber ?? false,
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
          fix: carryOverFixesOf(carryOver, use, parts)[0],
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

/** A filter of the Carry-overs view, by its key. */
export type CarryOverFilter = (typeof carryOverFilters)[number]["key"];

/** Whether `value` is a filter's key. */
export const isCarryOverFilter = (value: unknown): value is CarryOverFilter =>
  carryOverFilters.some(({ key }) => key === value);

/** A page of the Carry-overs view's rows, or of the Leave years ending. */
export interface CarryOverPage<Row = CarryOverRow> {
  rows: Row[];
  page: number;
  pages: number;
}

/**
 * Page `page` (the last, if past it) of `rows`, `size` Workers to a page
 * as the Entitlements view has, each Worker's rows together on one page.
 */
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
  };
}

/** A Leave year ending in the next three months: one Worker's, of one Type. */
export interface ComingYearEnd {
  worker: CarryOverWorker;
  type: TypeEntitlement["type"];
  /** What its figures are in: days, or in hours, minutes. */
  unit: TypeEntitlement["unit"];
  forecast: YearEnd;
}

/**
 * Of `sources`, each Worker and Type whose Leave year ends in the next
 * three months with something left or over, and what its end would carry
 * over and lapse as the Policy stands: each Worker's together, soonest
 * first, the Worker whose soonest ends first first, then in
 * `sources`' order.
 */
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
