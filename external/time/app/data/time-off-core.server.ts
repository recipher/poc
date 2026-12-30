import { newId, type Author } from "@poc/db";
import {
  type TimeOffDetail,
  type TimeOffEvent,
  type TimeOffRecord,
  timeOffDetailTypes,
  timeSource,
} from "@poc/events";
import { addToOutbox } from "@poc/events/server";
import { addChange } from "@poc/history";
import type { IsoWeekday } from "@poc/ui/lib/working-weeks";
import { sql, type Kysely, type Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import {
  approvalOf,
  type ApprovalStep,
  type RequestSteps,
  type StepPass,
  type StepsChange,
} from "../lib/approval-steps.ts";
import {
  type CountedIn,
  columnsCountedIn,
  type DayCount,
  type DayCountColumns,
  type StoredDayCount,
} from "../lib/day-counts.ts";
import { dayNumber, partsOf } from "../lib/days.ts";
import type { EffectivePolicy } from "../lib/effective-policy.ts";
import type { Family } from "../lib/policies.ts";
import {
  type CountedDay,
  type OutsideEmployment,
  standingStates,
  type TimeOffSpan,
  type TimeOffState,
} from "../lib/time-off.ts";
import { countsEveryDay, type Unit, units } from "../lib/unit-facts.ts";
import {
  workingCalendarOf,
  type WorkingCalendar,
} from "../lib/working-days.ts";
import { readWorkersCountedIn, unitOf } from "./counted-in.server.ts";
import { createTimeData } from "./workers.server.ts";

export interface TimeOff {
  id: string;
  workerId: string;
  typeId: string;
  typeName: string;
  family: Family;
  state: TimeOffState;
  firstDay: string;
  lastDay: string | null;
  startsAfternoon: boolean;
  endsMorning: boolean;
  days: number | null;
  unit: Unit;
  dayCount?: DayCount;
  arrivalId: string | null;
  /**
   * The Occasion it's for, which never changes, or `null` for none. For the
   * Worker and their Approvers alone (ADR 0103).
   */
  occasionId: string | null;
}

export interface OverlappingTimeOff {
  id: string;
  typeName: string;
  state: TimeOffState;
  firstDay: string;
  lastDay: string | null;
  startsAfternoon: boolean;
  endsMorning: boolean;
}

export type OutsideEmploymentFailure =
  | { ok: false; failure: "beforeStartDate"; startDate: string }
  | { ok: false; failure: "afterLeavingDate"; leavingDate: string };

export const countsNothing = ({ unit }: CountedIn) =>
  ({
    ok: false,
    failure: countsEveryDay(unit) ? "noDaysCounted" : "noWorkingDays",
  }) as const;

export interface TimeOffWorker {
  id: string;
  country: string;
  accountId: string | null;
  archived: boolean;
  startDate: string;
  serviceDate: string | null;
  leavingDate: string | null;
}

export interface RecordingOptions {
  recording?: boolean;
}

export const writtenColumns = [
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
  "arrivalId",
  "occasionId",
  "approvalSteps",
  "stepPasses",
] as const;

export interface WrittenTimeOff {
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
  arrivalId: string | null;
  occasionId: string | null;
  /** Its copy of its Approval steps, or `null` for the default's. */
  approvalSteps: ApprovalStep[] | null;
  /** Who has passed which of them since it was made or started again. */
  stepPasses: StepPass[];
}

/** What `requestStepsOf` reads of a `time_off` row, for `timeOffQuery`. */
export const approvalColumns = [
  "timeOff.approvalSteps",
  "timeOff.stepPasses",
] as const;

/**
 * What says which Approval steps the Time off `row`, counting `counted`,
 * needs and which it's at (`currentStepOf`).
 */
export const requestStepsOf = (
  row: Pick<WrittenTimeOff, "approvalSteps" | "stepPasses" | "typeId">,
  counted: readonly { amount: number }[],
): RequestSteps => ({
  steps: row.approvalSteps,
  passes: row.stepPasses,
  typeId: row.typeId,
  days: totalOf(counted),
});

export function timeOffRecordOf(
  row: WrittenTimeOff,
  days: number | null,
  minutes: number | null,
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
    minutes,
    version: row.version,
    updatedAt: row.updatedAt.toISOString(),
    updatedBy: row.updatedBy,
  };
}

/** What a write stores of a request's Approval steps, and says of them. */
export interface StepsWrite {
  /** A fresh copy of the steps it's to pass, where it starts again. */
  copy?: readonly ApprovalStep[];
  /**
   * Everyone who has passed one, where the write takes it to another step or
   * starts it again: its time at the step counts from now.
   */
  passes?: readonly StepPass[];
  /** What its History says of it. */
  change?: StepsChange;
}

