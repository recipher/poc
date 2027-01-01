import { contains, newId, SYSTEM, type Author, type Result } from "@poc/db";
import { offsetOf, pagesOf, pageSize, shownPage } from "@poc/db/paging";
import type { TimeEvent } from "@poc/events";
import { type Publisher, writeThenDrain } from "@poc/events/server";
import { countries, countryName, type Country } from "@poc/ui/lib/countries";
import { sql, type Kysely, type SelectQueryBuilder } from "kysely";
import { createContext } from "react-router";

import type { DB } from "../../db/types.ts";
import type { Adjustment, StandingDay } from "../lib/balances.ts";
import { carryOverRecord } from "../lib/carry-overs.ts";
import type { CarryOverHistory } from "../lib/carry-overs-explained.ts";
import { dayCountColumns } from "../lib/day-counts.ts";
import { countsPerLeaveYearIn, stackOf } from "../lib/effective-policy.ts";
import {
  leaveYearAfter,
  leaveYearHolding,
  yearHoldingIn,
} from "../lib/leave-year.ts";
import { isLeaveYearUnit } from "../lib/policies.ts";
import { ulid } from "../lib/ulid.ts";
import {
  type ArrivalAdjustment,
  type ArrivalKind,
  arrivalText,
} from "../lib/arrivals.ts";
import type {
  OccasionAdjustment,
  OccasionShown,
  WhatFor,
} from "../lib/occasions.ts";
import type { RollingAdjustment } from "../lib/rolling-adjustments.ts";
import {
  type ListedYearlyAddition,
  notCountingIn,
} from "../lib/yearly-additions.ts";
import type {
  ArrivalUnit,
  LeaveYearUnit,
  OccasionUnit,
} from "../lib/policies.ts";
import { heldInMinutes, partsOfOne } from "../lib/unit-facts.ts";
import {
  type Arrival,
  arrivalAdjustmentColumns,
  arrivalAdjustmentOf,
  lockedArrival,
  readArrivals,
} from "./arrivals.server.ts";
import {
  extendCarryOver,
  type NewExtension,
} from "./carry-over-extensions.server.ts";
import { adjustmentColumns, adjustmentOf } from "./held-adjustments.server.ts";
import {
  type FiguresAsked,
  leaveYearFigures,
  type WorkerFigures,
} from "./leave-year-figures.server.ts";
import {
  addOccasionAdjustment,
  type AddOccasionAdjustmentResult,
  madeOccasionAdjustments,
  type NewOccasionAdjustment,
} from "./occasion-adjustments.server.ts";
import { createPoliciesData } from "./policies.server.ts";
import {
  addRollingAdjustment,
  type AddRollingAdjustmentResult,
  type MadeRollingAdjustment,
  madeRollingAdjustments,
  type NewRollingAdjustment,
  readRollingAdjustments,
} from "./rolling-adjustments.server.ts";
import { policyWorkerColumns } from "./effective-policies.server.ts";
import {
  changeYearlyAddition,
  type ChangeYearlyAdditionResult,
  previewStoppingYearlyAddition,
  previewYearlyAdditionChange,
  type PreviewYearlyAdditionChangeResult,
  type ReadYearlyAddition,
  stopYearlyAddition,
  type YearlyAdditionChange,
  yearlyAdditionHistory,
} from "./changing-yearly-additions.server.ts";
import {
  addYearlyAddition,
  type AddYearlyAdditionResult,
  type NewYearlyAddition,
  previewYearlyAddition,
  type PreviewYearlyAdditionResult,
} from "./making-yearly-additions.server.ts";
import { createTimeOffReads } from "./time-off-reads.server.ts";
import {
  isYearClosed,
  lockedTypePerLeaveYear,
} from "./types-per-leave-year.server.ts";
import { yearlyAdditionOf } from "./yearly-additions.server.ts";

export interface NewAdjustment {
  workerId: string;
  typeId: string;
  unit?: Exclude<LeaveYearUnit, "hours">;
  /**
   * Signed days, never 0, in halves for a Type counted in days or whole for
   * one in calendar days.
   */
  days?: number;
  /** Signed whole minutes, never 0, for a Type counted in hours. */
  minutes?: number;
  reason: string;
  leaveYear: "this" | "next";
}

export type AddAdjustmentResult = Result<
  Adjustment & { workerId: string; madeBy: Author },
  | "notHalves"
  | "notWholeDays"
  | "notWholeMinutes"
  | "wrongUnit"
  | "noReason"
  | "workerNotFound"
  | "typeNotCounted"
  | "yearClosed"
