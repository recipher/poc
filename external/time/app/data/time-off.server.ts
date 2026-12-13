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
import { addChange, readHistory } from "@poc/history";
import { sql, type Kysely, type Transaction } from "kysely";
import { createContext } from "react-router";

import type { DB } from "../../db/types.ts";
import type { StandingDay } from "../lib/balances.ts";
import { partsOf } from "../lib/days.ts";
import {
  effectivePolicy,
  type EffectivePolicy,
} from "../lib/effective-policy.ts";
import { ownChangeProblem, workerMay } from "../lib/own-time-off.ts";
import type { ClashingTimeOff } from "../lib/clash.ts";
import type { Family } from "../lib/policies.ts";
import type { TimeOffChange } from "../lib/time-off-history.ts";
import {
  correctedDays,
  countTimeOff,
  earliestFirstDay,
  slotsOf,
  spanProblem,
  standingStates,
  startingState,
  type TimeOffSpan,
  type TimeOffState,
} from "../lib/time-off.ts";
import { ulid } from "../lib/ulid.ts";
import {
  workingCalendarOf,
  type WorkingCalendar,
} from "../lib/working-days.ts";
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

/** A change a Worker makes to their own Time off's dates. */
export interface OwnTimeOffChange extends TimeOffSpan {
  id: string;
  workerId: string;
}

/**
 * What a Worker's change to their own Time off did: changed it, or
 * refused it, because the Worker has no such Time off (`notFound`); they
 * may not change it (`notAllowed`); the dates aren't a span
 * (`notASpan`); they change nothing (`unchanged`); they add or move days
 * of Approved Leave, or give back days gone (`notGivingBack`); it would
 * start before the `earliest` day they could have entered it
 * (`tooFarBack`); it would count no Working day (`noWorkingDays`); or it
 * would share a half day with `other` Standing Time off (`overlaps`).
 */
export type ChangeTimeOffResult =
  | Result<
      TimeOff,
      | "notFound"
      | "notAllowed"
      | "notASpan"
      | "unchanged"
      | "notGivingBack"
      | "noWorkingDays"
    >
  | { ok: false; failure: "tooFarBack"; earliest: string }
  | { ok: false; failure: "overlaps"; other: OverlappingTimeOff };

/**
 * What a Worker cancelling their own Time off did: cancelled it, or
 * refused, as they have no such Time off (`notFound`) or may not cancel
 * it (`notAllowed`).
 */
export type CancelTimeOffResult = Result<TimeOff, "notFound" | "notAllowed">;

/**
 * An Approver's decision on a Worker's request: approved, carrying no
 * reason, or declined, with an optional one.
 */
export type Decision =
  | { id: string; workerId: string; decision: "approved" }
  | { id: string; workerId: string; decision: "declined"; reason?: string };

/**
 * What deciding a request did: decided it, or refused, as the Worker has
 * no such Time off (`notFound`) or it isn't Requested (`notRequested`),
 * decided already or never needing it.
 */
export type DecideTimeOffResult = Result<TimeOff, "notFound" | "notRequested">;

/** A Requested request, with the days it counts, for its card. */
export interface RequestToDecide extends TimeOff {
  counted: { date: string; amount: number }[];
}

/**
 * The Account a Worker is on, for the clash their request makes: its name
 * ("Unknown account" when the Copy doesn't hold it), how many Workers in
 * use it has, them included, and its other Workers' Standing Time off.
 */
export interface AccountClashes {
  account: string;
  size: number;
  others: ClashingTimeOff[];
}

