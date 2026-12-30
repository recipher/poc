/**
 * Adding Time off, and changing Time off that stands: its row, its counted
 * days and everything that follows, worked out from what it was and what it
 * is, so a write says only what it changes and what it refuses. What
 * follows is whichever apply of the days given for notice (ADR 0100), the
 * days given back to an Open Absence that ran into it (ADR 0067) and the
 * Carry-overs of the closed Leave years it reaches (ADR 0073), then its
 * Change and Event.
 *
 * A Recount's writes are apart (`recount.server.ts`): it rewrites the days
 * it recounts itself, then says what changed by `writeRecounted`, only when
 * a total does. Either may take a request to another Approval step, or
 * start it again (ADR 0126).
 */
import { newId, SYSTEM, type Author } from "@poc/db";
import { type TimeOffEvent, timeOffDetailTypes, timeSource } from "@poc/events";
import { recordAndAnnounce } from "@poc/events/server";
import { sql, type Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import {
  type AccountMove,
  type ApprovalStep,
  type NeededStep,
  type StepPass,
  type StepsAfter,
  stepsAfterMove,
  stepsAfterRecount,
  type StepsChange,
} from "../lib/approval-steps.ts";
import { columnsCountedIn } from "../lib/day-counts.ts";
import {
  type CountedDay,
  countOpenAbsence,
  standingStates,
  type TimeOffSpan,
  type TimeOffState,
} from "../lib/time-off.ts";
import type { Unit } from "../lib/unit-facts.ts";
import {
  carryOverCauses,
  fixCarryOversAgain,
} from "./carry-overs-fixed-again.server.ts";
import { readDatesCountedIn } from "./counted-in.server.ts";
import { giveNewDays, moveDaysGiven } from "./days-given.server.ts";
import { countedThrough } from "./standing-time-off.server.ts";
import {
  announceChanged,
  calendarFor,
  changeFields,
  countedOf,
  countedRows,
  lockWorker,
  minutesOf,
  requestStepsOf,
  spansOf,
  standingWithin,
  timeOffRecordOf,
  totalOf,
  type WorkerLock,
  writtenColumns,
  type WrittenTimeOff,
} from "./time-off-core.server.ts";

export interface LockedTimeOff extends WrittenTimeOff {
  lock: WorkerLock;
  typeName: string;
  counted: readonly CountedDay[];
  countedTo: string | null;
}

const lockedQuery = (trx: Transaction<DB>, { workerId }: WorkerLock) =>
  trx
    .selectFrom("timeOff")
    .innerJoin("types", "types.id", "timeOff.typeId")
    .select(writtenColumns.map((column) => `timeOff.${column}` as const))
    .select(["timeOff.countedTo", "types.name as typeName"])
    .where("timeOff.workerId", "=", workerId)
    .orderBy("timeOff.id")
    .forUpdate("timeOff");

/**
 * The Worker's Time off with `id`, once their lock is taken (`lockWorker`),
 * or none when they have no such Time off.
 */
export async function lockedTimeOff(
  trx: Transaction<DB>,
  { id, workerId }: { id: string; workerId: string },
): Promise<LockedTimeOff | undefined> {
  const lock = await lockWorker(trx, workerId);
  const row = await lockedQuery(trx, lock)
    .where("timeOff.id", "=", id)
    .executeTakeFirst();
  return row && { ...row, lock, counted: await countedOf(trx, id) };
}

/** Time off's dates and Half days: with no last day, Open Absence's. */
type AnySpan = Omit<TimeOffSpan, "lastDay"> & { lastDay: string | null };

/** What a write changes of Time off: whatever it leaves out stays. */
export interface TimeOffChange {
  state?: TimeOffState;
  /**
   * Its new dates and Half days, with every day it now counts: through its
   * last write for Open Absence, as it stays with no last day.
   */
  dates?: { span: AnySpan; counted: readonly CountedDay[] };
  /** What becomes of its Approval steps. */
  steps?: StepsWrite;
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

/** `after`, what becomes of a request, as a write makes it so. */
export const stepsWriteOf = ({
  request,
  state,
  reached,
  change,
}: StepsAfter): { state: TimeOffState; steps: StepsWrite } => ({
  state,
  steps: {
    ...(change?.why === "started_again" &&
      request.steps && { copy: request.steps }),
    ...(reached && { passes: request.passes }),
    ...(change && { change }),
  },
});

/** `by` passing `step`, now, or overriding it with their `reason`. */
export const stepPassedBy = (
  { id, name, email }: Author,
  step: NeededStep,
  reason?: string,
): StepPass => ({
  step: step.index,
  by: { id, name, email },
  at: new Date().toISOString(),
  ...(reason !== undefined && { overrode: { reason } }),
});

/** The columns `steps` sets. */
const stepsColumns = ({ copy, passes }: StepsWrite) => ({
  ...(copy && { approvalSteps: JSON.stringify(copy) }),
  ...(passes && {
    stepPasses: JSON.stringify(passes),
    atStepSince: sql<Date>`now()`,
  }),
});

/** Time off as a write leaves it, with its days, `null` while it's Open. */
export interface ChangedTimeOff {
  row: WrittenTimeOff;
  days: number | null;
}

/** What Time off says it counts: nothing while it has no last day. */
const daysShown = (
  { lastDay }: { lastDay: string | null },
  counted: readonly CountedDay[],
) => (lastDay === null ? null : totalOf(counted));

/**
 * Makes `change` to the Time off `before`, on `today`, in `trx`, by `by`,
 * with its `reason`, if any, and everything that follows, as this module
 * says. Whether it may is the caller's to ask, of `before`.
 */
export async function changeTimeOff(
  trx: Transaction<DB>,
  by: Author,
  before: LockedTimeOff,
  change: TimeOffChange,
  { today, reason }: { today: string; reason?: string },
): Promise<ChangedTimeOff> {
  const changed = await writeChange(trx, by, before, change, { today, reason });
  await fixCarryOversOver(trx, before.lock, [before, changed.row], today);
  return changed;
}

/**
 * Cancels all the Requested Time off of the Worker with `workerId`, once
 * their lock is taken (`lockWorker`), as `changeTimeOff` would each, but
 * fixes the Carry-overs they reach again once. Resolves to how many it
 * cancelled.
 */
export async function cancelRequests(
  trx: Transaction<DB>,
  by: Author,
  workerId: string,
  at: { today: string; reason: string },
): Promise<number> {
  const lock = await lockWorker(trx, workerId);
  const requests = await lockedQuery(trx, lock)
    .where("timeOff.state", "=", "requested")
    .execute();
  for (const row of requests) {
    const request = { ...row, lock, counted: await countedOf(trx, row.id) };
    await writeChange(trx, by, request, { state: "cancelled" }, at);
  }
  if (requests.length > 0) {
    await fixCarryOversOver(trx, lock, requests, at.today);
  }
  return requests.length;
}

/** All `changeTimeOff` does but fix Carry-overs again. */
async function writeChange(
  trx: Transaction<DB>,
  by: Author,
  before: LockedTimeOff,
  { state = before.state, dates, steps }: TimeOffChange,
  { today, reason }: { today: string; reason?: string },
): Promise<ChangedTimeOff> {
  const span = dates?.span ?? before;
  const counted = dates?.counted ?? before.counted;
  const row = await trx
    .updateTable("timeOff")
    .set({
      state,
      firstDay: span.firstDay,
      lastDay: span.lastDay,
      startsAfternoon: span.startsAfternoon,
      endsMorning: span.endsMorning,
      // Only Open Absence has a last write.
      ...(span.lastDay === null ? {} : { countedTo: null }),
      ...(steps && stepsColumns(steps)),
      version: sql<number>`version + 1`,
      updatedAt: sql<Date>`now()`,
      updatedBy: by,
    })
    .where("id", "=", before.id)
    .returning(writtenColumns)
    .executeTakeFirstOrThrow();
  if (dates) {
    await trx
      .deleteFrom("timeOffDays")
      .where("timeOffId", "=", before.id)
      .execute();
    await insertDays(trx, before.id, counted);
  }
  if (row.firstDay !== before.firstDay || row.lastDay !== before.lastDay) {
    await moveDaysGiven(trx, before.id, before, row, today);
  }
  // Cut, or no longer Standing: only then may it free a day. Open Absence
  // has none to give, as a Worker has one at most.
  const frees =
    dates !== undefined ||
    !(standingStates as readonly TimeOffState[]).includes(row.state);
  if (frees && before.lastDay !== null) {
    await giveBackToOpen(trx, before.workerId, {
      ...before,
      lastDay: before.lastDay,
    });
  }
  const days = daysShown(row, counted);
  await announceChanged(trx, by, {
    before,
    beforeDays: daysShown(before, before.counted),
    after: row,
    afterDays: days,
    typeName: before.typeName,
    ...(reason ? { reason } : {}),
    ...(steps?.change && { steps: steps.change }),
  });
  return { row, days };
}

/** A Worker's move to another Account, and the steps requests follow there. */
export interface MovedAccount {
  moved: AccountMove;
  toFollow: readonly ApprovalStep[];
}

/**
 * Says, by System with its `cause`, that a Recount in `trx` left the Time
 * off `before` counting the days `now`, once their rows are written, where
 * it counted `was`: nothing when neither total changed. A request's
 * conditions are judged again by its new length, which may take it to
 * another step or approve it, or, with `move`, it starts again; Approved
 * Time off stays so. Resolves to whether it said anything.
 */
export async function writeRecounted(
  trx: Transaction<DB>,
  {
    before,
    was,
    now,
    typeName,
    cause,
    move,
  }: {
    before: WrittenTimeOff;
    was: readonly CountedDay[];
    now: readonly CountedDay[];
    typeName: string;
    cause: string;
    move?: MovedAccount;
  },
): Promise<boolean> {
  const [beforeDays, afterDays] = [totalOf(was), totalOf(now)];
  const beforeMinutes = minutesOf(was);
  // A day moved without changing either total leaves no Change.
  if (afterDays === beforeDays && minutesOf(now) === beforeMinutes) {
    return false;
  }
  const request = requestStepsOf(before, was);
  const written =
    before.state === "requested"
      ? stepsWriteOf(
          move
            ? stepsAfterMove(request, { ...move, days: afterDays })
            : stepsAfterRecount(request, afterDays),
        )
      : undefined;
  const after = await trx
    .updateTable("timeOff")
    .set({
      ...(written && { state: written.state, ...stepsColumns(written.steps) }),
      version: sql<number>`version + 1`,
      updatedAt: sql<Date>`now()`,
      updatedBy: SYSTEM,
    })
    .where("id", "=", before.id)
    .returning(writtenColumns)
    .executeTakeFirstOrThrow();
  await announceChanged(trx, SYSTEM, {
    before,
    beforeDays,
    after,
    afterDays,
    typeName,
    reason: cause,
    beforeMinutes,
    ...(written?.steps.change && { steps: written.steps.change }),
  });
  return true;
}

/**
 * Starts again, by System with the `reason`, every request of the Worker with
 * `workerId`, whose Account changed as `move` says, but those `except`,
 * which a Recount has already: each a Change, though nothing else of it
 * differs and nobody had passed a step. Takes their lock. Resolves to how
 * many it started again.
 */
export async function startRequestsAgain(
  trx: Transaction<DB>,
  workerId: string,
  move: MovedAccount,
  except: readonly string[],
  at: { today: string; reason: string },
): Promise<number> {
  const lock = await lockWorker(trx, workerId);
  const requests = await lockedQuery(trx, lock)
    .where("timeOff.state", "=", "requested")
    .$if(except.length > 0, (query) =>
      query.where("timeOff.id", "not in", [...except]),
    )
    .execute();
  for (const row of requests) {
    const request = { ...row, lock, counted: await countedOf(trx, row.id) };
    const steps = requestStepsOf(row, request.counted);
    const after = stepsAfterMove(steps, { ...move, days: steps.days });
    await writeChange(trx, SYSTEM, request, stepsWriteOf(after), at);
  }
  return requests.length;
}

/** Time off to add: its row's own columns, and what it counts. */
export interface TimeOffToAdd {
  typeId: string;
  typeName: string;
  /** What its days count: its Arrival's or Occasion's unit, or its Type's. */
  unit: Unit;
  state: TimeOffState;
  span: AnySpan;
  /** The days it counts: Open Absence's, through today. */
  counted: readonly CountedDay[];
  arrivalId: string | null;
  occasionId: string | null;
  /**
   * The copy it keeps of the Approval steps it's to pass, or passed as it
   * was recorded: `null` where its Type needs no approval.
   */
  approvalSteps: readonly ApprovalStep[] | null;
  /** The step recording it passed, with what its History says of them all. */
  recorded?: { passes: readonly StepPass[]; change?: StepsChange };
}

/**
 * Adds Time off for the Worker `lock` is of, on `today`, in `trx`, by `by`,
 * with its `reason`, if any, and everything that follows, as this module
 * says. Whether it may be added is the caller's to ask, under the lock.
 */
export async function addNewTimeOff(
  trx: Transaction<DB>,
  by: Author,
  lock: WorkerLock,
  {
    typeName,
    unit,
    span,
    counted,
    approvalSteps,
    recorded,
    ...its
  }: TimeOffToAdd,
  { today, reason }: { today: string; reason?: string },
): Promise<ChangedTimeOff> {
  const row = await trx
    .insertInto("timeOff")
    .values({
      ...its,
      id: newId(),
      workerId: lock.workerId,
      firstDay: span.firstDay,
      lastDay: span.lastDay,
      startsAfternoon: span.startsAfternoon,
      endsMorning: span.endsMorning,
      ...(span.lastDay === null ? { countedTo: today } : {}),
      approvalSteps: approvalSteps && JSON.stringify(approvalSteps),
      ...(recorded && { stepPasses: JSON.stringify(recorded.passes) }),
      ...(its.state === "requested" && { atStepSince: sql<Date>`now()` }),
      createdBy: by,
      updatedBy: by,
    })
    .returning(writtenColumns)
    .executeTakeFirstOrThrow();
  await insertDays(trx, row.id, counted);
  await giveNewDays(trx, row.id, row, today);
  await fixCarryOversOver(trx, lock, [row], today);
  const days = daysShown(row, counted);
  await recordAndAnnounce(
    trx,
    {
      record: "time-off",
      kind: "added",
      by,
      ...(reason ? { reason } : {}),
      before: null,
      after: {
        ...changeFields(row, days, unit),
        ...(recorded?.change && { steps: recorded.change }),
      },
    },
    {
      source: timeSource,
      detailType: timeOffDetailTypes.added,
      detail: {
        id: newId(),
        by,
        timeOff: timeOffRecordOf(
          row,
          days,
          days === null ? null : minutesOf(counted),
        ),
        typeName,
        unit,
      },
    } satisfies TimeOffEvent,
  );
  return { row, days };
}

/** Writes the rows of the `counted` days of the Time off with `id`. */
async function insertDays(
  trx: Transaction<DB>,
  id: string,
  counted: readonly CountedDay[],
) {
  if (counted.length === 0) return;
  await trx
    .insertInto("timeOffDays")
    .values(countedRows(id, counted))
    .execute();
}

/**
 * Fixes again the Carry-overs of the closed Leave years `spans` reach, from
 * the first day of any to the last, Open Absence reaching `today`.
 */
async function fixCarryOversOver(
  trx: Transaction<DB>,
  { workerId }: WorkerLock,
  spans: readonly { firstDay: string; lastDay: string | null }[],
  today: string,
) {
  await fixCarryOversAgain(trx, {
    workerId,
    from: spans.map(({ firstDay }) => firstDay).sort()[0]!,
    to: spans
      .map(({ lastDay }) => lastDay ?? today)
      .sort()
      .at(-1)!,
    cause: carryOverCauses.timeOffChanged,
    today,
  });
}

/**
 * Counts into the Worker's Open Absence, if any, the days of `freed`
 * through its last write that other Time off no longer holds, by the
 * calendar now, once that Time off is cut, cancelled or declined in `trx`:
 * days it ran into and didn't count, which are its own again (ADR 0067), up
 * to the Worker's Leaving date. Days since its last write are worked out on
 * read already.
 */
async function giveBackToOpen(
  trx: Transaction<DB>,
  workerId: string,
  freed: TimeOffSpan,
) {
  const open = await trx
    .selectFrom("timeOff")
    .innerJoin("workerCopies", "workerCopies.id", "timeOff.workerId")
    .leftJoin("occasions", "occasions.id", "timeOff.occasionId")
    .select([
      "timeOff.id",
      "timeOff.typeId",
      "occasions.unit as occasionUnit",
      "occasions.dayCount",
      "occasions.restDay",
      "timeOff.firstDay",
      "timeOff.startsAfternoon",
      "timeOff.countedTo",
      "workerCopies.leavingDate",
      (eb) =>
        eb
          .selectFrom("timeOffDays")
          .select((days) => days.fn.max("date").as("lastCounted"))
          .whereRef("timeOffDays.timeOffId", "=", "timeOff.id")
          .as("lastCounted"),
    ])
    .where("timeOff.workerId", "=", workerId)
    .where("timeOff.state", "=", "recorded")
    .where("timeOff.lastDay", "is", null)
    .executeTakeFirst();
  const writtenTo = open && (open.countedTo ?? open.lastCounted);
  if (!open || !writtenTo) return;
  const from = freed.firstDay > open.firstDay ? freed.firstDay : open.firstDay;
  // Open Absence counts nothing after the Leaving date.
  const through = countedThrough(writtenTo, open.leavingDate);
  const to = freed.lastDay < through ? freed.lastDay : through;
  if (from > to) return;
  const calendar = await calendarFor(trx, workerId, open.firstDay, writtenTo);
  if (!calendar) return;
  const others = await standingWithin(
    trx,
    workerId,
    open.firstDay,
    writtenTo,
    open.id,
  );
  const counted = new Map(
    (await countedOf(trx, open.id)).map(({ date, amount }) => [date, amount]),
  );
  const owed = countOpenAbsence(
    calendar,
    open,
    writtenTo,
    spansOf(others),
    open.occasionUnit === null
      ? await readDatesCountedIn(trx, { workerId, typeId: open.typeId })
      : columnsCountedIn({ ...open, unit: open.occasionUnit }),
  ).days.filter(
    ({ date, amount }) =>
      date >= from && date <= to && (counted.get(date) ?? 0) < amount,
  );
  for (const row of countedRows(open.id, owed)) {
    await trx
      .insertInto("timeOffDays")
      .values(row)
      .onConflict((oc) =>
        oc
          .columns(["timeOffId", "date"])
          .doUpdateSet({ amount: row.amount, minutes: row.minutes }),
      )
      .execute();
  }
}
