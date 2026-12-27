/**
 * An Approver's writes to a Worker's Time off: correcting its dates,
 * cancelling it and deciding a request. Who may is the caller's to ask
 * (`can_decide_time`).
 */
import type { Author, Result } from "@poc/db";
import type { TimeEvent } from "@poc/events";
import { drainAfterWrite, type Publisher } from "@poc/events/server";
import { sql, type Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import {
  outsideEmployment,
  slotsOf,
  spanProblem,
  standingStates,
  type TimeOffSpan,
  type TimeOffState,
} from "../lib/time-off.ts";
import {
  carryOverCauses,
  fixCarryOversAgain,
} from "./carry-overs-fixed-again.server.ts";
import {
  type TimeOff,
  type OverlappingTimeOff,
  type OutsideEmploymentFailure,
  writtenColumns,
  outsideFailure,
  calendarFor,
  lockedRow,
  announceChanged,
  lockWorker,
} from "./time-off-core.server.ts";
import { giveBackToOpen } from "./open-absence.server.ts";
import { lockedOccasion } from "./occasions.server.ts";
import type { OutsideWindowFailure } from "./own-time-off.server.ts";
import type { TimeOffReads } from "./time-off-reads.server.ts";
import {
  type OwnTimeOffChange,
  type CancelTimeOffResult,
  createTimeOffRewrites,
} from "./time-off-rewrites.server.ts";

/**
 * What an Approver's correction of a Worker's Time off did: changed its
 * dates, its state staying, or refused it, because the Worker has no such
 * Time off (`notFound`); they're Archived and it would newly cover a day
 * (`onlyCutting`); it isn't Standing Time off with a last day
 * (`notAllowed`: Open Absence is ended, or its first day corrected,
 * instead); the dates aren't a span (`notASpan`); they change nothing
 * (`unchanged`); it would count no Working day (`noWorkingDays`); it
 * would share a half day with `other` Standing Time off (`overlaps`); or
 * it would newly cover a day before the Start date or after the Leaving
 * date (`beforeStartDate`, `afterLeavingDate`); or, for leave for an
 * Arrival, newly cover a day outside its Window (`outsideWindow`) or,
 * counted in weeks or calendar days, have a Half day (`noHalfDays`).
 */
export type CorrectTimeOffResult =
  | Result<
      TimeOff,
      | "notFound"
      | "onlyCutting"
      | "notAllowed"
      | "notASpan"
      | "unchanged"
      | "noWorkingDays"
      | "noHalfDays"
    >
  | { ok: false; failure: "overlaps"; other: OverlappingTimeOff }
  | OutsideWindowFailure
  | OutsideEmploymentFailure;

/**
 * Why an Approver can't correct `timeOff` to `span`: it isn't Standing
 * with a last day (`notAllowed`), or the dates are its own (`unchanged`).
 */
function correctionProblem(
  timeOff: {
    state: TimeOffState;
    firstDay: string;
    lastDay: string | null;
    startsAfternoon: boolean;
    endsMorning: boolean;
  },
  span: TimeOffSpan,
) {
  if (
    timeOff.lastDay === null ||
    !(standingStates as readonly string[]).includes(timeOff.state)
  ) {
    return "notAllowed" as const;
  }
  const before = slotsOf({ ...timeOff, lastDay: timeOff.lastDay });
  const after = slotsOf(span);
  return before.from === after.from && before.to === after.to
    ? ("unchanged" as const)
    : undefined;
}

/**
 * An Approver's decision on a Worker's request: approved, carrying no
 * reason, but, for an Occasion, its `version` as the Approver saw it; or
 * declined, with an optional reason.
 */
export type Decision =
  | {
      id: string;
      workerId: string;
      decision: "approved";
      occasionVersion?: number;
    }
  | { id: string; workerId: string; decision: "declined"; reason?: string };

/**
 * What deciding a request did: decided it, or refused, as the Worker has
 * no such Time off (`notFound`) or it isn't Requested (`notRequested`),
 * decided already or never needing it; or, approving it, its Occasion isn't
 * at the version given, or none was (`occasionChanged`, ADR 0103).
 */
export type DecideTimeOffResult = Result<
  TimeOff,
  "notFound" | "notRequested" | "occasionChanged"
>;

/** What `createTimeOffData` writes as an Approver. */
export interface ApproverTimeOffWrites {
  /**
   * Corrects the dates of the Worker's Standing Time off, as an Approver,
   * on `today`, by the User, days gone included: its state stays, rows of
   * days still covered are kept, days newly covered counted by the
   * calendar now and the rest deleted (`correctedDays`), with its Edited
   * Change and `Time off changed` in the outbox, whose `before` holds what
   * it was. Refused as `CorrectTimeOffResult` says. Takes the Worker's
   * advisory lock.
   */
  correctTimeOff(
    input: OwnTimeOffChange,
    today: string,
  ): Promise<CorrectTimeOffResult>;
  /**
   * Cancels the Worker's Approved or Recorded Time off, as an Approver, at
   * any time, on `today`, by the User, with an optional `reason`, kept in
   * its History and its Event: as `cancelOwnTimeOff` does, whatever the
   * Type's backdating. A Requested request is declined, not cancelled
   * (`notAllowed`). An Archived Worker's may be cancelled. Takes the
   * Worker's advisory lock.
   */
  cancelTimeOff(
    input: { id: string; workerId: string; reason?: string },
    today: string,
  ): Promise<CancelTimeOffResult>;
  /**
   * Decides the Worker's Requested request, as an Approver, on `today`,
   * by the User:
   * once, to Approved or Declined, whether or not its dates have passed.
   * Its counted days stay, with its Edited Change, a decline's reason in
   * it, and `Time off changed` in the outbox, whose `before` holds
   * `requested`. Who may decide is the caller's to ask (`can_decide_time`).
   * Refused as `DecideTimeOffResult` says. Takes the Worker's advisory
   * lock.
   */
  decideTimeOff(input: Decision, today: string): Promise<DecideTimeOffResult>;
  /**
   * Decides each of `decisions` as `decideTimeOff` does, one after
   * another, each its own write with its own Change and Event, as
   * "Approve all" and "Decline all" on an Arrival's card do: one refused,
   * withdrawn or decided meanwhile, leaves the rest decided. Results come
   * in the order of `decisions`.
   */
  decideTimeOffs(
    decisions: readonly Decision[],
    today: string,
  ): Promise<DecideTimeOffResult[]>;
}

/**
 * An Approver's writes, as `author`, reading through `reads`, each
 * draining the outbox to `publisher` once it commits.
 */
export function createApproverTimeOffWrites(
  db: Kysely<DB>,
  author: Author,
  publisher: Publisher<TimeEvent>,
  reads: TimeOffReads,
): ApproverTimeOffWrites {
  const { rewriteDates, writeCancel } = createTimeOffRewrites(
    db,
    author,
    publisher,
  );
  const writes: ApproverTimeOffWrites = {
    async correctTimeOff(input, today) {
      if (spanProblem(input)) return { ok: false, failure: "notASpan" };
      const current = await reads.ownTimeOff(input.workerId, input.id, today);
      if (!current) return { ok: false, failure: "notFound" };
      const found = await reads.workerPolicy(input.workerId);
      if (!found) return { ok: false, failure: "notFound" };
      const was = current.timeOff;
      const problem = correctionProblem(was, input);
      if (problem) return { ok: false, failure: problem };
      // An Archived Worker's Time off may be cut, never newly cover a day.
      if (found.worker.archived && was.lastDay !== null) {
        const before = slotsOf({ ...was, lastDay: was.lastDay });
        const after = slotsOf(input);
        if (after.from < before.from || after.to > before.to) {
          return { ok: false, failure: "onlyCutting" };
        }
      }
      // Days it already covers outside the Worker's dates stay; it can't
      // newly cover any.
      const outside = outsideEmployment(input, found.worker, {
        firstDay: was.firstDay,
        lastDay: was.lastDay ?? was.firstDay,
      });
      if (outside) return outsideFailure(outside);
      const calendar = await calendarFor(
        db,
        input.workerId,
        was.firstDay < input.firstDay ? was.firstDay : input.firstDay,
        was.lastDay! > input.lastDay ? was.lastDay! : input.lastDay,
      );
      if (!calendar) return { ok: false, failure: "notFound" };
      return rewriteDates(input, today, was, calendar, (before) =>
        correctionProblem(before, input),
      );
    },

    async cancelTimeOff({ reason, ...input }, today) {
      const current = await reads.ownTimeOff(input.workerId, input.id, today);
      if (!current) return { ok: false, failure: "notFound" };
      return writeCancel(
        input,
        today,
        current.timeOff,
        ({ state }) => state === "approved" || state === "recorded",
        reason?.trim() || undefined,
      );
    },

    async decideTimeOff(input, today) {
      const current = await reads.ownTimeOff(input.workerId, input.id, today);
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
          if (input.decision === "approved" && before.occasionId !== null) {
            const occasion = await lockedOccasion(trx, {
              id: before.occasionId,
              workerId: input.workerId,
            });
            if (occasion?.version !== input.occasionVersion) {
              return { ok: false, failure: "occasionChanged" };
            }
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
          // Its counted days stay: a Declined request's frozen, and free
          // again for the Open Absence that ran into them.
          if (input.decision === "declined" && before.lastDay !== null) {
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

    async decideTimeOffs(decisions, today) {
      const results: DecideTimeOffResult[] = [];
      for (const decision of decisions) {
        results.push(await writes.decideTimeOff(decision, today));
      }
      return results;
    },
  };
  return writes;
}
