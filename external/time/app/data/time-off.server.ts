import { newId, type Author, type Result } from "@poc/db";
import {
  type TimeEvent,
  type TimeOffEvent,
  type TimeOffRecord,
  timeOffDetailTypes,
  timeSource,
} from "@poc/events";
import {
  addToOutbox,
  drainAfterWrite,
  type Publisher,
} from "@poc/events/server";
import { addChange } from "@poc/history";
import { sql, type Kysely, type Transaction } from "kysely";
import { createContext } from "react-router";

import type { DB } from "../../db/types.ts";
import type { Adjustment, StandingDay } from "../lib/balances.ts";
import { dayNumber, partsOf } from "../lib/days.ts";
import {
  effectivePolicy,
  type EffectivePolicy,
} from "../lib/effective-policy.ts";
import type { Family } from "../lib/policies.ts";
import {
  countTimeOff,
  earliestFirstDay,
  spanProblem,
  standingStates,
  startingState,
  type TimeOffSpan,
  type TimeOffState,
} from "../lib/time-off.ts";
import { ulid } from "../lib/ulid.ts";
import { workingCalendarOf } from "../lib/working-days.ts";
import { readAdjustments } from "./entitlements.server.ts";
import { createPoliciesData } from "./policies.server.ts";
import { createTimeData } from "./workers.server.ts";

/** Time off a Worker asks for: theirs, of a Type, over a span. */
export interface NewTimeOff extends TimeOffSpan {
  workerId: string;
  typeId: string;
}

/** Time off as the pages show it, with its Type's name and Family. */
export interface TimeOff {
  id: string;
  workerId: string;
  typeId: string;
  typeName: string;
  family: Family;
  state: TimeOffState;
  firstDay: string;
  /** Its last day, or `null` while it has no end date. */
  lastDay: string | null;
  startsAfternoon: boolean;
  endsMorning: boolean;
  /** The Working days it counts, or `null` while it has no end date. */
  days: number | null;
}

/** The other Time off new Time off would share a half day with. */
export interface OverlappingTimeOff {
  id: string;
  typeName: string;
  state: TimeOffState;
  firstDay: string;
  lastDay: string | null;
  startsAfternoon: boolean;
  endsMorning: boolean;
}

/**
 * What adding Time off did: gave it, or refused it, because Time holds no
 * such Worker (`workerNotFound`) or they're Archived (`workerArchived`);
 * their Effective Policy doesn't offer the Type (`typeNotOffered`); the
 * dates aren't a span (`notASpan`); it starts before the `earliest` day
 * its Type may be backdated to (`tooFarBack`); it counts no Working day
 * (`noWorkingDays`); or it shares a half day with `other` Standing Time
 * off (`overlaps`).
 */
export type AddTimeOffResult =
  | Result<
      TimeOff,
      | "workerNotFound"
      | "workerArchived"
      | "typeNotOffered"
      | "notASpan"
      | "noWorkingDays"
    >
  | { ok: false; failure: "tooFarBack"; earliest: string }
  | { ok: false; failure: "overlaps"; other: OverlappingTimeOff };

/** A Worker as Time off's writes and pages need them. */
export interface TimeOffWorker {
  id: string;
  country: string;
  accountId: string | null;
  archived: boolean;
  /** Their first day employed, from which their Entitlements run. */
  startDate: string;
}

