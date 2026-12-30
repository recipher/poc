import type { Author, Result } from "@poc/db";
import type { TimeEvent } from "@poc/events";
import { type Publisher, writeThenDrain } from "@poc/events/server";
import type { Kysely } from "kysely";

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
  type TimeOff,
  type OverlappingTimeOff,
  type OutsideEmploymentFailure,
  outsideFailure,
  calendarFor,
  spanOf,
} from "./time-off-core.server.ts";
import { lockedOccasion } from "./occasions.server.ts";
import { requestShown } from "./request-shown.server.ts";
import type { OutsideWindowFailure } from "./own-time-off.server.ts";
import type { TimeOffReads } from "./time-off-reads.server.ts";
import {
  type OwnTimeOffChange,
  type CancelTimeOffResult,
  createTimeOffRewrites,
} from "./time-off-rewrites.server.ts";
import { changeTimeOff, lockedTimeOff } from "./time-off-change.server.ts";

export type CorrectTimeOffResult =
  | Result<
      TimeOff,
      | "notFound"
      | "onlyCutting"
      | "notAllowed"
      | "notASpan"
      | "unchanged"
      | "noWorkingDays"
      | "noDaysCounted"
      | "noHalfDays"
    >
  | { ok: false; failure: "overlaps"; other: OverlappingTimeOff }
  | OutsideWindowFailure
  | OutsideEmploymentFailure;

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

export type Decision = {
  id: string;
  workerId: string;
  /** The request's `shown`, as the Approver's page read it. */
  shown: string;
} & (
  | { decision: "approved"; occasionVersion?: number }
  | { decision: "declined"; reason?: string }
);

export type DecideTimeOffResult = Result<
  TimeOff,
  "notFound" | "notRequested" | "changed" | "occasionChanged"
>;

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
   * Approves or declines the Worker's Requested request, as an Approver, on
   * `today`, by the User, a decline with an optional `reason`. It counts
   * only for the request they were shown: refused as `changed` once its
   * dates or counted days aren't those (ADR 0126), and, approving, as
   * `occasionChanged` once what it's for isn't (ADR 0103), both asked under
   * the Worker's advisory lock.
   */
  decideTimeOff(input: Decision, today: string): Promise<DecideTimeOffResult>;
  /** Each of `decisions` as `decideTimeOff`, whatever comes of the others. */
  decideTimeOffs(
    decisions: readonly Decision[],
    today: string,
  ): Promise<DecideTimeOffResult[]>;
}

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
      return writeThenDrain(
        db,
        publisher,
        async (trx): Promise<DecideTimeOffResult> => {
          const before = await lockedTimeOff(trx, input);
          if (!before) return { ok: false, failure: "notFound" };
          // Decided since it was read, perhaps: ask of the locked row.
          if (before.state !== "requested") {
            return { ok: false, failure: "notRequested" };
          }
          if (requestShown(before, before.counted) !== input.shown) {
            return { ok: false, failure: "changed" };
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
          // Its counted days stay: a Declined request's are frozen.
          const { row, days } = await changeTimeOff(
            trx,
            author,
            before,
            { state: input.decision },
            { today, reason },
          );
          return {
            ok: true,
            value: { ...was, ...spanOf(row), state: row.state, days },
          };
        },
      );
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
