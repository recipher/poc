import { contains, newId, SYSTEM, type Author, type Result } from "@poc/db";
import { offsetOf, pagesOf, pageSize, shownPage } from "@poc/db/paging";
import type { TimeEvent } from "@poc/events";
import type { Publisher } from "@poc/events/server";
import { countries, countryName, type Country } from "@poc/ui/lib/countries";
import {
  sql,
  type ExpressionBuilder,
  type Kysely,
  type SelectQueryBuilder,
} from "kysely";
import { createContext } from "react-router";

import type { DB } from "../../db/types.ts";
import type { PausingTimeOff } from "../lib/accrual.ts";
import type { Adjustment, StandingDay } from "../lib/balances.ts";
import { type CarryOver, carryOverRecord } from "../lib/carry-overs.ts";
import type { CarryOverHistory } from "../lib/carry-overs-explained.ts";
import {
  countsPerLeaveYearIn,
  effectivePolicy,
  stackOf,
} from "../lib/effective-policy.ts";
import type { HeldHolidays } from "../lib/floating-holidays.ts";
import {
  leaveYearAfter,
  leaveYearHolding,
  leaveYearsOf,
} from "../lib/leave-year.ts";
import { byCounting, unitOf } from "../lib/policies.ts";
import { ulid } from "../lib/ulid.ts";
import { workingDaysOf } from "../lib/units.ts";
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
import type { ArrivalUnit, OccasionUnit } from "../lib/policies.ts";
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
import { readCarryOvers } from "./carry-overs.server.ts";
import { readHeldHolidays } from "./held-holidays.server.ts";
import { type HeldPattern, readPatterns } from "./held-patterns.server.ts";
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
import { calendarFor, lockWorker } from "./time-off-core.server.ts";
import { createTimeOffReads } from "./time-off-reads.server.ts";
import { readClosedYears } from "./closed-years.server.ts";

/** An Adjustment to make: whose, of which Type, and for which Leave year. */
export interface NewAdjustment {
  workerId: string;
  typeId: string;
  /** Signed days, in halves, never 0, for a Type counted in days. */
  days?: number;
  /** Signed whole minutes, never 0, for a Type counted in hours. */
  minutes?: number;
  reason: string;
  /** The Leave year today falls in, or the one after. */
  leaveYear: "this" | "next";
}

/**
 * What making an Adjustment did: made it, or refused it, because its days
 * aren't a non-zero number of halves (`notHalves`), its minutes aren't a
 * non-zero whole number (`notWholeMinutes`), it's in days for a Type
 * counted in hours or the other way round, or in both or neither
 * (`wrongUnit`), it has no reason
 * (`noReason`), Time holds no such Worker in use (`workerNotFound`), or the
 * Type doesn't count against an Entitlement in their Effective Policy
 * (`typeNotCounted`), or the Leave year it's for starts inside one that
 * has a Carry-over of the Type, which takes no new Adjustment
 * (`yearClosed`, ADR 0073).
 */
export type AddAdjustmentResult = Result<
  Adjustment & { workerId: string; madeBy: Author },
  | "notHalves"
  | "notWholeMinutes"
  | "wrongUnit"
  | "noReason"
  | "workerNotFound"
  | "typeNotCounted"
  | "yearClosed"
>;

/** An Adjustment to make to one Type of one of a Worker's Arrivals. */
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
  /** Signed whole days added to the Window's close; nothing, or 0, for none. */
  extension: number | null;
  reason: string;
}

/**
 * What making an Adjustment to an Arrival did: made it, or refused it,
 * because it has neither an amount nor an extension (\`nothing\`), either
 * isn't whole days, or halves for Working days (\`notWhole\`), it has no
 * reason (\`noReason\`), it has an amount for a Type with no limit but its
 * Window (\`noLimit\`), Time holds no such Worker in use, not Archived
 * (\`workerNotFound\`), the Worker has no such Arrival with a setting fixed
 * for the Type (\`arrivalNotFound\`), or it would close the Window before
 * the setting does (\`beforePolicyClose\`).
 */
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

/** A Worker as the Entitlements Section lists them. */
export interface EntitlementsWorker {
  id: string;
  name: string;
  country: Country;
  accountId: string | null;
  accountName: string | null;
  accountArchived: boolean;
  /** Their first day employed, from which their Entitlements run. */
  startDate: string;
  /** The day their Length of service counts from, if before the Start date. */
  serviceDate: string | null;
  /** Their last day employed, if one is set: their Entitlements run to it. */
  leavingDate: string | null;
}

