// Which of a Worker's Leave years are closed (ADR 0106), and which have ended
// and are still to close, for each Type (ADR 0073).
import { sql, type Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import type { Adjustment } from "../lib/balances.ts";
import type { CarryOver } from "../lib/carry-overs.ts";
import { addDays } from "../lib/days.ts";
import type { EffectivePolicy } from "../lib/effective-policy.ts";
import {
  type LeaveYearBounds,
  leaveYearsEnded,
  leaveYearsOf,
  type StoredLeaveYear,
  type WorkerLeaveYear,
  type WorkerLeaveYears,
} from "../lib/leave-year.ts";
import type { LeaveYear } from "../lib/leave-year-setting.ts";
import { cutFromOf, monthsAfterStartOf } from "./carry-over-rows.server.ts";
import type { readCountingSince } from "./counting-since.server.ts";

/** What a Type's Carry-over stores of a Leave year it closed. */
export type ClosedByType = StoredLeaveYear & Pick<CarryOver, "typeId">;

/**
 * The closed Leave years of the Workers with `workerIds` on `db`, by
 * Worker, one a Type closed each, oldest first: what `leaveYearsOf` takes,
 * where their Carry-overs aren't read whole.
 */
export async function readClosedYears(
  db: Kysely<DB>,
  workerIds: readonly string[],
): Promise<Map<string, ClosedByType[]>> {
  if (workerIds.length === 0) return new Map();
  const rows = await db
    .selectFrom("carryOvers")
    .select([
      "workerId",
      "typeId",
      "yearFirstDay",
      "yearLastDay",
      "cutFromFirstDay",
      "cutFromLastDay",
      "monthsAfterStart",
    ])
    .where("workerId", "=", sql<string>`any(${[...workerIds]}::text[])`)
    .orderBy("anchor")
    .execute();
  const closed = new Map<string, ClosedByType[]>();
  for (const row of rows) {
    const { workerId, typeId, yearFirstDay, yearLastDay } = row;
    closed.set(workerId, [
      ...(closed.get(workerId) ?? []),
      {
        typeId,
        yearFirstDay,
        yearLastDay,
        ...cutFromOf(row),
        ...monthsAfterStartOf(row),
      },
    ]);
  }
  return closed;
}

/**
 * The Leave years of `worker` by `leaveYear`, their Effective Policy's,
 * with those `closed` holds of theirs, as `readClosedYears` read them. The
 * way to a Worker's Leave years where their Carry-overs aren't read whole,
 * so that none forgets the closed ones.
 */
export const leaveYearsBy = (
  closed: ReadonlyMap<string, readonly ClosedByType[]>,
  { id, startDate }: { id: string; startDate: string },
  leaveYear: LeaveYear,
): WorkerLeaveYears =>
  leaveYearsOf({ leaveYear, startDate, carryOvers: closed.get(id) ?? [] });

/** `leaveYearsBy`, reading `worker`'s closed Leave years on `db`. */
export const readLeaveYears = async (
  db: Kysely<DB>,
  worker: { id: string; startDate: string },
  leaveYear: LeaveYear,
) => leaveYearsBy(await readClosedYears(db, [worker.id]), worker, leaveYear);

/** A Worker in use, as making their Carry-overs reads them. */
export interface ClosingWorker {
  id: string;
  country: string;
  accountId: string | null;
  accountArchived: boolean;
  startDate: string;
  /** The day their Length of service counts from, if before the Start date. */
  serviceDate: string | null;
  leavingDate: string | null;
}

/** One of a Worker's Leave years to close, and the Types to close it for. */
export interface YearToClose {
  leaveYear: WorkerLeaveYear;
  typeIds: Set<string>;
}

/**
 * The Leave years of `worker` to close on `today`, oldest first, each with
 * the Types to close it for, as `makeCarryOvers` says, given the years
 * each Type has `closed`.
 */
export function yearsToClose({
  worker,
  policy,
  closed,
  adjustments,
  goLive,
  countingSinceOf,
  today,
}: {
  worker: ClosingWorker;
  policy: EffectivePolicy;
  closed: readonly ClosedByType[];
  adjustments: readonly Adjustment[];
  goLive: string;
  countingSinceOf: Awaited<ReturnType<typeof readCountingSince>>;
  today: string;
}): YearToClose[] {
  const leaveYears = leaveYearsOf({
    leaveYear: policy.leaveYear,
    startDate: worker.startDate,
    carryOvers: closed,
  });
  const lastOf = new Map<string, LeaveYearBounds>(
    closed.map(({ typeId, yearFirstDay: start, yearLastDay: end }) => [
      typeId,
      { start, end },
    ]),
  );
  const employedOn = (day: string) =>
    worker.startDate <= day &&
    (worker.leavingDate === null || worker.leavingDate >= day);
  const toClose = new Map<string, YearToClose>();
  for (const { type, settings, from } of policy.types) {
    if (settings.counting.per !== "leaveYear") continue;
    const since = countingSinceOf(worker, type.id, from);
    for (const leaveYear of leaveYearsEnded(
      leaveYears,
      today,
      lastOf.get(type.id),
    )) {
      const { start, end } = leaveYear.bounds;
      if (end < goLive || (since !== null && end < since)) continue;
      if (!employedOn(addDays(end, 1))) continue;
      // Before they started, it holds nothing to carry but an Adjustment, and
      // closed, would cut down the next Leave year were its start to move.
      const adjusted = adjustments.some(
        ({ typeId, leaveYearStart }) =>
          typeId === type.id &&
          leaveYearStart >= start &&
          leaveYearStart <= end,
      );
      if (worker.startDate > end && !adjusted) continue;
      const year = toClose.get(start) ?? { leaveYear, typeIds: new Set() };
      year.typeIds.add(type.id);
      toClose.set(start, year);
    }
  }
  return [...toClose.values()].sort((a, b) =>
    a.leaveYear.bounds.start < b.leaveYear.bounds.start ? -1 : 1,
  );
}
