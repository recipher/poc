/**
 * The writes a Worker's own changes and an Approver's share: rewriting
 * Time off's dates, and cancelling it.
 */
import type { Author, Result } from "@poc/db";
import type { TimeEvent } from "@poc/events";
import { drainAfterWrite, type Publisher } from "@poc/events/server";
import { sql, type Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import {
  arrivalWindowOf,
  extendedWindow,
  outsideWindowOf,
  type WindowDates,
} from "../lib/arrivals.ts";
import { countsEveryDay } from "../lib/policies.ts";
import { correctedDays, slotsOf, type TimeOffSpan } from "../lib/time-off.ts";
import type { WorkingCalendar } from "../lib/working-days.ts";
import {
  carryOverCauses,
  fixCarryOversAgain,
} from "./carry-overs-fixed-again.server.ts";
import { lockedArrival } from "./arrivals.server.ts";
import { violates } from "./constraints.server.ts";
import { moveDaysGiven } from "./days-given.server.ts";
import { giveBackToOpen } from "./open-absence.server.ts";
import { openSince } from "./standing-time-off.server.ts";
import {
  type TimeOff,
  type OverlappingTimeOff,
  writtenColumns,
  type WrittenTimeOff,
  spanOf,
  totalOf,
  noOverlap,
  countedOf,
  countedRows,
  overlapping,
  lockedRow,
  announceChanged,
  lockWorker,
} from "./time-off-core.server.ts";

/** A change a Worker makes to their own Time off's dates. */
export interface OwnTimeOffChange extends TimeOffSpan {
  id: string;
  workerId: string;
}

/** What rewriting Time off's dates did, as both kinds of change share it. */
export type DatesResult =
  | Result<
      TimeOff,
      "notFound" | "notAllowed" | "unchanged" | "noWorkingDays" | "noHalfDays"
    >
  | { ok: false; failure: "overlaps"; other: OverlappingTimeOff }
  | {
      ok: false;
      failure: "outsideWindow";
      window: WindowDates;
      early: boolean;
      late: boolean;
    };

/**
 * What a Worker cancelling their own Time off did: cancelled it, or
 * refused, as they have no such Time off (`notFound`) or may not cancel
 * it (`notAllowed`).
 */
export type CancelTimeOffResult = Result<TimeOff, "notFound" | "notAllowed">;

/**
 * Rewriting dates and cancelling, as `author`, each draining the outbox
 * to `publisher` once it commits.
 */
export function createTimeOffRewrites(
  db: Kysely<DB>,
  author: Author,
  publisher: Publisher<TimeEvent>,
) {
  /**
   * Gives the Worker's Time off `was` the dates of `input`, on `today`,
   * when `refusal`, asked of its row once locked, has none: its state
   * stays, its counted days are rewritten (`correctedDays`) in its unit;
   * for leave for an Arrival, refused when it newly covers a day outside
   * the Window of the setting its Arrival fixed, or has a Half day in
   * weeks. With its
   * Edited Change and `Time off changed` in the outbox. Takes the Worker's
   * advisory lock.
   */
  const rewriteDates = async (
    input: OwnTimeOffChange,
    today: string,
    was: TimeOff,
    calendar: WorkingCalendar,
    refusal: (before: WrittenTimeOff) => "notAllowed" | "unchanged" | undefined,
  ): Promise<DatesResult> => {
    const refusedOverlap = async (trx: Kysely<DB>) => {
      const other = await overlapping(
        trx,
        input.workerId,
        slotsOf(input),
        today,
        input.id,
        was.lastDay === null
          ? undefined
          : slotsOf({ ...was, lastDay: was.lastDay }),
      );
      return other
        ? ({ ok: false, failure: "overlaps", other } as const)
        : undefined;
    };

    let announced = false;
    let result: DatesResult;
    try {
      result = await db
        .transaction()
        .execute(async (trx): Promise<DatesResult> => {
          await lockWorker(trx, input.workerId);
          const before = await lockedRow(trx, input);
          if (!before) return { ok: false, failure: "notFound" };
          // What it was may have changed since it was read: ask again.
          const refused = refusal(before);
          if (refused) return { ok: false, failure: refused };
          if (before.lastDay === null) {
            return { ok: false, failure: "notAllowed" };
          }
          const unit = was.unit;
          if (
            countsEveryDay(unit) &&
            (input.startsAfternoon || input.endsMorning)
          ) {
            return { ok: false, failure: "noHalfDays" };
          }
          if (before.arrivalId !== null) {
            const found = await lockedArrival(trx, {
              id: before.arrivalId,
              workerId: input.workerId,
              typeId: before.typeId,
            });
            if (found?.fixed) {
              const window = extendedWindow(
                arrivalWindowOf(found.arrival, found.fixed),
                found.extension,
              );
              const outside = outsideWindowOf(input, window, {
                firstDay: before.firstDay,
                lastDay: before.lastDay,
              });
              if (outside) {
                return {
                  ok: false,
                  failure: "outsideWindow",
                  window,
                  ...outside,
                };
              }
            }
          }
          const overlap = await refusedOverlap(trx);
          if (overlap) return overlap;
          const counted = await countedOf(trx, before.id);
          const corrected = correctedDays(
            { ...before, lastDay: before.lastDay },
            counted,
            input,
            calendar,
            unit,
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
            .values(countedRows(before.id, corrected.days))
            .execute();
          await moveDaysGiven(trx, before.id, before, after, today);
          await giveBackToOpen(trx, input.workerId, {
            ...before,
            lastDay: before.lastDay,
          });
          await fixCarryOversAgain(trx, {
            workerId: input.workerId,
            from:
              before.firstDay < input.firstDay
                ? before.firstDay
                : input.firstDay,
            to: before.lastDay > input.lastDay ? before.lastDay : input.lastDay,
            cause: carryOverCauses.timeOffChanged,
            today,
          });
          await announceChanged(trx, author, {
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
      if (!violates(error, noOverlap)) throw error;
      const overlap = await refusedOverlap(db);
      if (!overlap) throw error;
      return overlap;
    }
    if (announced) await drainAfterWrite(db, publisher);
    return result;
  };

  /**
   * Cancels the Worker's Time off `was`, on `today`, by the User, with
   * `reason` if given, when `allowed`, asked of its row once locked: its
   * counted days stay, frozen, and its days are free again. Open Absence
   * is given today as its last day, its days written through today first.
   * With its Edited Change and `Time off changed` in the outbox, whose
   * `before` holds its old state. Takes the Worker's advisory lock.
   */
  const writeCancel = async (
    input: { id: string; workerId: string },
    today: string,
    was: TimeOff,
    allowed: (before: WrittenTimeOff) => boolean,
    reason?: string,
  ): Promise<CancelTimeOffResult> => {
    let announced = false;
    const result = await db
      .transaction()
      .execute(async (trx): Promise<CancelTimeOffResult> => {
        await lockWorker(trx, input.workerId);
        const before = await lockedRow(trx, input);
        if (!before) return { ok: false, failure: "notFound" };
        if (!allowed(before)) return { ok: false, failure: "notAllowed" };
        let days = was.days;
        let lastDay = before.lastDay;
        if (before.lastDay === null) {
          // Open Absence can't stand Cancelled with no last day: it ends
          // today, its days written through today, then frozen.
          const since = await openSince(trx, input.workerId, today);
          const fresh = since?.open.id === before.id ? since.days : [];
          if (fresh.length > 0) {
            await trx
              .insertInto("timeOffDays")
              .values(countedRows(before.id, fresh))
              .execute();
          }
          days = totalOf(await countedOf(trx, before.id));
          lastDay = today < before.firstDay ? before.firstDay : today;
        }
        const after = await trx
          .updateTable("timeOff")
          .set({
            state: "cancelled",
            lastDay,
            countedTo: null,
            version: sql<number>`version + 1`,
            updatedAt: sql<Date>`now()`,
            updatedBy: author,
          })
          .where("id", "=", before.id)
          .returning(writtenColumns)
          .executeTakeFirstOrThrow();
        if (before.lastDay === null) {
          // Its days after its new last day are gone.
          await moveDaysGiven(trx, before.id, before, after, today);
        } else {
          await giveBackToOpen(trx, input.workerId, {
            ...before,
            lastDay: before.lastDay,
          });
        }
        await fixCarryOversAgain(trx, {
          workerId: input.workerId,
          from: before.firstDay,
          to: before.lastDay ?? today,
          cause: carryOverCauses.timeOffChanged,
          today,
        });
        await announceChanged(trx, author, {
          before,
          beforeDays: before.lastDay === null ? null : days,
          after,
          afterDays: days,
          typeName: was.typeName,
          ...(reason ? { reason } : {}),
        });
        announced = true;
        return {
          ok: true,
          value: { ...was, ...spanOf(after), state: after.state, days },
        };
      });
    if (announced) await drainAfterWrite(db, publisher);
    return result;
  };

  return { rewriteDates, writeCancel };
}