>;

export interface NewArrivalAdjustment {
  workerId: string;
  arrivalId: string;
  typeId: string;
  /**
   * Signed days added to the Allowance, in the unit the Arrival fixed:
   * whole calendar days for weeks, halves of Working days for days, whole
   * minutes for hours.
   * Nothing, or 0, for none.
   */
  amount: number | null;
  extension: number | null;
  reason: string;
}

export type AddArrivalAdjustmentResult = Result<
  ArrivalAdjustment,
  | "nothing"
  | "notWhole"
  | "noReason"
  | "noLimit"
  | "workerNotFound"
  | "arrivalNotFound"
  | "beforePolicyClose"
>;

export interface EntitlementsWorker {
  id: string;
  name: string;
  country: Country;
  accountId: string | null;
  accountName: string | null;
  startDate: string;
  leavingDate: string | null;
}

export type MadeAdjustment = { workerName: string; typeName: string } & (
  | (Adjustment & {
      workerId: string;
      counts: boolean;
    })
  | (ArrivalAdjustment & {
      workerId: string;
      arrival: string;
      unit: ArrivalUnit;
    })
  | (OccasionAdjustment & {
      workerId: string;
      occasion: WhatFor;
      unit: OccasionUnit;
    })
  | MadeRollingAdjustment
);

export interface EntitlementsData {
  searchWorkers(
    query: string,
    options: { page: number; size?: number },
  ): Promise<{
    workers: EntitlementsWorker[];
    page: number;
    pages: number;
    size: number;
    total: number;
  }>;
  leaveYearFigures(
    workerIds: readonly string[],
    asked: FiguresAsked,
  ): Promise<Map<string, WorkerFigures>>;
  carryOverHistories(ids: readonly string[]): Promise<CarryOverHistory[]>;
  carryOverGoLive(): Promise<string>;
  standingDaysOf(
    workerIds: readonly string[],
    from: string,
    to: string,
    today: string,
  ): Promise<(StandingDay & { workerId: string })[]>;
  madeAdjustments(options: {
    workerId?: string;
    query?: string;
    limit: number;
  }): Promise<{ adjustments: MadeAdjustment[]; more: boolean }>;
  addAdjustment(
    input: NewAdjustment,
    today: string,
  ): Promise<AddAdjustmentResult>;
  arrivalsOf(
    workerIds: readonly string[],
    today: string,
  ): Promise<Map<string, Arrival[]>>;
  addArrivalAdjustment(
    input: NewArrivalAdjustment,
  ): Promise<AddArrivalAdjustmentResult>;
  occasionsOf(
    workerIds: readonly string[],
    today: string,
  ): Promise<Map<string, OccasionShown[]>>;
  addOccasionAdjustment(
    input: NewOccasionAdjustment,
  ): Promise<AddOccasionAdjustmentResult>;
  rollingAdjustmentsOf(
    workerIds: readonly string[],
  ): Promise<(RollingAdjustment & { workerId: string })[]>;
  addRollingAdjustment(
    input: NewRollingAdjustment,
  ): Promise<AddRollingAdjustmentResult>;
  extendCarryOver(input: NewExtension): ReturnType<typeof extendCarryOver>;
  madeYearlyAdditions(
    options: { workerId?: string | undefined; query?: string; limit: number },
    today: string,
  ): Promise<{ additions: ListedYearlyAddition[]; more: boolean }>;
  addYearlyAddition(
    input: NewYearlyAddition,
    today: string,
  ): Promise<AddYearlyAdditionResult>;
  previewYearlyAddition(
    input: Omit<NewYearlyAddition, "reason">,
    today: string,
  ): Promise<PreviewYearlyAdditionResult>;
  changeYearlyAddition(
    input: YearlyAdditionChange,
    today: string,
  ): Promise<ChangeYearlyAdditionResult>;
  previewYearlyAdditionChange(
    input: Omit<YearlyAdditionChange, "reason">,
    today: string,
  ): Promise<PreviewYearlyAdditionChangeResult>;
  stopYearlyAddition(
    asked: ReadYearlyAddition,
    today: string,
  ): Promise<ChangeYearlyAdditionResult>;
  previewStoppingYearlyAddition(
    asked: ReadYearlyAddition,
    today: string,
  ): Promise<PreviewYearlyAdditionChangeResult>;
  yearlyAdditionHistory(
    id: string,
    page?: number,
  ): ReturnType<typeof yearlyAdditionHistory>;
}

