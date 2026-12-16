// What a receiver does to Time off when what a Worker's Working days rest
// on changes (ADR 0066): writes their Open Absence up to today by the
// calendar as it was, then, once the Copy is applied, counts again the
// days still to come of their Standing Time off, a Recount, all in the
// receiver's own transaction. And what it does when a Worker is Archived:
// cancels their Requested Time off. Each is by System, with a cause from
// `systemCauses`.
import { SYSTEM } from "@poc/db";
import { sql, type Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import { addDays } from "../lib/days.ts";
import {
  type CountedDay,
  countOpenAbsence,
  countTimeOff,
  standingStates,
} from "../lib/time-off.ts";
import { carryOverCauses, fixCarryOversAgain } from "./carry-overs.server.ts";
import { countedThrough, writeOpenAbsence } from "./open-absence.server.ts";
import {
  announceChanged,
  calendarFor,
  countedOf,
  countedRows,
  lockWorker,
  spansOf,
  standingWithin,
  writtenColumns,
} from "./time-off-core.server.ts";

/**
 * The causes System gives for what it does to Time off, as its Changes'
 * and Events' `reason`: a fixed list, worded for the History.
 */
export const systemCauses = {
  holidayChanged: "Holiday changed",
  workingWeekChanged: "Working week changed",
  closureChanged: "Closure changed",
  workedHolidayChanged: "Worked Holiday changed",
  payGroupChanged: "Pay group changed",
  payGroupArchived: "Pay group archived",
  payGroupRestored: "Pay group restored",
  legalEntityArchived: "Legal Entity archived",
  legalEntityRestored: "Legal Entity restored",
  legalEntityCountryChanged: "Legal Entity’s Country changed",
  accountArchived: "Account archived",
  accountRestored: "Account restored",
  countryChanged: "Country changed",
  regionChanged: "Region changed",
  accountChanged: "Account changed",
  workerArchived: "Worker archived",
  holidaysSwitched: "Holidays switched",
  workingPatternChanged: "Working pattern changed",
  standardDayChanged: "Standard day changed",
} as const;

/** A cause System gives. */
export type SystemCause = (typeof systemCauses)[keyof typeof systemCauses];

/** Each cause of a Recount: every System cause but an Archived Worker. */
export type RecountCause = Exclude<SystemCause, "Worker archived">;

/**
 * Takes the lock on each of `workerIds`' Time off (`lockWorker`), in id
 * order so two receivers never wait on each other, and writes each one's
 * Open Absence up to `today` by the calendar as it stands: call it before
 * applying a calendar change, so the change never reaches a day gone.
 */
export async function beforeCalendarChange(
  trx: Transaction<DB>,
  workerIds: readonly string[],
  today: string,
): Promise<void> {
  for (const workerId of [...new Set(workerIds)].sort()) {
    await lockWorker(trx, workerId);
    await writeOpenAbsence(trx, workerId, today);
  }
}

/**
 * Recounts the Standing Time off of `workerIds` with days after `today`,
 * but leave counted in weeks,
 * by the calendar as it now stands in `trx`: rows of days up to today
 * stay, those after are rewritten. Time off whose total changes gets
 * its version bumped, an Edited Change by System with `cause`, and `Time
 * off changed` in the outbox; one whose total doesn't gets neither. Its
 * state stays, Time off left counting 0 too. Call it after
 * `beforeCalendarChange` and applying the Copy, under the same locks.
 * With `typeIds`, only Time off of those Types. Resolves to how many it
 * announced.
 */
export async function recount(
  trx: Transaction<DB>,
  workerIds: readonly string[],
  today: string,
  cause: RecountCause,
  typeIds?: readonly string[],
): Promise<number> {
  if (workerIds.length === 0 || typeIds?.length === 0) return 0;
  const rows = await trx
    .selectFrom("timeOff")
    .innerJoin("types", "types.id", "timeOff.typeId")
    .select(writtenColumns.map((column) => `timeOff.${column}` as const))
    .select("types.name as typeName")
    .where("timeOff.workerId", "in", [...workerIds])
    .where("timeOff.state", "in", standingStates)
    .where("timeOff.lastDay", ">", today)
    .$if(typeIds !== undefined, (qb) =>
      qb.where("timeOff.typeId", "in", [...typeIds!]),
    )
    // Leave counted in weeks counts calendar days: no Recount touches it
    // (ADR 0084).
    .where(({ not, exists, selectFrom }) =>
      not(
        exists(
          selectFrom("arrivalTypes")
            .select("arrivalTypes.unit")
            .whereRef("arrivalTypes.arrivalId", "=", "timeOff.arrivalId")
            .whereRef("arrivalTypes.typeId", "=", "timeOff.typeId")
            .where("arrivalTypes.unit", "=", "weeks"),
        ),
      ),
    )
    .orderBy("timeOff.id")
    .forUpdate()
    .execute();
  const tomorrow = addDays(today, 1);
  let announced = 0;
  for (const { typeName, ...before } of rows) {
    const lastDay = before.lastDay!;
    const calendar = await calendarFor(
      trx,
      before.workerId,
      before.firstDay > tomorrow ? before.firstDay : tomorrow,
      lastDay,
    );
    if (!calendar) continue;
    const counted = await countedOf(trx, before.id);
    const toCome = counted.filter(({ date }) => date > today);
    const fresh = countTimeOff(calendar, { ...before, lastDay }).days.filter(
      ({ date }) => date > today,
    );
    if (JSON.stringify(fresh) === JSON.stringify(toCome)) continue;
    await trx
      .deleteFrom("timeOffDays")
      .where("timeOffId", "=", before.id)
      .where("date", ">", today)
      .execute();
    if (fresh.length > 0) {
      await trx
        .insertInto("timeOffDays")
        .values(countedRows(before.id, fresh))
        .execute();
    }
    const beforeDays = totalOf(counted);
    const afterDays = beforeDays - totalOf(toCome) + totalOf(fresh);
    const beforeMinutes = minutesOf(counted);
    const afterMinutes = beforeMinutes - minutesOf(toCome) + minutesOf(fresh);
    // A day moved without changing either total leaves no Change.
    if (afterDays === beforeDays && afterMinutes === beforeMinutes) continue;
    const after = await trx
      .updateTable("timeOff")
      .set({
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
    });
    announced += 1;
  }
  return announced;
}

/**
 * A receiver's change to a Copy that `workerIds`' Working days rest on, in
 * `trx`: writes their Open Absence up to `today` by the calendar as it was
 * (`beforeCalendarChange`), runs `apply`, then, when it applied and there's
 * a `cause`, Recounts their Time off to come (`recount`). With no `cause`,
 * pass no `workerIds`. Resolves to whether `apply` applied.
 */
export async function recountAround(
  trx: Transaction<DB>,
  {
    workerIds,
    today,
    cause,
  }: {
    workerIds: readonly string[];
    today: string;
    cause: RecountCause | undefined;
  },
  apply: () => Promise<boolean>,
): Promise<boolean> {
  await beforeCalendarChange(trx, workerIds, today);
  const applied = await apply();
  if (applied && cause) await recount(trx, workerIds, today, cause);
  return applied;
}

/**
 * Cancels the Requested Time off of the Worker with `workerId`, who has
 * been Archived, in `trx`, by System with the cause `Worker archived`:
 * its counted days stay, frozen, each with its Edited Change and `Time off
 * changed` in the outbox, whose `before` holds its old state. Approved and
 * Recorded Time off stays. The Carry-overs of a closed Leave year it
 * cancels in are fixed again, on `today`. Takes the Worker's lock.
 * Resolves to how many it cancelled.
 */
export async function cancelRequested(
  trx: Transaction<DB>,
  workerId: string,
  today: string,
): Promise<number> {
  await lockWorker(trx, workerId);
  const rows = await trx
    .selectFrom("timeOff")
    .innerJoin("types", "types.id", "timeOff.typeId")
    .select(writtenColumns.map((column) => `timeOff.${column}` as const))
    .select("types.name as typeName")
    .where("timeOff.workerId", "=", workerId)
    .where("timeOff.state", "=", "requested")
    .orderBy("timeOff.id")
    .forUpdate()
    .execute();
  for (const { typeName, ...before } of rows) {
    const after = await trx
      .updateTable("timeOff")
      .set({
        state: "cancelled",
        version: sql<number>`version + 1`,
        updatedAt: sql<Date>`now()`,
        updatedBy: SYSTEM,
      })
      .where("id", "=", before.id)
      .returning(writtenColumns)
      .executeTakeFirstOrThrow();
    // A Requested request always has a last day: only Recorded is Open.
    const days = totalOf(await countedOf(trx, before.id));
    await announceChanged(trx, SYSTEM, {
      before,
      beforeDays: days,
      after,
      afterDays: days,
      typeName,
      reason: systemCauses.workerArchived,
    });
  }
  if (rows.length > 0) {
    await fixCarryOversAgain(trx, {
      workerId,
      from: rows.map(({ firstDay }) => firstDay).sort()[0]!,
      // A Requested request always has a last day.
      to: rows
        .map(({ lastDay }) => lastDay!)
        .sort()
        .at(-1)!,
      cause: carryOverCauses.timeOffChanged,
      today,
    });
  }
  return rows.length;
}

/** The total minutes of counted days. */
const minutesOf = (days: readonly { minutes: number }[]) =>
  days.reduce((total, { minutes }) => total + minutes, 0);

/** The total of counted days. */
const totalOf = (days: readonly { amount: number }[]) =>
  days.reduce((total, { amount }) => total + amount, 0);

/**
 * Recounts, in `trx`, every counted day of the Standing Time off of the
 * Worker with `workerId` from `from` up to, not including, `to` (or with
 * no end), days gone included, by the calendar as it now stands: the span
 * a change to their Working patterns affects (ADR 0066), the one Recount
 * that reaches days gone. Leave counted in weeks is never touched. Days
 * outside the span keep their rows. Time off whose total changes gets its
 * version bumped, an Edited Change by System with the cause `Working
 * pattern changed`, and `Time off changed` in the outbox, keeping its
 * state; Open Absence, whose days have no total yet, just has its rows
 * rewritten through its last write. The Carry-overs of the closed Leave
 * years the span reaches are fixed again, as the pattern pro-rates their
 * Allowances. Call it after the change,
 * under the Worker's lock, their Open Absence written up to `today` first.
 * Resolves to how many Time off it announced.
 */
export async function recountPatternSpan(
  trx: Transaction<DB>,
  {
    workerId,
    from,
    to,
    today,
  }: { workerId: string; from: string; to: string | null; today: string },
): Promise<number> {
  const inSpan = (date: string) => date >= from && (to === null || date < to);
  const rows = await trx
    .selectFrom("timeOff")
    .innerJoin("types", "types.id", "timeOff.typeId")
    .innerJoin("workerCopies", "workerCopies.id", "timeOff.workerId")
    .select(writtenColumns.map((column) => `timeOff.${column}` as const))
    .select(["types.name as typeName", "workerCopies.leavingDate"])
    .where("timeOff.workerId", "=", workerId)
    .where("timeOff.state", "in", standingStates)
    .$if(to !== null, (query) => query.where("timeOff.firstDay", "<", to!))
    .where((eb) =>
      eb.or([
        eb("timeOff.lastDay", "is", null),
        eb("timeOff.lastDay", ">=", from),
      ]),
    )
    // Leave counted in weeks counts calendar days: no Recount touches it
    // (ADR 0084).
    .where(({ not, exists, selectFrom }) =>
      not(
        exists(
          selectFrom("arrivalTypes")
            .select("arrivalTypes.unit")
            .whereRef("arrivalTypes.arrivalId", "=", "timeOff.arrivalId")
            .whereRef("arrivalTypes.typeId", "=", "timeOff.typeId")
            .where("arrivalTypes.unit", "=", "weeks"),
        ),
      ),
    )
    .orderBy("timeOff.id")
    .forUpdate()
    .execute();
  let announced = 0;
  let latest: string | undefined;
  for (const { typeName, leavingDate, ...before } of rows) {
    const through = before.lastDay ?? countedThrough(today, leavingDate);
    if (through < before.firstDay) continue;
    const calendar = await calendarFor(trx, workerId, before.firstDay, through);
    if (!calendar) continue;
    const counted = await countedOf(trx, before.id);
    const held = counted.filter(({ date }) => inSpan(date));
    let fresh: CountedDay[];
    if (before.lastDay === null) {
      const runsInto = await standingWithin(
        trx,
        workerId,
        before.firstDay,
        through,
        before.id,
      );
      fresh = countOpenAbsence(
        calendar,
        before,
        through,
        spansOf(runsInto),
      ).days;
    } else {
      fresh = countTimeOff(calendar, {
        ...before,
        lastDay: before.lastDay,
      }).days;
    }
    fresh = fresh.filter(({ date }) => inSpan(date));
    if (JSON.stringify(fresh) === JSON.stringify(held)) continue;
    await trx
      .deleteFrom("timeOffDays")
      .where("timeOffId", "=", before.id)
      .where("date", ">=", from)
      .$if(to !== null, (query) => query.where("date", "<", to!))
      .execute();
    if (fresh.length > 0) {
      await trx
        .insertInto("timeOffDays")
        .values(countedRows(before.id, fresh))
        .execute();
    }
    const last = [...held, ...fresh]
      .map(({ date }) => date)
      .sort()
      .at(-1);
    if (last !== undefined && (latest === undefined || last > latest)) {
      latest = last;
    }
    // Open Absence has no total until it ends.
    if (before.lastDay === null) continue;
    const beforeDays = totalOf(counted);
    const afterDays = beforeDays - totalOf(held) + totalOf(fresh);
    const beforeMinutes = minutesOf(counted);
    const afterMinutes = beforeMinutes - minutesOf(held) + minutesOf(fresh);
    // A day moved without changing either total leaves no Change.
    if (afterDays === beforeDays && afterMinutes === beforeMinutes) continue;
    const after = await trx
      .updateTable("timeOff")
      .set({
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
      reason: systemCauses.workingPatternChanged,
      beforeMinutes,
    });
    announced += 1;
  }
  // The pattern pro-rates the Allowances of the whole span too, so every
  // closed Leave year it reaches is fixed again, days changed or not.
  const spanEnd = to === null ? undefined : addDays(to, -1);
  await fixCarryOversAgain(trx, {
    workerId,
    from,
    to:
      spanEnd === undefined
        ? "9999-12-31"
        : latest !== undefined && latest > spanEnd
          ? latest
          : spanEnd,
    cause: carryOverCauses.workingPatternChanged,
    today,
  });
  return announced;
}