/** A Change in a Time off's History, `at` an ISO timestamp. */
export type TimeOffHistoryChange = TimeOffChange & { id: string };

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
   * Adds Time off the Worker enters themself, on `today`, by the User, as
   * Requested when its Type needs approval and Recorded when it doesn't,
   * with a row per Working day it counts, its Added Change and `Time off
   * added` in the outbox, drained once it commits. Refused as
   * `AddTimeOffResult` says. Takes the Worker's advisory lock.
   */
  addTimeOff(input: NewTimeOff, today: string): Promise<AddTimeOffResult>;
  /**
   * The Worker with `workerId`'s Time off with `id`, in any state, with
   * its History newest first, or none when they have no such Time off.
   */
  ownTimeOff(
    workerId: string,
    id: string,
  ): Promise<{ timeOff: TimeOff; history: TimeOffHistoryChange[] } | undefined>;
  /**
   * The Worker with `workerId`'s Declined and Cancelled Time off touching
   * `from` to `to`, by first day.
   */
  declinedAndCancelled(
    workerId: string,
    from: string,
    to: string,
  ): Promise<TimeOff[]>;
  /**
   * Changes the dates of Time off the Worker changes themself, on `today`,
   * by the User, as `workerMay` lets them: its state stays, its counted
   * days are rewritten (`correctedDays`), with its Edited Change and `Time
   * off changed` in the outbox, whose `before` holds what it was. Refused
   * as `ChangeTimeOffResult` says. Takes the Worker's advisory lock.
   */
  changeOwnTimeOff(
    input: OwnTimeOffChange,
    today: string,
  ): Promise<ChangeTimeOffResult>;
  /**
   * Cancels, or withdraws, Time off the Worker cancels themself, on
   * `today`, by the User, as `workerMay` lets them: its counted days stay,
   * frozen, and its days are free again; with its Edited Change and `Time
   * off changed` in the outbox, whose `before` holds its old state.
   * Refused as `CancelTimeOffResult` says. Takes the Worker's advisory
   * lock.
   */
  cancelOwnTimeOff(
    input: { id: string; workerId: string },
    today: string,
  ): Promise<CancelTimeOffResult>;
  /**
   * Decides the Worker's Requested request, as an Approver, by the User:
   * once, to Approved or Declined, whether or not its dates have passed.
   * Its counted days stay, with its Edited Change, a decline's reason in
   * it, and `Time off changed` in the outbox, whose `before` holds
   * `requested`. Who may decide is the caller's to ask (`can_decide_time`).
   * Refused as `DecideTimeOffResult` says. Takes the Worker's advisory
   * lock.
   */
  decideTimeOff(input: Decision): Promise<DecideTimeOffResult>;
  /**
   * The Worker with `workerId`'s Requested requests, by first day, each
   * with the days it counts: the requests an Approver decides.
   */
  requestsToDecide(workerId: string): Promise<RequestToDecide[]>;
  /**
   * The Account of the Worker with `workerId`, and its other Workers in
   * use's Standing Time off counting any of `dates`, Requested included,
   * by the days it counts among them: an Open Absence counts those from
   * its first day to `today`. None for an Unallocated Worker, or one Time
   * doesn't hold.
   */
  accountClashes(
    workerId: string,
    dates: readonly string[],
    today: string,
  ): Promise<AccountClashes | undefined>;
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

/** A written row's span, its dates and Half days. */
const spanOf = ({
  firstDay,
  lastDay,
  startsAfternoon,
  endsMorning,
}: WrittenTimeOff) => ({ firstDay, lastDay, startsAfternoon, endsMorning });

/** The total of counted days. */
const totalOf = (days: readonly { amount: number }[]) =>
  days.reduce((total, { amount }) => total + amount, 0);

/**
 * How the Worker's Effective Policy backdates the Type with `typeId`, or
 * `undefined` when it doesn't offer it any more.
 */