/** Why an Event brought a request to the step it's at. */
type ReachedWhy = "asked" | "step_passed" | "started_again" | "length_changed";

/**
 * Why a write of `steps` brings a request to a step: nothing where it leaves
 * it at the one it was at, so that nobody is told of it twice.
 */
function reachedWhy({ passes, change }: StepsWrite): ReachedWhy | undefined {
  if (!passes) return undefined;
  return change?.why === "started_again" || change?.why === "length_changed"
    ? change.why
    : "step_passed";
}

/**
 * What an Event says of `row`, counting `counted`, for the Inbox: its
 * Worker's name, where Time holds them, and, while it's Requested, where its
 * approval is, with `reason` if the write brought it to that step.
 */
export async function approvalPartOf(
  on: Kysely<DB>,
  row: WrittenTimeOff,
  counted: readonly { amount: number }[],
  reason?: ReachedWhy,
): Promise<Pick<TimeOffDetail, "workerName" | "approval">> {
  const worker = await on
    .selectFrom("workerCopies")
    .select("name")
    .where("id", "=", row.workerId)
    .executeTakeFirst();
  return {
    ...(worker && { workerName: worker.name }),
    ...(row.state === "requested" && {
      approval: {
        ...approvalOf(requestStepsOf(row, counted)),
        ...(reason && { reason }),
      },
    }),
  };
}

/**
 * The fields Time off's Changes hold: Type, state, dates, Half days and
 * days, and, for leave for an Arrival, the Arrival and the unit its days
 * are in. For an Occasion, the unit alone: neither Time off's History nor
 * its Event, whose `before` comes from these, says which it's for. Nor do
 * they hold its Approval steps: `announceChanged` adds what became of them.
 */
export const changeFields = (
  row: WrittenTimeOff,
  days: number | null,
  unit: Unit,
) => ({
  id: row.id,
  version: row.version,
  typeId: row.typeId,
  state: row.state,
  firstDay: row.firstDay,
  lastDay: row.lastDay,
  startsAfternoon: row.startsAfternoon,
  endsMorning: row.endsMorning,
  days,
  ...(row.arrivalId === null ? {} : { arrivalId: row.arrivalId, unit }),
  ...(row.occasionId === null ? {} : { unit }),
});

export const spanOf = ({
  firstDay,
  lastDay,
  startsAfternoon,
  endsMorning,
}: WrittenTimeOff) => ({ firstDay, lastDay, startsAfternoon, endsMorning });

export const totalOf = (days: readonly { amount: number }[]) =>
  days.reduce((total, { amount }) => total + amount, 0);

export const minutesOf = (days: readonly { minutes: number }[]) =>
  days.reduce((total, { minutes }) => total + minutes, 0);

export const backdatingOf = (policy: EffectivePolicy, typeId: string) =>
  policy.types.find(({ type }) => type.id === typeId)?.settings.backdating;

export const outsideFailure = (
  outside: OutsideEmployment,
): OutsideEmploymentFailure =>
  outside.problem === "beforeStartDate"
    ? { ok: false, failure: "beforeStartDate", startDate: outside.startDate }
    : {
        ok: false,
        failure: "afterLeavingDate",
        leavingDate: outside.leavingDate,
      };

/** The exclusion constraint refusing Standing Time off that overlaps. */
export const noOverlap = "time_off_no_overlap";

/** The partial unique index refusing a second Open Absence. */
export const oneOpen = "time_off_open_key";

export const firstSlotOf = (firstDay: string, startsAfternoon: boolean) =>
  dayNumber(firstDay) * 2 + (startsAfternoon ? 1 : 0);

export function yearsTouching(from: string, to: string): number[] {
  const years = [];
  for (let year = partsOf(from).year; year <= partsOf(to).year; year++) {
    years.push(year);
  }
  return years;
}

export async function calendarFor(
  on: Kysely<DB>,
  workerId: string,
  from: string,
  to: string,
): Promise<WorkingCalendar | undefined> {
  const input = await createTimeData(on).workingCalendarInput(
    workerId,
    yearsTouching(from, to),
  );
  return input && workingCalendarOf(input);
}

export async function countedOf(
  on: Kysely<DB>,
  id: string,
): Promise<CountedDay[]> {
  return (
    await on
      .selectFrom("timeOffDays")
      .select(["date", "amount", "minutes"])
      .where("timeOffId", "=", id)
      .orderBy("date")
      .execute()
  ).map(({ date, amount, minutes }) => ({
    date,
    amount: Number(amount),
    minutes,
  }));
}

