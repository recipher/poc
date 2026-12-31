import type { Author, Result } from "@poc/db";
import type { TimeEvent } from "@poc/events";
import { type Publisher, writeThenDrain } from "@poc/events/server";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import {
  addsDays,
  type EditPreview,
  previewOf,
  type ApproverRoles,
  type Extending,
  extendingOf,
  stepsAfterEdit,
} from "../lib/approval-steps.ts";
import type { CountedIn } from "../lib/day-counts.ts";
import {
  arrivalWindowOf,
  extendedWindow,
  outsideWindowOf,
  type WindowDates,
} from "../lib/arrivals.ts";
import { correctedDays, slotsOf, type TimeOffSpan } from "../lib/time-off.ts";
import { countsEveryDay } from "../lib/unit-facts.ts";
import type { WorkingCalendar } from "../lib/working-days.ts";
import { readStepsToFollow } from "./approval-workflows.server.ts";
import { lockedArrival } from "./arrivals.server.ts";
import { violates } from "./constraints.server.ts";
import {
  readEnteredCountedIn,
  readWorkersCountedIn,
} from "./counted-in.server.ts";
import { type DryRunnable, RolledBack } from "./dry-run.server.ts";
import { requestShown } from "./request-shown.server.ts";
import { openSince } from "./standing-time-off.server.ts";
import {
  countsNothing,
  noOverlap,
  overlapping,
  type OverlappingTimeOff,
  requestStepsOf,
  spanOf,
  type TimeOff,
  type WrittenTimeOff,
} from "./time-off-core.server.ts";
import {
  changeTimeOff,
  lockedTimeOff,
  stepPassedBy,
  stepsWriteOf,
  type TimeOffChange,
} from "./time-off-change.server.ts";

export interface OwnTimeOffChange extends TimeOffSpan {
  id: string;
  workerId: string;
  /**
   * What the page last said saving would do was worked out from, as its
   * preview gave it (`RewrittenTimeOff`), or `null` where it said nothing.
   * Left out by what shows nobody a request, so isn't compared.
   */
  shown?: string | null;
}

/** Time off with its dates changed, or what a dry run says it would be. */
export interface RewrittenTimeOff extends TimeOff {
  /** What became of its Approval steps, where it was a request. */
  steps?: EditPreview;
  /** What the request was before, for saving to send back (`requestShown`). */
  shown?: string;
}

export type DatesResult =
  | Result<
      RewrittenTimeOff,
      | "notFound"
      | "notAllowed"
      | "unchanged"
      | "noWorkingDays"
      | "noDaysCounted"
      | "noHalfDays"
      | "reasonNeeded"
      | "needsSteps"
      | "changed"
    >
  | { ok: false; failure: "overlaps"; other: OverlappingTimeOff }
  | {
      ok: false;
      failure: "outsideWindow";
      window: WindowDates;
      early: boolean;
      late: boolean;
    };

export type CancelTimeOffResult = Result<TimeOff, "notFound" | "notAllowed">;