const backdatingOf = (policy: EffectivePolicy, typeId: string) =>
  policy.types.find(({ type }) => type.id === typeId)?.settings.backdating;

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
    except?: string,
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
      .$if(except !== undefined, (query) =>
        query.where("timeOff.id", "!=", except!),
      )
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

  /** Time off as the pages show it, with its Type and counted days. */
  const timeOffQuery = (on: Kysely<DB>) =>
    on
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
      ]);

  /** A row of `timeOffQuery` as a `TimeOff`. */
  const timeOffOf = ({
    days,
    ...row
  }: {
    days: string | null;
  } & Omit<TimeOff, "days">): TimeOff => ({
    ...row,
    days: row.lastDay === null ? null : Number(days ?? 0),
  });

  /** The Worker's Time off in `states` touching `from` to `to`. */
  const timeOffTouching = async (
    workerId: string,
    from: string,
    to: string,
    states: readonly TimeOffState[],
  ) => {
    const rows = await timeOffQuery(db)
      .where("timeOff.workerId", "=", workerId)
      .where("timeOff.state", "in", states)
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
    return rows.map(timeOffOf);
  };

  /** The Worker's Working days over the calendar years `from` to `to` touch. */
  const calendarFor = async (
    workerId: string,
    from: string,
    to: string,
  ): Promise<WorkingCalendar | undefined> => {
    const years = [];
    for (let year = partsOf(from).year; year <= partsOf(to).year; year++) {
      years.push(year);
    }
    const input = await timeData.workingCalendarInput(workerId, years);
    return input && workingCalendarOf(input);
  };

  /**
   * The row of the Worker's Time off with `id`, locked until `trx` ends,
   * or none when they have no such Time off.
   */
  const lockedRow = (
    trx: Transaction<DB>,
    { id, workerId }: { id: string; workerId: string },
  ) =>
    trx
      .selectFrom("timeOff")
      .select(writtenColumns)
      .where("id", "=", id)
      .where("workerId", "=", workerId)
      .forUpdate()
      .executeTakeFirst();

  /** The counted days of the Time off with `id`, as numbers. */
  const countedOf = async (trx: Transaction<DB>, id: string) =>
    (
      await trx
        .selectFrom("timeOffDays")
        .select(["date", "amount"])
        .where("timeOffId", "=", id)
        .orderBy("date")
        .execute()
    ).map(({ date, amount }) => ({ date, amount: Number(amount) }));

  /**
   * Adds the Edited Change a write made to Time off, from `before` to
   * `after`, and `Time off changed` in the outbox, whose `before` holds
   * what the Change's does (ADR 0019).
   */
  const changed = async (
    trx: Transaction<DB>,
    {
      before,
      beforeDays,
      after,
      afterDays,
      typeName,
      reason,
    }: {
      before: WrittenTimeOff;
      beforeDays: number | null;
      after: WrittenTimeOff;
      afterDays: number | null;
      typeName: string;
      reason?: string;
    },
  ) => {
    const changedBefore = await addChange(trx, {
      record: "time-off",
      kind: "edited",
      by: author,
      ...(reason ? { reason } : {}),
      before: changeFields(before, beforeDays),
      after: changeFields(after, afterDays),
    });
    await addToOutbox(trx, {
      source: timeSource,
      detailType: timeOffDetailTypes.changed,
      detail: {
        id: newId(),
        by: author,
        timeOff: timeOffRecordOf(after, afterDays),
        ...(changedBefore ? { before: changedBefore } : {}),
        ...(reason ? { reason } : {}),
        typeName,
      },
    } satisfies TimeOffEvent);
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

    standingTimeOff(workerId, from, to) {
      return timeOffTouching(workerId, from, to, standingStates);
    },

    declinedAndCancelled(workerId, from, to) {
      return timeOffTouching(workerId, from, to, ["declined", "cancelled"]);
    },

    async ownTimeOff(workerId, id) {
      if (!ulid.test(id)) return undefined;
      const row = await timeOffQuery(db)
        .where("timeOff.id", "=", id)
        .where("timeOff.workerId", "=", workerId)
        .executeTakeFirst();
      if (!row) return undefined;
      const { changes } = await readHistory(db, {
        record: "time-off",
        id,
        size: 100,
      });
      return {
        timeOff: timeOffOf(row),
        history: changes.map((change) => ({
          id: change.id,
          kind: change.kind,
          by: change.by,
          at: change.at.toISOString(),
          before: change.before,
          after: change.after,
          ...(change.reason ? { reason: change.reason } : {}),
        })),
      };
    },

    async changeOwnTimeOff(input, today) {
      if (spanProblem(input)) return { ok: false, failure: "notASpan" };
      const current = await data.ownTimeOff(input.workerId, input.id);
      if (!current) return { ok: false, failure: "notFound" };
      const found = await data.workerPolicy(input.workerId);
      if (!found) return { ok: false, failure: "notFound" };
      const was = current.timeOff;
      const backdating = backdatingOf(found.policy, was.typeId);
      const problem = ownChangeProblem(was, input, backdating, today);
      if (problem?.problem === "tooFarBack") {
        return { ok: false, failure: "tooFarBack", earliest: problem.earliest };
      }
      if (problem) return { ok: false, failure: problem.problem };
      if (was.lastDay === null) return { ok: false, failure: "notAllowed" };
      const calendar = await calendarFor(
        input.workerId,
        was.firstDay < input.firstDay ? was.firstDay : input.firstDay,
        was.lastDay > input.lastDay ? was.lastDay : input.lastDay,
      );
      if (!calendar) return { ok: false, failure: "notFound" };

      const refusedOverlap = async (trx: Kysely<DB>) => {
        const other = await overlapping(
          trx,
          input.workerId,
          input,
          today,
          input.id,
        );
        return other
          ? ({ ok: false, failure: "overlaps", other } as const)
          : undefined;
      };

      let announced = false;
      let result: ChangeTimeOffResult;
      try {
        result = await db
          .transaction()
          .execute(async (trx): Promise<ChangeTimeOffResult> => {
            await lockWorker(trx, input.workerId);
            const before = await lockedRow(trx, input);
            if (!before) return { ok: false, failure: "notFound" };
            // What it was may have changed since it was read: ask again.
            const again = ownChangeProblem(before, input, backdating, today);
            if (again || before.lastDay === null) {
              return { ok: false, failure: "notAllowed" };
            }
            const overlap = await refusedOverlap(trx);
            if (overlap) return overlap;
            const counted = await countedOf(trx, before.id);
            const corrected = correctedDays(
              { ...before, lastDay: before.lastDay },
              counted,
              input,
              calendar,
            );
            if (corrected.total === 0) {
              return { ok: false, failure: "noWorkingDays" };
            }
            const after = await trx
              .updateTable("timeOff")
              .set({
                firstDay: input.firstDay,
                lastDay: input.lastDay,
                startsAfternoon: input.startsAfternoon,
                endsMorning: input.endsMorning,
                version: sql<number>`version + 1`,
                updatedAt: sql<Date>`now()`,
                updatedBy: author,
              })
              .where("id", "=", before.id)
              .returning(writtenColumns)
              .executeTakeFirstOrThrow();
            await trx
              .deleteFrom("timeOffDays")
              .where("timeOffId", "=", before.id)
              .execute();
            await trx
              .insertInto("timeOffDays")
              .values(
                corrected.days.map(({ date, amount }) => ({
                  timeOffId: before.id,
                  date,
                  amount: String(amount),
                })),
              )
              .execute();
            await changed(trx, {
              before,
              beforeDays: totalOf(counted),
              after,
              afterDays: corrected.total,
              typeName: was.typeName,
            });
            announced = true;
            return {
              ok: true,
              value: { ...was, ...spanOf(after), days: corrected.total },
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

    async cancelOwnTimeOff(input, today) {
      const current = await data.ownTimeOff(input.workerId, input.id);
      if (!current) return { ok: false, failure: "notFound" };
      const found = await data.workerPolicy(input.workerId);
      if (!found) return { ok: false, failure: "notFound" };
      const was = current.timeOff;
      const backdating = backdatingOf(found.policy, was.typeId);
      let announced = false;
      const result = await db
        .transaction()
        .execute(async (trx): Promise<CancelTimeOffResult> => {
          await lockWorker(trx, input.workerId);
          const before = await lockedRow(trx, input);
          if (!before) return { ok: false, failure: "notFound" };
          if (!workerMay(before, backdating, today).cancel) {
            return { ok: false, failure: "notAllowed" };
          }
          const after = await trx
            .updateTable("timeOff")
            .set({
              state: "cancelled",
              version: sql<number>`version + 1`,
              updatedAt: sql<Date>`now()`,
              updatedBy: author,
            })
            .where("id", "=", before.id)
            .returning(writtenColumns)
            .executeTakeFirstOrThrow();
          // Its counted days stay, frozen: Cancelled Time off holds none.
          const days = before.lastDay === null ? null : was.days;
          await changed(trx, {
            before,
            beforeDays: days,
            after,
            afterDays: days,
            typeName: was.typeName,
          });
          announced = true;
          return { ok: true, value: { ...was, state: after.state } };
        });
      if (announced) await drainAfterWrite(db, publisher);
      return result;
    },

    async decideTimeOff(input) {
      const current = await data.ownTimeOff(input.workerId, input.id);
      if (!current) return { ok: false, failure: "notFound" };
      const was = current.timeOff;
      const reason =
        input.decision === "declined" ? input.reason?.trim() : undefined;
      let announced = false;
      const result = await db
        .transaction()
        .execute(async (trx): Promise<DecideTimeOffResult> => {
          await lockWorker(trx, input.workerId);
          const before = await lockedRow(trx, input);
          if (!before) return { ok: false, failure: "notFound" };
          // Decided since it was read, perhaps: ask of the locked row.
          if (before.state !== "requested") {
            return { ok: false, failure: "notRequested" };
          }
          const after = await trx
            .updateTable("timeOff")
            .set({
              state: input.decision,
              version: sql<number>`version + 1`,
              updatedAt: sql<Date>`now()`,
              updatedBy: author,
            })
            .where("id", "=", before.id)
            .returning(writtenColumns)
            .executeTakeFirstOrThrow();
          // Its counted days stay: a Declined request's frozen.
          await changed(trx, {
            before,
            beforeDays: was.days,
            after,
            afterDays: was.days,
            typeName: was.typeName,
            ...(reason ? { reason } : {}),
          });
          announced = true;
          return { ok: true, value: { ...was, state: after.state } };
        });
      if (announced) await drainAfterWrite(db, publisher);
      return result;
    },

    async requestsToDecide(workerId) {
      const rows = (
        await timeOffQuery(db)
          .where("timeOff.workerId", "=", workerId)
          .where("timeOff.state", "=", "requested")
          .orderBy("timeOff.firstDay")
          .orderBy("timeOff.id")
          .execute()
      ).map(timeOffOf);
      if (rows.length === 0) return [];
      const days = await db
        .selectFrom("timeOffDays")
        .select(["timeOffId", "date", "amount"])
        .where(
          "timeOffId",
          "in",
          rows.map(({ id }) => id),
        )
        .orderBy("date")
        .execute();
      return rows.map((row) => ({
        ...row,
        counted: days
          .filter(({ timeOffId }) => timeOffId === row.id)
          .map(({ date, amount }) => ({ date, amount: Number(amount) })),
      }));
    },

    async accountClashes(workerId, dates, today) {
      if (!ulid.test(workerId)) return undefined;
      const worker = await db
        .selectFrom("workerCopies")
        .leftJoin("accountCopies", "accountCopies.id", "workerCopies.accountId")
        .select(["workerCopies.accountId", "accountCopies.name"])
        .where("workerCopies.id", "=", workerId)
        .executeTakeFirst();
      if (!worker?.accountId) return undefined;
      const { accountId } = worker;
      const { size } = await db
        .selectFrom("workerCopies")
        .select((eb) => eb.fn.countAll<string>().as("size"))
        .where("accountId", "=", accountId)
        .where("archived", "=", false)
        .executeTakeFirstOrThrow();
      const account = worker.name ?? "Unknown account";
      const sorted = [...dates].sort();
      const [from, to] = [sorted[0], sorted.at(-1)];
      if (from === undefined || to === undefined) {
        return { account, size: Number(size), others: [] };
      }
      const rows = await db
        .selectFrom("timeOff")
        .innerJoin("workerCopies", "workerCopies.id", "timeOff.workerId")
        .innerJoin("types", "types.id", "timeOff.typeId")
        .select([
          "timeOff.id",
          "timeOff.workerId",
          "workerCopies.name as workerName",
          "types.name as typeName",
          "timeOff.state",
          "timeOff.firstDay",
          "timeOff.lastDay",
        ])
        .where("workerCopies.accountId", "=", accountId)
        .where("workerCopies.archived", "=", false)
        .where("workerCopies.id", "!=", workerId)
        .where("timeOff.state", "in", standingStates)
        .where("timeOff.firstDay", "<=", to)
        .where((eb) =>
          eb.or([
            eb("timeOff.lastDay", "is", null),
            eb("timeOff.lastDay", ">=", from),
          ]),
        )
        .orderBy("workerCopies.name")
        .orderBy("timeOff.firstDay")
        .orderBy("timeOff.id")
        .execute();
      const counted =
        rows.length === 0
          ? []
          : await db
              .selectFrom("timeOffDays")
              .select(["timeOffId", "date"])
              .where(
                "timeOffId",
                "in",
                rows.map(({ id }) => id),
              )
              .where("date", ">=", from)
              .where("date", "<=", to)
              .execute();
      const others = rows.map((row): ClashingTimeOff => {
        const theirs = new Set(
          counted
            .filter(({ timeOffId }) => timeOffId === row.id)
            .map(({ date }) => date),
        );
        // An Open Absence holds the days from its first to today.
        if (row.lastDay === null) {
          for (const date of sorted) {
            if (date >= row.firstDay && date <= today) theirs.add(date);
          }
        }
        return {
          workerId: row.workerId,
          workerName: row.workerName,
          typeName: row.typeName,
          state: row.state as ClashingTimeOff["state"],
          dates: sorted.filter((date) => theirs.has(date)),
        };
      });
      return { account, size: Number(size), others };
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