export const countedRows = (timeOffId: string, days: readonly CountedDay[]) =>
  days.map(({ date, amount, minutes }) => ({
    timeOffId,
    date,
    amount: String(amount),
    minutes,
  }));

export async function standingWithin(
  on: Kysely<DB>,
  workerId: string,
  from: string,
  to: string,
  except?: string,
): Promise<OverlappingTimeOff[]> {
  return on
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
    .where("timeOff.lastDay", "is not", null)
    .where("timeOff.firstDay", "<=", to)
    .where("timeOff.lastDay", ">=", from)
    .$if(except !== undefined, (query) =>
      query.where("timeOff.id", "!=", except!),
    )
    .orderBy("timeOff.firstDay")
    .execute();
}

export const spansOf = (pieces: readonly OverlappingTimeOff[]): TimeOffSpan[] =>
  pieces.flatMap((piece) =>
    piece.lastDay === null ? [] : [{ ...piece, lastDay: piece.lastDay }],
  );

export const overlapping = (
  trx: Kysely<DB>,
  workerId: string,
  { from, to }: { from: number; to: number },
  today: string,
  except?: string,
  held?: { from: number; to: number },
) => {
  const wanted = sql`int4range(${from}::int, ${to}::int, '[]')`;
  // Open Absence may have run into the slots `except` held already: only
  // those newly covered must be free of it.
  const fresh = (
    held
      ? [
          { from, to: Math.min(to, held.from - 1) },
          { from: Math.max(from, held.to + 1), to },
        ]
      : [{ from, to }]
  ).filter((piece) => piece.from <= piece.to);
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
          eb.or(
            fresh.map((piece) =>
              eb(
                sql`int4range(
                  (time_off.first_day - date '1970-01-01') * 2 + time_off.starts_afternoon::int,
                  (${today}::date - date '1970-01-01') * 2 + 1,
                  '[]'
                )`,
                "&&",
                sql`int4range(${piece.from}::int, ${piece.to}::int, '[]')`,
              ),
            ),
          ),
        ]),
      ]),
    )
    .orderBy("timeOff.firstDay")
    .executeTakeFirst();
};

/**
 * `column` of the setting a `time_off` row's Arrival or Occasion fixed, in a
 * query on `time_off`: null for Time off for neither.
 */
const fixed = <Value>(
  column: "unit" | "day_count" | "rest_day",
) => sql<Value | null>`coalesce(
  (select ${sql.ref(`arrival_types.${column}`)} from arrival_types
    where arrival_types.arrival_id = time_off.arrival_id
      and arrival_types.type_id = time_off.type_id),
  (select ${sql.ref(`occasions.${column}`)} from occasions
    where occasions.id = time_off.occasion_id)
)`;

export const fixedUnit = fixed<Unit>("unit");

export const fixedColumns = [
  fixedUnit.as("unit"),
  fixed<StoredDayCount>("day_count").as("dayCount"),
  fixed<IsoWeekday>("rest_day").as("restDay"),
] as const;

export type FixedColumns = { unit: Unit | null } & DayCountColumns;

export const fixedColumnsCountedIn = ({
  unit,
  dayCount,
  restDay,
}: FixedColumns) =>
  unit === null ? undefined : columnsCountedIn({ unit, dayCount, restDay });

export const countsWorkingDays = sql<boolean>`
  coalesce(${fixedUnit}, 'days') <> all(${units.filter(countsEveryDay)}::text[])`;

/**
 * Whether a change of the Worker's Holidays, say, may Recount a `time_off`
 * row, in a query on `time_off`: one that counts Working days, or whose
 * Arrival's or Occasion's Day count leaves Holidays out.
 */
export const mayRecount = sql<boolean>`(${countsWorkingDays}
  or ${fixed("day_count")} is not null)`;

/** Time off as the pages show it, with its Type and counted days. */
export const timeOffQuery = (on: Kysely<DB>) =>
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
      "timeOff.arrivalId",
      "timeOff.occasionId",
      ...fixedColumns,
      eb
        .selectFrom("timeOffDays")
        .select((days) => days.fn.sum<string>("amount").as("days"))
        .whereRef("timeOffDays.timeOffId", "=", "timeOff.id")
        .as("days"),
    ]);

/** A row of `timeOffQuery`. */
type TimeOffRow = {
  days: string | null;
} & FixedColumns &
  Omit<TimeOff, "days" | keyof CountedIn>;

/**
 * Rows of `timeOffQuery` as `TimeOff`, in their order, each with whatever
 * else it was read with: its unit and Day count those its Arrival or its
 * Occasion fixed, else as `readWorkersCountedIn` says, read on `on`.
 */