export const entitlementsDataContext = createContext<EntitlementsData>();

function countriesMatching(query: string): Country[] {
  const needle = query.trim().toLowerCase();
  if (needle === "") return [];
  return countries.filter((country) =>
    countryName(country).toLowerCase().includes(needle),
  );
}

/**
 * Time's Entitlements Section on `db`, its Adjustments made as `author`.
 * `publisher` is never used: Adjustments are never announced.
 */
export function createEntitlementsData(
  db: Kysely<DB>,
  author: Author,
  publisher: Publisher<TimeEvent>,
): EntitlementsData {
  const policies = createPoliciesData(db, author, publisher);

  function matching<O>(
    qb: SelectQueryBuilder<
      DB & { accountCopies: DB["accountCopies"] },
      "workerCopies" | "accountCopies",
      O
    >,
    query: string,
  ) {
    const pattern = contains(query);
    const inCountries = countriesMatching(query);
    return qb
      .where("workerCopies.archived", "=", false)
      .$if(pattern !== undefined, (qb) =>
        qb.where((eb) =>
          eb.or([
            eb("workerCopies.name", "ilike", pattern!),
            eb("accountCopies.name", "ilike", pattern!),
            ...(inCountries.length > 0
              ? [eb("workerCopies.country", "in", inCountries)]
              : []),
          ]),
        ),
      );
  }

  return {
    async searchWorkers(query, { page, size = pageSize }) {
      const found = matching(
        db
          .selectFrom("workerCopies")
          .leftJoin(
            "accountCopies",
            "accountCopies.id",
            "workerCopies.accountId",
          ),
        query,
      );
      const { count } = await found
        .select((eb) => eb.fn.countAll<string>().as("count"))
        .executeTakeFirstOrThrow();
      const total = Number(count);
      const pages = pagesOf(total, size);
      const shown = shownPage(page, pages);
      const workers = await found
        .select([
          "workerCopies.id",
          "workerCopies.name",
          "workerCopies.country",
          "workerCopies.accountId",
          "workerCopies.startDate",
          "workerCopies.leavingDate",
          "accountCopies.name as accountName",
        ])
        .orderBy(sql`lower(worker_copies.name)`)
        .orderBy("workerCopies.id")
        .limit(size)
        .offset(offsetOf(shown, size))
        .execute();
      return {
        workers: workers.map((worker) => ({
          id: worker.id,
          name: worker.name,
          country: worker.country,
          accountId: worker.accountId,
          accountName: worker.accountName,
          startDate: worker.startDate,
          leavingDate: worker.leavingDate,
        })),
        page: shown,
        pages,
        size,
        total,
      };
    },

    leaveYearFigures(workerIds, asked) {
      return leaveYearFigures(db, workerIds, asked);
    },

    async carryOverHistories(ids) {
      if (ids.length === 0) return [];
      const [made, fixings] = await Promise.all([
        db
          .selectFrom("carryOvers")
          .select(["id", "madeAt", "yearFirstDay", "yearLastDay"])
          .where("id", "=", sql<string>`any(${[...ids]}::text[])`)
          .execute(),
        db
          .selectFrom("history")
          .select(["recordId", "at", "reason", "before", "after"])
          .where("recordKind", "=", carryOverRecord)
          .where("kind", "=", "edited")
          // System's fixings again, not an Administrator's extensions.
          .where(sql<string>`author ->> 'id'`, "=", SYSTEM.id)
          .where("recordId", "=", sql<string>`any(${[...ids]}::text[])`)
          .orderBy("version", "desc")
          .execute(),
      ]);
      return made.map(({ id, madeAt, yearFirstDay, yearLastDay }) => {
        // A Change holds only what it changed, so its Leave year's dates are
        // read back from those it has now, newest first.
        let bounds = { start: yearFirstDay, end: yearLastDay };
        return {
          carryOverId: id,
          madeAt: madeAt.toISOString(),
          fixings: fixings
            .filter(({ recordId }) => recordId === id)
            .map(({ at, reason, before, after }) => {
              const was = (before ?? {}) as {
                leftOver?: unknown;
                days?: unknown;
                unit?: unknown;
                allowance?: unknown;
                yearFirstDay?: string;
                yearLastDay?: string;
              };
              // In a Change only where its Steps gave another (ADR 0105).
              const { allowance } = after as { allowance?: unknown };
              const is = bounds;
              bounds = {
                start: was.yearFirstDay ?? is.start,
                end: was.yearLastDay ?? is.end,
              };
              const moved = bounds.start !== is.start || bounds.end !== is.end;
              return {
                at: at.toISOString(),
                cause: reason ?? "",
                before: {
                  ...(was.leftOver != null
                    ? { leftOver: Number(was.leftOver) }
                    : {}),
                  ...(was.days != null ? { days: Number(was.days) } : {}),
                  ...(isLeaveYearUnit(was.unit) &&
                    was.unit !== "days" && { unit: was.unit }),
                },
                ...(was.allowance != null &&
                  allowance != null && {
                    allowance: {
                      before: Number(was.allowance),
                      after: Number(allowance),
                    },
                  }),
                ...(moved && { leaveYear: { before: bounds, after: is } }),
              };
            }),
        };
      });
    },

    async carryOverGoLive() {
      const { goLive } = await db
        .selectFrom("carryOverGoLive")
        .select("goLive")
        .executeTakeFirstOrThrow();
      return goLive;
    },

    async standingDaysOf(workerIds, from, to, today) {
      const reads = createTimeOffReads(db, author, publisher);
      const each = await Promise.all(
        workerIds.map(async (workerId) =>
          (await reads.standingDays(workerId, from, to, today)).map((day) => ({
            ...day,
            workerId,
          })),
        ),
      );
      return each.flat();
    },

    async madeAdjustments({ workerId, query = "", limit }) {
      let read = db
        .selectFrom("adjustments")
        .innerJoin("workerCopies", "workerCopies.id", "adjustments.workerId")
        .innerJoin("types", "types.id", "adjustments.typeId")
        .leftJoin("accountCopies", "accountCopies.id", "workerCopies.accountId")
        .select(adjustmentColumns)
        .select((eb) => [
          "workerCopies.name as workerName",
          ...policyWorkerColumns(eb),
          "types.name as typeName",
        ]);
      read =
        workerId !== undefined
          ? read.where("adjustments.workerId", "=", workerId)
          : matching(read, query);
      // And those to an Arrival, an Occasion or a Rolling period, of the
      // same Workers.
      const workers = matching(
        db
          .selectFrom("workerCopies")
          .leftJoin(
            "accountCopies",
            "accountCopies.id",
            "workerCopies.accountId",
          )
          .select("workerCopies.id"),
        query,
      );
      const inUse = await policies.policiesInUse();
      const [rows, arrivalRows, toOccasions, toRolling] = await Promise.all([
        read
          .orderBy("adjustments.madeAt", "desc")
          .orderBy("adjustments.id", "desc")
          .limit(limit + 1)
          .execute(),
        db
          .selectFrom("arrivalAdjustments")
          .innerJoin("arrivals", "arrivals.id", "arrivalAdjustments.arrivalId")
          .innerJoin("arrivalTypes", (join) =>
            join
              .onRef(
                "arrivalTypes.arrivalId",
                "=",
                "arrivalAdjustments.arrivalId",
              )
              .onRef("arrivalTypes.typeId", "=", "arrivalAdjustments.typeId"),
          )
          .innerJoin("workerCopies", "workerCopies.id", "arrivals.workerId")
          .innerJoin("types", "types.id", "arrivalAdjustments.typeId")
          .select(arrivalAdjustmentColumns)
          .select([
            "arrivals.workerId",
            "arrivals.kind",
            "arrivals.children",
            "arrivals.expectedDate",
            "arrivals.actualDate",
            "arrivalTypes.unit",
            "workerCopies.name as workerName",
            "types.name as typeName",
          ])
          .$if(workerId !== undefined, (qb) =>
            qb.where("arrivals.workerId", "=", workerId!),
          )
          .$if(workerId === undefined, (qb) =>
            qb.where("arrivals.workerId", "in", workers),
          )
          .orderBy("arrivalAdjustments.madeAt", "desc")
          .orderBy("arrivalAdjustments.id", "desc")
          .limit(limit + 1)
          .execute(),
        madeOccasionAdjustments(
          db,
          workerId === undefined ? workers : [workerId],
          limit + 1,
        ),
        madeRollingAdjustments(
          db,
          inUse,
          workerId === undefined ? workers : [workerId],
          limit + 1,
        ),
      ]);
      const made: MadeAdjustment[] = [
        ...rows.map((row) => ({
          ...adjustmentOf(row),
          workerName: row.workerName,
          typeName: row.typeName,
          counts: countsPerLeaveYearIn(stackOf(inUse, row), row.typeId),
        })),
        ...arrivalRows.map((row) => ({
          ...arrivalAdjustmentOf(row),
          workerId: row.workerId,
          workerName: row.workerName,
          typeName: row.typeName,
          arrival: arrivalText({
            kind: row.kind as ArrivalKind,
            children: row.children,
            expectedDate: row.expectedDate,
            actualDate: row.actualDate,
          }),
          unit: row.unit as ArrivalUnit,
        })),
        ...toOccasions,
        ...toRolling,
      ].sort((a, b) =>
        a.madeAt === b.madeAt
          ? b.id.localeCompare(a.id)
          : b.madeAt.localeCompare(a.madeAt),
      );
      return {
        adjustments: made.slice(0, limit),
        more: made.length > limit,
      };
    },

    async addAdjustment(input, today) {
      const { days, minutes } = input;
      if ((days === undefined) === (minutes === undefined)) {
        return { ok: false, failure: "wrongUnit" };
      }
      const madeIn: LeaveYearUnit =
        minutes !== undefined ? "hours" : (input.unit ?? "days");
      if (
        days !== undefined &&
        (days === 0 || !Number.isInteger(days * partsOfOne(madeIn)))
      ) {
        return {
          ok: false,
          failure: madeIn === "calendarDays" ? "notWholeDays" : "notHalves",
        };
      }
      if (
        minutes !== undefined &&
        (!Number.isInteger(minutes) || minutes === 0)
      ) {
        return { ok: false, failure: "notWholeMinutes" };
      }
      const reason = input.reason.trim();
      if (reason === "") return { ok: false, failure: "noReason" };
      return writeThenDrain(db, undefined, async (trx) => {
        const found = await lockedTypePerLeaveYear(trx, {
          ...input,
          unit: madeIn,
        });
        if (!found.ok) return found;
        const { leaveYears, dayCount } = found.value;
        const current = leaveYearHolding(leaveYears, today);
        const { start: leaveYearStart } = (
          input.leaveYear === "next"
            ? leaveYearAfter(leaveYears, current.bounds)
            : current
        ).bounds;
        if (await isYearClosed(trx, input, leaveYearStart)) {
          return { ok: false, failure: "yearClosed" };
        }
        const row = await trx
          .insertInto("adjustments")
          .values({
            id: newId(),
            workerId: input.workerId,
            typeId: input.typeId,
            unit: madeIn,
            ...dayCountColumns(dayCount),
            days: days ?? null,
            minutes: minutes ?? null,
            reason,
            leaveYearStart,
            madeBy: author,
          })
          .returning(adjustmentColumns)
          .executeTakeFirstOrThrow();
        return { ok: true, value: adjustmentOf(row) };
      });
    },

    async arrivalsOf(workerIds, today) {
      const each = await Promise.all(
        workerIds.map(
          async (workerId) =>
            [workerId, await readArrivals(db, workerId, today)] as const,
        ),
      );
      return new Map(each);
    },

    async addArrivalAdjustment(input) {
      const amount = input.amount || null;
      const extension = input.extension || null;
      if (amount === null && extension === null) {
        return { ok: false, failure: "nothing" };
      }
      if (
        (amount !== null &&
          (!Number.isFinite(amount) || !Number.isInteger(amount * 2))) ||
        (extension !== null && !Number.isInteger(extension))
      ) {
        return { ok: false, failure: "notWhole" };
      }
      const reason = input.reason.trim();
      if (reason === "") return { ok: false, failure: "noReason" };
      if (![input.workerId, input.arrivalId].every((id) => ulid.test(id))) {
        return { ok: false, failure: "workerNotFound" };
      }
      return writeThenDrain(db, undefined, async (trx) => {
        const worker = await trx
          .selectFrom("workerCopies")
          .select("id")
          .where("id", "=", input.workerId)
          .where("archived", "=", false)
          .executeTakeFirst();
        if (!worker) return { ok: false, failure: "workerNotFound" };
        const found = await lockedArrival(trx, {
          id: input.arrivalId,
          workerId: input.workerId,
          typeId: input.typeId,
        });
        if (!found?.fixed) return { ok: false, failure: "arrivalNotFound" };
        const { fixed } = found;
        if (amount !== null) {
          if (fixed.allowance === null) {
            return { ok: false, failure: "noLimit" };
          }
          if (!Number.isInteger(amount * partsOfOne(fixed.unit))) {
            return { ok: false, failure: "notWhole" };
          }
        }
        // Their sum, never the floor `adjustedOf` keeps the Window at.
        const extended = found.adjustments.reduce(
          (total, made) => total + (made.extension ?? 0),
          extension ?? 0,
        );
        if (extension !== null && extended < 0) {
          return { ok: false, failure: "beforePolicyClose" };
        }
        const row = await trx
          .insertInto("arrivalAdjustments")
          .values({
            id: newId(),
            arrivalId: input.arrivalId,
            typeId: input.typeId,
            // In minutes where the Arrival fixed hours.
            ...(heldInMinutes(fixed.unit)
              ? { unit: "hours", amount: null, amountMinutes: amount }
              : { amount: amount === null ? null : String(amount) }),
            extensionDays: extension,
            reason,
            madeBy: author,
          })
          .returning(arrivalAdjustmentColumns)
          .executeTakeFirstOrThrow();
        return { ok: true, value: arrivalAdjustmentOf(row) };
      });
    },

    async occasionsOf(workerIds, today) {
      const reads = createTimeOffReads(db, author, publisher);
      const each = await Promise.all(
        workerIds.map(
          async (workerId) =>
            [workerId, await reads.occasions(workerId, today)] as const,
        ),
      );
      return new Map(each);
    },

    addOccasionAdjustment(input) {
      return addOccasionAdjustment(db, author, input);
    },

    rollingAdjustmentsOf(workerIds) {
      return readRollingAdjustments(db, workerIds);
    },

    addRollingAdjustment(input) {
      return addRollingAdjustment(db, author, policies, input);
    },

    extendCarryOver(input) {
      return extendCarryOver(db, author, input);
    },

    async madeYearlyAdditions({ workerId, query = "", limit }, today) {
      const read = db
        .selectFrom("yearlyAdditions")
        .innerJoin("types", "types.id", "yearlyAdditions.typeId")
        .innerJoin(
          "workerCopies",
          "workerCopies.id",
          "yearlyAdditions.workerId",
        )
        .leftJoin("accountCopies", "accountCopies.id", "workerCopies.accountId")
        .selectAll("yearlyAdditions")
        .select(["workerCopies.name as workerName", "types.name as typeName"]);
      const rows = await (
        workerId === undefined
          ? matching(read, query)
          : read.where("yearlyAdditions.workerId", "=", workerId)
      )
        .orderBy("yearlyAdditions.createdAt", "desc")
        .orderBy("yearlyAdditions.id", "desc")
        .limit(limit + 1)
        .execute();
      const shown = rows.slice(0, limit);
      const facts = await leaveYearFigures(
        db,
        [...new Set(shown.map((row) => row.workerId))],
        { today, years: () => [] },
      );
      const additions = shown.flatMap((row) => {
        const theirs = facts.get(row.workerId);
        if (!theirs) return [];
        const { worker, policy, leaveYears } = theirs;
        const yearHolding = yearHoldingIn(leaveYears);
        const addition = yearlyAdditionOf(row);
        const first = yearHolding(addition.firstYearStart);
        const notCounting = notCountingIn(addition, {
          bounds: yearHolding(today),
          country: worker.country,
          countsPerLeaveYear: policy.types.some(
            ({ type, settings }) =>
              type.id === addition.typeId &&
              settings.counting.per === "leaveYear",
          ),
          from: first.start,
        });
        return [
          {
            id: addition.id,
            version: row.version,
            workerName: row.workerName,
            typeName: row.typeName,
            unit: addition.unit ?? "days",
            amount: addition.days,
            reason: addition.reason,
            first,
            last:
              addition.lastYearStart === null
                ? null
                : yearHolding(addition.lastYearStart),
            madeAt: row.createdAt.toISOString(),
            madeBy: { name: row.createdBy.name },
            ...(notCounting && { notCounting }),
            leaveYears,
          },
        ];
      });
      return { additions, more: rows.length > limit };
    },

    addYearlyAddition(input, today) {
      return addYearlyAddition(db, author, input, today);
    },

    previewYearlyAddition(input, today) {
      return previewYearlyAddition(db, author, input, today);
    },

    changeYearlyAddition(input, today) {
      return changeYearlyAddition(db, author, input, today);
    },

    previewYearlyAdditionChange(input, today) {
      return previewYearlyAdditionChange(db, author, input, today);
    },

    stopYearlyAddition(asked, today) {
      return stopYearlyAddition(db, author, asked, today);
    },

    previewStoppingYearlyAddition(asked, today) {
      return previewStoppingYearlyAddition(db, author, asked, today);
    },

    yearlyAdditionHistory(id, page) {
      return yearlyAdditionHistory(db, id, page);
    },
  };
}