/** What Time's pages read and write of Time off. */
export interface TimeOffData {
  /**
   * The Worker with `workerId` and their Effective Policy, resolved now
   * from the Policies in use, or none when Time doesn't hold them.
   */
  workerPolicy(
    workerId: string,
  ): Promise<{ worker: TimeOffWorker; policy: EffectivePolicy } | undefined>;
  /**
   * The Worker with `workerId`'s Standing Time off touching `from` to `to`,
   * by first day, with its Type: Open Absence too.
   */
  standingTimeOff(
    workerId: string,
    from: string,
    to: string,
  ): Promise<TimeOff[]>;
  /**
   * Each counted day, from `from` to `to`, of the Worker with `workerId`'s
   * Standing Time off, by date, with its Type and state: what their
   * Balances are worked out from (ADR 0069).
   */
  standingDays(
    workerId: string,
    from: string,
    to: string,
  ): Promise<StandingDay[]>;
  /**
   * Every Adjustment to the Worker with `workerId`'s Entitlements, of every
   * Type and Leave year, oldest first: what their Balances add up.
   */
  adjustments(workerId: string): Promise<Adjustment[]>;
  /**
   * Adds Time off the Worker enters themself, on `today`, by the User, as
   * Requested when its Type needs approval and Recorded when it doesn't,
   * with a row per Working day it counts, its Added Change and `Time off
   * added` in the outbox, drained once it commits. Refused as
   * `AddTimeOffResult` says. Takes the Worker's advisory lock.
   */
  addTimeOff(input: NewTimeOff, today: string): Promise<AddTimeOffResult>;
}

/** Each route's `TimeOffData`, which the root middleware sets for the request. */
export const timeOffDataContext = createContext<TimeOffData>();

/** A `time_off` row's columns, as a write gives them back. */
const writtenColumns = [
  "id",
  "workerId",
  "typeId",
  "state",
  "firstDay",
  "lastDay",
  "startsAfternoon",
  "endsMorning",
  "version",
  "updatedAt",
  "updatedBy",
] as const;

/** A `time_off` row as a write gives it back. */
interface WrittenTimeOff {
  id: string;
  workerId: string;
  typeId: string;
  state: TimeOffState;
  firstDay: string;
  lastDay: string | null;
  startsAfternoon: boolean;
  endsMorning: boolean;
  version: number;
  updatedAt: Date;
  updatedBy: Author;
}

/** Time off as its Events carry it, whole, with the days it counts. */
function timeOffRecordOf(
  row: WrittenTimeOff,
  days: number | null,
): TimeOffRecord {
  return {
    id: row.id,
    workerId: row.workerId,
    typeId: row.typeId,
    state: row.state,
    firstDay: row.firstDay,
    lastDay: row.lastDay,
    startsAfternoon: row.startsAfternoon,
    endsMorning: row.endsMorning,
    days,
    version: row.version,
    updatedAt: row.updatedAt.toISOString(),
    updatedBy: row.updatedBy,
  };
}

/** The fields Time off's Changes hold: Type, state, dates, Half days and days. */
const changeFields = (row: WrittenTimeOff, days: number | null) => ({
  id: row.id,
  version: row.version,
  typeId: row.typeId,
  state: row.state,
  firstDay: row.firstDay,
  lastDay: row.lastDay,
  startsAfternoon: row.startsAfternoon,
  endsMorning: row.endsMorning,
  days,
});

/** A span's half-day slots, as `time_off.slots` has them. */
function slotsOf(span: TimeOffSpan) {
  return {
    from: dayNumber(span.firstDay) * 2 + (span.startsAfternoon ? 1 : 0),
    to: dayNumber(span.lastDay) * 2 + (span.endsMorning ? 0 : 1),
  };
}

/** Whether `error` is the exclusion constraint refusing an overlap. */
const isOverlap = (error: unknown) =>
  error instanceof Error &&
  "constraint" in error &&
  error.constraint === "time_off_no_overlap";

/**
 * Time's Time off, read and written as `author`, whom writes record as
 * their Author. Each write adds its Change and its Event in its own
 * transaction, and drains the outbox to `publisher` once it commits
 * (ADR 0044).
 */