export async function timeOffOf<Row extends TimeOffRow>(
  on: Kysely<DB>,
  rows: readonly Row[],
): Promise<
  (Omit<Row, "days" | keyof FixedColumns> &
    Pick<TimeOff, "days" | keyof CountedIn>)[]
> {
  const countedIn = await readWorkersCountedIn(
    on,
    rows.filter(({ unit }) => unit === null).map(({ workerId }) => workerId),
  );
  return rows.map(({ days, unit, dayCount, restDay, ...row }) => ({
    ...row,
    days: row.lastDay === null ? null : Number(days ?? 0),
    ...(fixedColumnsCountedIn({ unit, dayCount, restDay }) ?? countedIn(row)),
  }));
}

/**
 * Adds the Edited Change `by` made to Time off, from `before` to `after`,
 * with its `reason`, if any, and `Time off changed` in the outbox, whose
 * `before` holds what the Change's does (ADR 0019), and `unit` what its
 * days count, nothing of its Arrival or Occasion. What `steps` says became
 * of its Approval steps is for its History alone: the Event says only where
 * its approval now is, and why, if `steps` brought it there.
 */
export async function announceChanged(
  trx: Transaction<DB>,
  by: Author,
  {
    before,
    beforeDays,
    after,
    afterDays,
    typeName,
    reason,
    beforeMinutes,
    steps,
  }: {
    before: WrittenTimeOff;
    beforeDays: number | null;
    after: WrittenTimeOff;
    afterDays: number | null;
    typeName: string;
    reason?: string;
    /**
     * Its minutes before, for a Recount, which may change them alone: the
     * Change then holds its minutes before and after too.
     */
    beforeMinutes?: number;
    /**
     * What it wrote of its Approval steps, whose `change` is kept as the
     * Change's `steps`, which `historyWords` words.
     */
    steps?: StepsWrite;
  },
): Promise<void> {
  const unit = await unitOf(trx, after);
  // Its counted days are written by now: their minutes, while not Open.
  const counted = afterDays === null ? [] : await countedOf(trx, after.id);
  const afterMinutes = afterDays === null ? null : minutesOf(counted);
  const changed = await addChange(trx, {
    record: "time-off",
    kind: "edited",
    by,
    ...(reason ? { reason } : {}),
    before: {
      ...changeFields(before, beforeDays, unit),
      ...(beforeMinutes === undefined ? {} : { minutes: beforeMinutes }),
    },
    after: {
      ...changeFields(after, afterDays, unit),
      ...(beforeMinutes === undefined ? {} : { minutes: afterMinutes }),
      ...(steps?.change && { steps: steps.change }),
    },
  });
  const announced = { ...changed };
  delete announced.steps;
  await addToOutbox(trx, {
    source: timeSource,
    detailType: timeOffDetailTypes.changed,
    detail: {
      id: newId(),
      by,
      timeOff: timeOffRecordOf(after, afterDays, afterMinutes),
      ...(reason ? { reason } : {}),
      ...(await approvalPartOf(
        trx,
        after,
        counted,
        steps && reachedWhy(steps),
      )),
      typeName,
      unit,
      before: announced,
    },
  } satisfies TimeOffEvent);
}

declare const taken: unique symbol;

/**
 * Says `lockWorker` took the lock on the Worker with `workerId`'s Time off:
 * only it makes one, for use in the transaction it was given.
 */
export interface WorkerLock {
  readonly workerId: string;
  readonly [taken]: true;
}

/**
 * Takes the advisory lock on the Worker with `workerId`'s Time off until
 * `trx` ends: every write to a Worker's Time off takes it (ADR 0067), so
 * Open Absence, which the constraint leaves out, is checked by one write
 * at a time.
 */
export async function lockWorker(
  trx: Transaction<DB>,
  workerId: string,
): Promise<WorkerLock> {
  await sql`select pg_advisory_xact_lock(hashtext(${`time_off:${workerId}`}))`.execute(
    trx,
  );
  return { workerId } as WorkerLock;
}

/** `lockWorker` for each of `workerIds`, in id order, in one query. */
export async function lockWorkers(
  trx: Transaction<DB>,
  workerIds: readonly string[],
): Promise<void> {
  const ids = [...new Set(workerIds)].sort();
  if (ids.length === 0) return;
  await sql`
    select pg_advisory_xact_lock(hashtext('time_off:' || ordered.id))
    from (
      select id from unnest(${ids}::text[]) with ordinality as listed (id, at)
      order by at
    ) ordered
  `.execute(trx);
}