/**
 * An Adjustment as the list beneath the Entitlements Section shows it: to an
 * Entitlement in a Leave year, or to one Type of an Arrival (`arrival`,
 * the Arrival in words, with the `unit` its amount counts in), or to an
 * `occasion`, in the `unit` it fixed, or to a Rolling period, by its
 * `date`, in the `unit` it was made in.
 */
export type MadeAdjustment = { workerName: string; typeName: string } & (
  | (Adjustment & {
      workerId: string;
      /** Whether it counts now: only while its Type counts per Leave year. */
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

/** What the Entitlements Section reads, and the Adjustments it makes. */
export interface EntitlementsData {
  /**
   * Page `page` (the last, if past it) of `size` Workers in use whose name,
   * Account's name or Country's name contains `query`, by name, and how
   * many pages there are.
   */
  searchWorkers(
    query: string,
    options: { page: number; size?: number },
  ): Promise<{ workers: EntitlementsWorker[]; page: number; pages: number }>;
  /** Every Adjustment of the Workers with `workerIds`, oldest first. */
  adjustmentsOf(
    workerIds: readonly string[],
  ): Promise<(Adjustment & { workerId: string })[]>;
  /** Every Carry-over of the Workers with `workerIds`, oldest first. */
  carryOversOf(
    workerIds: readonly string[],
  ): Promise<(CarryOver & { workerId: string })[]>;
  /**
   * What the Floating Holidays of the Workers with `workerIds` are counted
   * from (ADR 0078), by id.
   */
  heldHolidaysOf(
    workerIds: readonly string[],
  ): Promise<Map<string, HeldHolidays>>;
  /** The Working patterns of the Workers with `workerIds`, earliest first. */
  patternsOf(workerIds: readonly string[]): Promise<HeldPattern[]>;
  /**
   * When each Carry-over with `ids` was made, and each time it was fixed
   * again, newest first, from its History (ADR 0073).
   */
  carryOverHistories(ids: readonly string[]): Promise<CarryOverHistory[]>;
  /** The day carry-over went live: no Leave year that ended before it has a Carry-over. */
  carryOverGoLive(): Promise<string>;
  /**
   * Each day from `from` to `to` that Standing Time off of the Workers
   * with `workerIds` counts, as a Balance counts them on `today`.
   */
  standingDaysOf(
    workerIds: readonly string[],
    from: string,
    to: string,
    today: string,
  ): Promise<(StandingDay & { workerId: string })[]>;
  /**
   * The Working days of their Standing leave for an Arrival or an
   * Occasion, which `standingDaysOf` leaves out: they never use a Balance
   * but may protect one (ADR 0085).
   */
  protectingDaysOf(
    workerIds: readonly string[],
    from: string,
    to: string,
    today: string,
  ): Promise<(StandingDay & { workerId: string })[]>;
  /**
   * The Standing Time off of the Workers with `workerIds` touching `from`
   * to `to`, which may pause a Type's Accrual (ADR 0097).
   */
  standingTimeOffOf(
    workerIds: readonly string[],
    from: string,
    to: string,
  ): Promise<(PausingTimeOff & { workerId: string })[]>;
  /**
   * The newest `limit` Adjustments, newest first: the Worker with
   * `workerId`'s, or else those of the Workers in use `query` matches as
   * `searchWorkers` does; and whether there are more.
   */
  madeAdjustments(options: {
    workerId?: string;
    query?: string;
    limit: number;
  }): Promise<{ adjustments: MadeAdjustment[]; more: boolean }>;
  /**
   * Makes an Adjustment, by the User, anchored to the first day of the
   * Leave year it's for, by the Worker's Effective Policy on `today`.
   * A Leave year with a Carry-over takes none.
   * Refused as `AddAdjustmentResult` says. Insert-only: no Change, no
   * Event.
   */
  addAdjustment(
    input: NewAdjustment,
    today: string,
  ): Promise<AddAdjustmentResult>;
  /**
   * Each Arrival of the Workers with `workerIds`, by Worker, with the
   * settings it fixed, their Adjustments and Standing Time off, split by
   * `today` as `readArrivals` does.
   */
  arrivalsOf(
    workerIds: readonly string[],
    today: string,
  ): Promise<Map<string, Arrival[]>>;
  /**
   * Makes an Adjustment to one Type of one of a Worker's Arrivals, by the
   * User, at any time once the Arrival has fixed a setting for it, under
   * a lock on the Arrival. Refused as `AddArrivalAdjustmentResult` says.
   * Insert-only: no Change, no Event.
   */
  addArrivalAdjustment(
    input: NewArrivalAdjustment,
  ): Promise<AddArrivalAdjustmentResult>;
  /**
   * The Occasions of each of the Workers with `workerIds`, by Worker, as
   * `readOccasions` gives them on `today`.
   */
  occasionsOf(
    workerIds: readonly string[],
    today: string,
  ): Promise<Map<string, OccasionShown[]>>;
  /**
   * Makes an Adjustment to one of a Worker's Occasions, by the User, as
   * `addOccasionAdjustment` does. Insert-only: no Change, no Event.
   */
  addOccasionAdjustment(
    input: NewOccasionAdjustment,
  ): Promise<AddOccasionAdjustmentResult>;
  /**
   * Every Adjustment to the Rolling periods of the Workers with
   * `workerIds`, by date, each in the unit it was made in.
   */
  rollingAdjustmentsOf(
    workerIds: readonly string[],
  ): Promise<(RollingAdjustment & { workerId: string })[]>;
  /**
   * Makes an Adjustment to a Worker's Rolling periods of a Type, by the
   * User, as `addRollingAdjustment` does. Insert-only: no Change, no Event.
   */
  addRollingAdjustment(
    input: NewRollingAdjustment,
  ): Promise<AddRollingAdjustmentResult>;
  /**
   * Extends a part of a Worker's Carry-over's use-by date, by the User
   * (ADR 0088), as `extendCarryOver` does, with a Change and no Event.
   */
  extendCarryOver(input: NewExtension): ReturnType<typeof extendCarryOver>;
}

/** Each route's `EntitlementsData`, which the root middleware sets for the request. */
export const entitlementsDataContext = createContext<EntitlementsData>();

/** The Countries whose name contains `query`, ignoring case. */
function countriesMatching(query: string): Country[] {
  const needle = query.trim().toLowerCase();
  if (needle === "") return [];
  return countries.filter((country) =>
    countryName(country).toLowerCase().includes(needle),
  );
}

/** The columns an Adjustment is read with. */
const adjustmentColumns = [
  "adjustments.id",
  "adjustments.workerId",
  "adjustments.typeId",
  "adjustments.unit",
  "adjustments.days",
  "adjustments.minutes",
  "adjustments.reason",
  "adjustments.leaveYearStart",
  "adjustments.madeAt",
  "adjustments.madeBy",
] as const;

/** An Adjustment from its row, its amount in the unit it was made in. */
const adjustmentOf = (row: {
  id: string;
  workerId: string;
  typeId: string;
  unit: string;
  days: string | null;
  minutes: number | null;
  reason: string;
  leaveYearStart: string;
  madeAt: Date;
  madeBy: Author;
}) => ({
  id: row.id,
  workerId: row.workerId,
  typeId: row.typeId,
  ...(row.unit === "hours"
    ? { unit: "hours" as const, days: row.minutes! }
    : { days: Number(row.days) }),
  reason: row.reason,
  leaveYearStart: row.leaveYearStart,
  madeAt: row.madeAt.toISOString(),
  madeBy: row.madeBy,
});

/**
 * Every Adjustment of the Workers with `workerIds` on `db`, oldest first:
 * what their Entitlements add up, wherever one is explained.
 */
export async function readAdjustments(
  db: Kysely<DB>,
  workerIds: readonly string[],
) {
  if (workerIds.length === 0) return [];
  const rows = await db
    .selectFrom("adjustments")
    .select(adjustmentColumns)
    .where("workerId", "=", sql<string>`any(${[...workerIds]}::text[])`)
    .orderBy("madeAt")
    .orderBy("id")
    .execute();
  return rows.map(adjustmentOf);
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

  /** Narrows `qb` to the Workers in use `query` matches. */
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

  const accountArchived = (
    eb: ExpressionBuilder<DB, "workerCopies" | "accountCopies">,
  ) =>
    eb.fn
      .coalesce("accountCopies.archived", eb.val(false))
      .as("accountArchived");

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
      const pages = pagesOf(Number(count), size);
      const shown = shownPage(page, pages);
      const workers = await found
        .select((eb) => [
          "workerCopies.id",
          "workerCopies.name",
          "workerCopies.country",
          "workerCopies.accountId",
          "workerCopies.startDate",
          "workerCopies.serviceDate",
          "workerCopies.leavingDate",
          "accountCopies.name as accountName",
          accountArchived(eb),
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
          accountArchived: worker.accountArchived,
          startDate: worker.startDate,
          serviceDate: worker.serviceDate,
          leavingDate: worker.leavingDate,
        })),
        page: shown,
        pages,
      };
    },

    adjustmentsOf(workerIds) {
      return readAdjustments(db, workerIds);
    },

    carryOversOf(workerIds) {
      return readCarryOvers(db, workerIds);
    },

    heldHolidaysOf(workerIds) {
      return readHeldHolidays(db, workerIds);
    },

    patternsOf(workerIds) {
      return readPatterns(db, workerIds);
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
                  ...(was.unit === "hours" ? { unit: "hours" as const } : {}),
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

    async protectingDaysOf(workerIds, from, to, today) {
      const reads = createTimeOffReads(db, author, publisher);
      const each = await Promise.all(
        workerIds.map(async (workerId) => {
          const [arrivalDays, occasionDays] = await Promise.all([
            reads.arrivalDays(workerId, from, to),
            reads.occasionDays(workerId, from, to, today),
          ]);
          const days = [...arrivalDays, ...occasionDays];
          if (days.length === 0) return [];
          const calendar = await calendarFor(db, workerId, from, to);
          return calendar
            ? workingDaysOf(days, calendar).map((day) => ({ ...day, workerId }))
            : [];
        }),
      );
      return each.flat();
    },

    async standingTimeOffOf(workerIds, from, to) {
      const reads = createTimeOffReads(db, author, publisher);
      const each = await Promise.all(
        workerIds.map(async (workerId) =>
          (await reads.standingTimeOff(workerId, from, to)).map((piece) => ({
            ...piece,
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
          "workerCopies.country",
          "workerCopies.accountId",
          accountArchived(eb),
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
      if (
        days !== undefined &&
        (!Number.isFinite(days) || days === 0 || !Number.isInteger(days * 2))
      ) {
        return { ok: false, failure: "notHalves" };
      }
      if (
        minutes !== undefined &&
        (!Number.isInteger(minutes) || minutes === 0)
      ) {
        return { ok: false, failure: "notWholeMinutes" };
      }
      const reason = input.reason.trim();
      if (reason === "") return { ok: false, failure: "noReason" };
      if (!ulid.test(input.workerId)) {
        return { ok: false, failure: "workerNotFound" };
      }
      const [inUse, types] = await Promise.all([
        policies.policiesInUse(),
        policies.listTypes(),
      ]);
      return db.transaction().execute(async (trx) => {
        // So that a corrected Start date can't be moving the Leave year
        // it's for, which would leave it behind (ADR 0104).
        await lockWorker(trx, input.workerId);
        const worker = await trx
          .selectFrom("workerCopies")
          .leftJoin(
            "accountCopies",
            "accountCopies.id",
            "workerCopies.accountId",
          )
          .select((eb) => [
            "workerCopies.country",
            "workerCopies.accountId",
            "workerCopies.startDate",
            accountArchived(eb),
          ])
          .where("workerCopies.id", "=", input.workerId)
          .where("workerCopies.archived", "=", false)
          .executeTakeFirst();
        if (!worker) return { ok: false, failure: "workerNotFound" };
        const policy = effectivePolicy({
          policies: inUse,
          types,
          worker,
          accountArchived: worker.accountArchived,
        });
        const offered = policy.types.find(
          ({ type }) => type.id === input.typeId,
        );
        const counted =
          offered &&
          byCounting(offered.settings.counting, {
            none: () => false,
            leaveYear: () => true,
            rolling: () => false,
            occasion: () => false,
            arrival: () => false,
          });
        if (!counted) {
          return { ok: false, failure: "typeNotCounted" };
        }
        const inHours = unitOf(offered.settings) === "hours";
        if (inHours !== (minutes !== undefined)) {
          return { ok: false, failure: "wrongUnit" };
        }
        const closedYears = await readClosedYears(trx, [input.workerId]);
        const leaveYears = leaveYearsOf({
          leaveYear: policy.leaveYear,
          startDate: worker.startDate,
          carryOvers: closedYears.get(input.workerId) ?? [],
        });
        const current = leaveYearHolding(leaveYears, today);
        const { start: leaveYearStart } = (
          input.leaveYear === "next"
            ? leaveYearAfter(leaveYears, current.bounds)
            : current
        ).bounds;
        const closed = await trx
          .selectFrom("carryOvers")
          .select("id")
          .where("workerId", "=", input.workerId)
          .where("typeId", "=", input.typeId)
          .where("yearFirstDay", "<=", leaveYearStart)
          .where("yearLastDay", ">=", leaveYearStart)
          .executeTakeFirst();
        if (closed) return { ok: false, failure: "yearClosed" };
        const row = await trx
          .insertInto("adjustments")
          .values({
            id: newId(),
            workerId: input.workerId,
            typeId: input.typeId,
            ...(minutes !== undefined
              ? { unit: "hours", days: null, minutes }
              : { days: days! }),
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
      return db.transaction().execute(async (trx) => {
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
          if (fixed.unit !== "days" && !Number.isInteger(amount)) {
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
            ...(fixed.unit === "hours"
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
  };
}