export function createTimeOffData(
  db: Kysely<DB>,
  author: Author,
  publisher: Publisher<TimeEvent>,
): TimeOffData {
  const policies = createPoliciesData(db, author, publisher);
  const timeData = createTimeData(db);

  /**
   * The Standing Time off of `workerId` sharing a half day with `span`, in
   * `trx`: with an end date, by its slots; an Open Absence, by its days to
   * `today`, the days it holds so far.
   */
  const overlapping = (
    trx: Kysely<DB>,
    workerId: string,
    span: TimeOffSpan,
    today: string,
  ) => {
    const { from, to } = slotsOf(span);
    const wanted = sql`int4range(${from}::int, ${to}::int, '[]')`;
    return trx
      .selectFrom("timeOff")
      .innerJoin("types", "types.id", "timeOff.typeId")
      .select([
        "timeOff.id",
        "types.name as typeName",
        "timeOff.state",
        "timeOff.firstDay",
        "timeOff.lastDay",
        "timeOff.startsAfternoon",
        "timeOff.endsMorning",
      ])
      .where("timeOff.workerId", "=", workerId)
      .where("timeOff.state", "in", standingStates)
      .where((eb) =>
        eb.or([
          eb.and([
            eb("timeOff.lastDay", "is not", null),
            eb(sql`time_off.slots`, "&&", wanted),
          ]),
          eb.and([
            eb("timeOff.lastDay", "is", null),
            eb(
              sql`int4range(
                (time_off.first_day - date '1970-01-01') * 2 + time_off.starts_afternoon::int,
                (${today}::date - date '1970-01-01') * 2 + 1,
                '[]'
              )`,
              "&&",
              wanted,
            ),
          ]),
        ]),
      )
      .orderBy("timeOff.firstDay")
      .executeTakeFirst();
  };

  const data: TimeOffData = {
    async workerPolicy(workerId) {
      if (!ulid.test(workerId)) return undefined;
      const worker = await db
        .selectFrom("workerCopies")
        .leftJoin("accountCopies", "accountCopies.id", "workerCopies.accountId")
        .select([
          "workerCopies.id",
          "workerCopies.country",
          "workerCopies.accountId",
          "workerCopies.archived",
          "workerCopies.startDate",
          "accountCopies.archived as accountArchived",
        ])
        .where("workerCopies.id", "=", workerId)
        .executeTakeFirst();
      if (!worker) return undefined;
      const [inUse, types] = await Promise.all([
        policies.policiesInUse(),
        policies.listTypes(),
      ]);
      const { accountArchived, ...rest } = worker;
      return {
        worker: rest,
        policy: effectivePolicy({
          policies: inUse,
          types,
          worker: rest,
          accountArchived: accountArchived ?? false,
        }),
      };
    },

    async standingTimeOff(workerId, from, to) {
      const rows = await db
        .selectFrom("timeOff")
        .innerJoin("types", "types.id", "timeOff.typeId")
        .select((eb) => [
          "timeOff.id",
          "timeOff.workerId",
          "timeOff.typeId",
          "types.name as typeName",
          "types.family",
          "timeOff.state",
          "timeOff.firstDay",
          "timeOff.lastDay",
          "timeOff.startsAfternoon",
          "timeOff.endsMorning",
          eb
            .selectFrom("timeOffDays")
            .select((days) => days.fn.sum<string>("amount").as("days"))
            .whereRef("timeOffDays.timeOffId", "=", "timeOff.id")
            .as("days"),
        ])
        .where("timeOff.workerId", "=", workerId)
        .where("timeOff.state", "in", standingStates)
        .where("timeOff.firstDay", "<=", to)
        .where((eb) =>
          eb.or([
            eb("timeOff.lastDay", "is", null),
            eb("timeOff.lastDay", ">=", from),
          ]),
        )
        .orderBy("timeOff.firstDay")
        .orderBy("timeOff.id")
        .execute();
      return rows.map((row) => ({
        ...row,
        days: row.lastDay === null ? null : Number(row.days ?? 0),
      }));
    },

    async standingDays(workerId, from, to) {
      const rows = await db
        .selectFrom("timeOffDays")
        .innerJoin("timeOff", "timeOff.id", "timeOffDays.timeOffId")
        .select([
          "timeOff.typeId",
          "timeOff.state",
          "timeOffDays.date",
          "timeOffDays.amount",
        ])
        .where("timeOff.workerId", "=", workerId)
        .where("timeOff.state", "in", standingStates)
        .where("timeOffDays.date", ">=", from)
        .where("timeOffDays.date", "<=", to)
        .orderBy("timeOffDays.date")
        .orderBy("timeOff.id")
        .execute();
      return rows.map((row) => ({
        typeId: row.typeId,
        state: row.state as StandingDay["state"],
        date: row.date,
        amount: Number(row.amount),
      }));
    },

    async adjustments(workerId) {
      return readAdjustments(db, [workerId]);
    },

    async addTimeOff(input, today) {
      if (spanProblem(input)) return { ok: false, failure: "notASpan" };
      const found = await data.workerPolicy(input.workerId);
      if (!found) return { ok: false, failure: "workerNotFound" };
      const { worker, policy } = found;
      if (worker.archived) return { ok: false, failure: "workerArchived" };
      const offered = policy.types.find(({ type }) => type.id === input.typeId);
      if (!offered) return { ok: false, failure: "typeNotOffered" };
      const earliest = earliestFirstDay(offered.settings.backdating, today);
      if (earliest !== undefined && input.firstDay < earliest) {
        return { ok: false, failure: "tooFarBack", earliest };
      }
      const years = [];
      for (
        let year = partsOf(input.firstDay).year;
        year <= partsOf(input.lastDay).year;
        year++
      ) {
        years.push(year);
      }
      const calendarInput = await timeData.workingCalendarInput(
        worker.id,
        years,
      );
      if (!calendarInput) return { ok: false, failure: "workerNotFound" };
      const counted = countTimeOff(workingCalendarOf(calendarInput), input);
      if (counted.total === 0) return { ok: false, failure: "noWorkingDays" };

      const refusedOverlap = async (trx: Kysely<DB>) => {
        const other = await overlapping(trx, worker.id, input, today);
        return other
          ? ({ ok: false, failure: "overlaps", other } as const)
          : undefined;
      };

      let announced = false;
      let result: AddTimeOffResult;
      try {
        result = await db
          .transaction()
          .execute(async (trx): Promise<AddTimeOffResult> => {
            await lockWorker(trx, worker.id);
            const overlap = await refusedOverlap(trx);
            if (overlap) return overlap;
            const row = await trx
              .insertInto("timeOff")
              .values({
                id: newId(),
                workerId: worker.id,
                typeId: input.typeId,
                state: startingState(offered.settings.approval),
                firstDay: input.firstDay,
                lastDay: input.lastDay,
                startsAfternoon: input.startsAfternoon,
                endsMorning: input.endsMorning,
                createdBy: author,
                updatedBy: author,
              })
              .returning(writtenColumns)
              .executeTakeFirstOrThrow();
            await trx
              .insertInto("timeOffDays")
              .values(
                counted.days.map(({ date, amount }) => ({
                  timeOffId: row.id,
                  date,
                  amount: String(amount),
                })),
              )
              .execute();
            await addChange(trx, {
              record: "time-off",
              kind: "added",
              by: author,
              before: null,
              after: changeFields(row, counted.total),
            });
            await addToOutbox(trx, {
              source: timeSource,
              detailType: timeOffDetailTypes.added,
              detail: {
                id: newId(),
                by: author,
                timeOff: timeOffRecordOf(row, counted.total),
                typeName: offered.type.name,
              },
            } satisfies TimeOffEvent);
            announced = true;
            return {
              ok: true,
              value: {
                id: row.id,
                workerId: row.workerId,
                typeId: row.typeId,
                typeName: offered.type.name,
                family: offered.type.family,
                state: row.state,
                firstDay: row.firstDay,
                lastDay: row.lastDay,
                startsAfternoon: row.startsAfternoon,
                endsMorning: row.endsMorning,
                days: counted.total,
              },
            };
          });
      } catch (error) {
        // The constraint backs up the check above: name what it clashed with.
        if (!isOverlap(error)) throw error;
        const overlap = await refusedOverlap(db);
        if (!overlap) throw error;
        return overlap;
      }
      if (announced) await drainAfterWrite(db, publisher);
      return result;
    },
  };
  return data;
}

/**
 * Takes the advisory lock on the Worker with `workerId`'s Time off until
 * `trx` ends: every write to a Worker's Time off takes it (ADR 0067), so
 * Open Absence, which the constraint leaves out, is checked by one write
 * at a time.
 */
export async function lockWorker(trx: Transaction<DB>, workerId: string) {
  await sql`select pg_advisory_xact_lock(hashtext(${`time_off:${workerId}`}))`.execute(
    trx,
  );
}