export function createTimeOffRewrites(
  db: Kysely<DB>,
  author: Author,
  publisher: Publisher<TimeEvent>,
) {
  /**
   * Gives the Worker's Time off `was` the dates of `input`, on `today`,
   * when `refusal`, asked of its row once locked, has none: its counted
   * days are rewritten (`correctedDays`) in its unit, and its state stays,
   * but for a request, which starts its Approval steps again if it adds
   * days, and is Approved if a cut leaves it none (`stepsAfterEdit`).
   * Approved Time off that adds days asks the approval of its `corrector`
   * (`extendingOf`), and is refused without one. A request that isn't what
   * the User was `shown` is refused as `changed`;
   * for leave for an Arrival, refused when it newly covers a day outside
   * the Window of the setting its Arrival fixed, or has a Half day in
   * weeks. With its
   * Edited Change and `Time off changed` in the outbox. Takes the Worker's
   * advisory lock. A `dryRun` rolls it all back.
   */
  const rewriteDates = async (
    input: OwnTimeOffChange,
    today: string,
    was: TimeOff,
    calendar: WorkingCalendar,
    refusal: (before: WrittenTimeOff) => "notAllowed" | "unchanged" | undefined,
    {
      dryRun = false,
      corrector,
    }: DryRunnable & {
      corrector?: { roles: ApproverRoles; reason: string | undefined };
    } = {},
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

    try {
      return await writeThenDrain(
        db,
        publisher,
        async (trx): Promise<DatesResult> => {
          const before = await lockedTimeOff(trx, input);
          if (!before) return { ok: false, failure: "notFound" };
          // What it was may have changed since it was read: ask again.
          const refused = refusal(before);
          if (refused) return { ok: false, failure: refused };
          if (before.lastDay === null) {
            return { ok: false, failure: "notAllowed" };
          }
          // Under the lock, by the year it's moved to.
          const counts: CountedIn =
            before.arrivalId !== null || before.occasionId !== null
              ? was
              : (await readWorkersCountedIn(trx, [before.workerId]))({
                  ...before,
                  firstDay: input.firstDay,
                });
          const { unit } = counts;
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
          const corrected = correctedDays(
            { ...before, lastDay: before.lastDay },
            before.counted,
            input,
            calendar,
            await readEnteredCountedIn(trx, before, counts),
          );
          if (corrected.total === 0) {
            return countsNothing(counts);
          }
          const adds = addsDays({ ...before, lastDay: before.lastDay }, input);
          const request = requestStepsOf(before, before.counted);
          let steps: Pick<TimeOffChange, "state" | "steps"> = {};
          let reason: string | undefined;
          let preview: Pick<RewrittenTimeOff, "steps" | "shown"> = {};
          const now = requestShown(before, before.counted, request);
          // One since decided has nothing left to preview, so is refused too.
          const unseen =
            input.shown === null
              ? before.state === "requested"
              : input.shown !== undefined && input.shown !== now;
          if (unseen && !dryRun) return { ok: false, failure: "changed" };
          if (before.state === "requested") {
            const after = stepsAfterEdit(request, {
              addsDays: adds,
              days: corrected.total,
              toFollow: await readStepsToFollow(trx, before.workerId),
            });
            steps = stepsWriteOf(after);
            preview = { steps: previewOf(request, after), shown: now };
          } else if (before.state === "approved" && adds) {
            const extending: Extending = corrector
              ? extendingOf(
                  { ...request, days: corrected.total },
                  corrector.roles,
                )
              : { may: "nothing" };
            if (extending.may === "nothing") {
              return { ok: false, failure: "needsSteps" };
            }
            const { step } = extending;
            if (extending.may === "override") {
              reason = corrector?.reason;
              if (reason === undefined) {
                return { ok: false, failure: "reasonNeeded" };
              }
            }
            steps = {
              steps: {
                passes: step ? [stepPassedBy(author, step, reason)] : [],
                ...(reason !== undefined &&
                  step && {
                    change: { why: "extended", overrode: step.approvers },
                  }),
              },
            };
          }
          const { row, days } = await changeTimeOff(
            trx,
            author,
            before,
            {
              ...steps,
              dates: {
                span: {
                  firstDay: input.firstDay,
                  lastDay: input.lastDay,
                  startsAfternoon: input.startsAfternoon,
                  endsMorning: input.endsMorning,
                },
                counted: corrected.days,
              },
            },
            { today, ...(reason !== undefined && { reason }) },
          );
          const changed: DatesResult = {
            ok: true,
            value: {
              ...was,
              ...spanOf(row),
              state: row.state,
              days,
              unit,
              ...preview,
            },
          };
          if (dryRun) throw new RolledBack(changed);
          return changed;
        },
      );
    } catch (error) {
      if (error instanceof RolledBack) return error.result as DatesResult;
      // The constraint backs up the check above: name what it clashed with.
      if (!violates(error, noOverlap)) throw error;
      const overlap = await refusedOverlap(db);
      if (!overlap) throw error;
      return overlap;
    }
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
    return writeThenDrain(
      db,
      publisher,
      async (trx): Promise<CancelTimeOffResult> => {
        const before = await lockedTimeOff(trx, input);
        if (!before) return { ok: false, failure: "notFound" };
        if (!allowed(before)) return { ok: false, failure: "notAllowed" };
        let change: TimeOffChange = { state: "cancelled" };
        if (before.lastDay === null) {
          // Open Absence can't stand Cancelled with no last day: it ends
          // today, its days written through today, then frozen.
          const since = await openSince(trx, input.workerId, today);
          const fresh = since?.open.id === before.id ? since.days : [];
          change = {
            ...change,
            dates: {
              span: {
                ...spanOf(before),
                lastDay: today < before.firstDay ? before.firstDay : today,
              },
              counted: [...before.counted, ...fresh],
            },
          };
        }
        const { row, days } = await changeTimeOff(trx, author, before, change, {
          today,
          reason,
        });
        return {
          ok: true,
          value: { ...was, ...spanOf(row), state: row.state, days },
        };
      },
    );
  };

  return { rewriteDates, writeCancel };
}
