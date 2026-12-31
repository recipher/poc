import type { Author, Result } from "@poc/db";
import type { TimeEvent } from "@poc/events";
import { type Publisher, writeThenDrain } from "@poc/events/server";
import { storeKey } from "@poc/tools/keys";
import type { Kysely, Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import {
  type ApprovalStep,
  type ApproverRoles,
  recordingOf,
  type StepsChange,
} from "../lib/approval-steps.ts";
import {
  type CountedIn,
  type CountedInByDate,
  dayCountField,
} from "../lib/day-counts.ts";
import {
  arrivalEditProblem,
  type ArrivalFacts,
  arrivalWindowOf,
  extendedWindow,
  outsideWindowOf,
  type WindowDates,
} from "../lib/arrivals.ts";
import { partsOf } from "../lib/days.ts";
import type { EffectivePolicy } from "../lib/effective-policy.ts";
import type { WorkerLeaveYears } from "../lib/leave-year.ts";
import type { ArrivalSetting } from "../lib/policies.ts";
import { ownChangeProblem, workerMay } from "../lib/own-time-off.ts";
import {
  countTimeOffIn,
  earliestFirstDay,
  outsideEmployment,
  slotsOf,
  spanProblem,
  startingState,
  type TimeOffSpan,
  type TimeOffState,
} from "../lib/time-off.ts";
import { countsEveryDay, type Unit } from "../lib/unit-facts.ts";
import { workingCalendarOf } from "../lib/working-days.ts";
import {
  fixSetting,
  lockedArrival,
  type LockedArrival,
  makeArrival,
  type NewArrival,
  writeArrivalEdit,
} from "./arrivals.server.ts";
import { violates } from "./constraints.server.ts";
import { type DryRunnable, RolledBack } from "./dry-run.server.ts";
import {
  readFirstDayCountedIn,
  readDatesCountedIn,
} from "./counted-in.server.ts";
import {
  type OccasionChoice,
  type OccasionFailure,
  occasionFor,
  occasionProblem,
  settingFor,
} from "./occasions.server.ts";
import { createPoliciesData } from "./policies.server.ts";
import type { PoliciesData } from "./policies-data.ts";
import {
  backdatingOf,
  calendarFor,
  lockWorker,
  noOverlap,
  type OutsideEmploymentFailure,
  outsideFailure,
  overlapping,
  type OverlappingTimeOff,
  countsNothing,
  type TimeOff,
  type TimeOffWorker,
} from "./time-off-core.server.ts";
import {
  createTimeOffReads,
  type TimeOffReads,
} from "./time-off-reads.server.ts";
import {
  type RewrittenTimeOff,
  type OwnTimeOffChange,
  type CancelTimeOffResult,
  createTimeOffRewrites,
} from "./time-off-rewrites.server.ts";
import { readStepsToFollow } from "./approval-workflows.server.ts";
import { createTimeData, type TimeData } from "./workers.server.ts";
import { addNewTimeOff, stepPassedBy } from "./time-off-change.server.ts";

export interface NewTimeOff extends TimeOffSpan, OccasionChoice {
  workerId: string;
  typeId: string;
  arrivalId?: string;
  newArrival?: NewArrival;
  arrivalEdit?: ArrivalFacts;
}

export interface OutsideWindowFailure {
  ok: false;
  failure: "outsideWindow";
  window: WindowDates;
  early: boolean;
  late: boolean;
}

export type AddTimeOffResult =
  | Result<
      TimeOff,
      | "workerNotFound"
      | "workerArchived"
      | "typeNotOffered"
      | "arrivalNeeded"
      | "notPerArrival"
      | "arrivalNotFound"
      | "arrivalNotEditable"
      | "actualInFuture"
      | "noHalfDays"
      | "notASpan"
      | "noWorkingDays"
      | "noDaysCounted"
      | "reasonNeeded"
      | OccasionFailure
    >
  | { ok: false; failure: "tooFarBack"; earliest: string }
  | { ok: false; failure: "overlaps"; other: OverlappingTimeOff }
  | OutsideWindowFailure
  | OutsideEmploymentFailure;

export type ChangeTimeOffResult =
  | Result<
      RewrittenTimeOff,
      | "notFound"
      | "notAllowed"
      | "notASpan"
      | "unchanged"
      | "notGivingBack"
      | "noWorkingDays"
      | "noDaysCounted"
      | "noHalfDays"
      | "reasonNeeded"
      | "needsSteps"
      | "changed"
    >
  | { ok: false; failure: "tooFarBack"; earliest: string }
  | { ok: false; failure: "overlaps"; other: OverlappingTimeOff }
  | OutsideWindowFailure
  | OutsideEmploymentFailure;

/** An Approver recording Time off for a Worker, unbound by its backdating. */
export interface RecordedBy {
  /** What the User is to the Worker, asked of FGA afresh (`approverRolesOf`). */
  roles: ApproverRoles;
  /** Why, for an Administrator whom its first Approval step doesn't name. */
  reason?: string;
}

/**
 * How Time off is added: recorded by an Approver (`recording`), or for one of Time's Tools that acts (ADR 0094), which
 * first says what it would add and adds it only once the User confirms.
 */
export interface AddingOptions {
  recording?: RecordedBy;
  /**
   * The Tool's call that adds it, by its key: stored with the Time off's
   * id in the same transaction, as the Author's, so a key adds Time off
   * once. A key stored already fails the write, which throws.
   */
  toolKey?: { key: string; tool: string };
  /**
   * Asked in the write's transaction, under the Worker's lock, once
   * nothing refuses it and before it's added, with what is about to be
   * added: whether that is what the User was shown. `false` makes it a dry
   * run, so nothing is written, whatever changed between showing it and
   * here: the transaction runs whole and is rolled back, and the result
   * says what adding it would do, with nothing written or announced. A
   * Tool's `propose` asks for a dry run by answering `false` always.
   */
  asShown?: (adding: Adding) => Promise<boolean>;
}

export interface Adding {
  worker: TimeOffWorker;
  policy: EffectivePolicy;
  leaveYears: WorkerLeaveYears;
  offered: EffectivePolicy["types"][number];
  state: TimeOffState;
  /** The Approval steps it's to pass, as it copies them: `null` if none. */
  steps: readonly ApprovalStep[] | null;
  unit: Unit;
  counted: ReturnType<typeof countTimeOffIn>;
  time: TimeData;
  timeOff: TimeOffReads;
  policies: PoliciesData;
}

/**
 * What `by` recording Time off that needs `request`'s steps writes of them:
 * the first passed, or overridden with their reason, if either.
 */
function recordedSteps(
  by: Author,
  request: Parameters<typeof recordingOf>[0],
  { roles, reason: given }: RecordedBy,
) {
  const { first, passing, waitsAt } = recordingOf(request, roles);
  const overrides = passing.may === "override";
  const reason = overrides ? given?.trim() || undefined : undefined;
  if (overrides && reason === undefined) return "reasonNeeded" as const;
  const passes = first !== undefined && passing.may !== "nothing";
  const change: StepsChange | undefined =
    overrides || waitsAt
      ? {
          why: "recorded",
          ...(passes && { passed: true }),
          ...(overrides && { overrode: first?.approvers ?? [] }),
          ...(waitsAt && { waitsFor: waitsAt.approvers }),
        }
      : undefined;
  return {
    state: waitsAt ? ("requested" as const) : ("approved" as const),
    passes: passes ? [stepPassedBy(by, first, reason)] : [],
    ...(change && { change }),
    ...(reason !== undefined && { reason }),
  };
}

export interface OwnTimeOffWrites {
  /**
   * Adds Time off the Worker enters themself, on `today`, by the User, as
   * Requested when its Type needs approval and Recorded when it doesn't,
   * with a row per Working day it counts, its Added Change and `Time off
   * added` in the outbox, drained once it commits. Refused as
   * `AddTimeOffResult` says. Takes the Worker's advisory lock. For a Tool,
   * as `AddingOptions` says. An Approver `recording` it for them passes the
   * first Approval step if it names them, or overrides it as an
   * Administrator, with a reason (`reasonNeeded`), and it's Requested while
   * it waits for any other (`recordingOf`).
   */
  addTimeOff(
    input: NewTimeOff,
    today: string,
    options?: AddingOptions,
  ): Promise<AddTimeOffResult>;
  /**
   * Changes the dates of Time off the Worker changes themself, on `today`,
   * by the User, as `workerMay` lets them: its state stays, but for a
   * request a cut leaves no Approval step (`stepsAfterEdit`), its counted
   * days are rewritten (`correctedDays`), with its Edited Change and `Time
   * off changed` in the outbox, whose `before` holds what it was. Refused
   * as `ChangeTimeOffResult` says. Takes the Worker's advisory lock. A
   * `dryRun` does all of it and rolls it back, so what it answers is what
   * saving would do, with nothing written or announced.
   */
  changeOwnTimeOff(
    input: OwnTimeOffChange,
    today: string,
    options?: DryRunnable,
  ): Promise<ChangeTimeOffResult>;
  cancelOwnTimeOff(
    input: { id: string; workerId: string },
    today: string,
  ): Promise<CancelTimeOffResult>;
}

export function createOwnTimeOffWrites(
  db: Kysely<DB>,
  author: Author,
  publisher: Publisher<TimeEvent>,
  reads: TimeOffReads,
): OwnTimeOffWrites {
  const { rewriteDates, writeCancel } = createTimeOffRewrites(
    db,
    author,
    publisher,
  );
  return {
    async addTimeOff(input, today, { recording, toolKey, asShown } = {}) {
      if (spanProblem(input)) return { ok: false, failure: "notASpan" };
      const found = await reads.workerPolicy(input.workerId);
      if (!found) return { ok: false, failure: "workerNotFound" };
      const { worker, policy, leaveYears } = found;
      if (worker.archived) return { ok: false, failure: "workerArchived" };
      const offered = policy.types.find(({ type }) => type.id === input.typeId);
      if (!offered) return { ok: false, failure: "typeNotOffered" };
      const { counting } = offered.settings;
      const forArrival =
        input.arrivalId !== undefined || input.newArrival !== undefined;
      if (counting.per === "arrival" && !forArrival) {
        return { ok: false, failure: "arrivalNeeded" };
      }
      if (counting.per !== "arrival" && forArrival) {
        return { ok: false, failure: "notPerArrival" };
      }
      const unfit = occasionProblem(counting, input);
      if (unfit) return { ok: false, failure: unfit };
      const outside = outsideEmployment(input, worker);
      if (outside) return outsideFailure(outside);
      const earliest = earliestFirstDay(offered.settings.backdating, today);
      if (!recording && earliest !== undefined && input.firstDay < earliest) {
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
      const calendarInput = await createTimeData(db).workingCalendarInput(
        worker.id,
        years,
      );
      if (!calendarInput) return { ok: false, failure: "workerNotFound" };
      const calendar = workingCalendarOf(calendarInput);

      const refusedOverlap = async (trx: Kysely<DB>) => {
        const other = await overlapping(trx, worker.id, slotsOf(input), today);
        return other
          ? ({ ok: false, failure: "overlaps", other } as const)
          : undefined;
      };

      const arrivalFor = async (
        trx: Transaction<DB>,
      ): Promise<
        | {
            arrivalId: string;
            setting: ArrivalSetting;
            extension: number;
            toFix: boolean;
            dates: { expectedDate: string; actualDate: string | null };
            edit?: { current: LockedArrival; next: ArrivalFacts };
          }
        | {
            failure:
              "arrivalNotFound" | "arrivalNotEditable" | "actualInFuture";
          }
        | undefined
      > => {
        if (counting.per !== "arrival") return undefined;
        const current: ArrivalSetting = {
          unit: counting.unit,
          ...dayCountField(counting.dayCount),
          allowance: counting.allowance,
          allowanceForSeveral: counting.allowanceForSeveral,
          window: counting.window,
          mostBlocks: counting.mostBlocks,
        };
        if (input.arrivalId !== undefined) {
          const found = await lockedArrival(trx, {
            id: input.arrivalId,
            workerId: worker.id,
            typeId: input.typeId,
          });
          if (!found) return { failure: "arrivalNotFound" };
          const edit = input.arrivalEdit;
          const problem =
            edit &&
            arrivalEditProblem(
              found.arrival,
              edit,
              recording ? "approver" : "worker",
              today,
            );
          if (problem === "actualInFuture") return { failure: problem };
          if (problem === "notAllowed") {
            return { failure: "arrivalNotEditable" };
          }
          // Written with the Time off, once nothing refuses it.
          const edited = edit && problem === undefined ? edit : undefined;
          return {
            arrivalId: found.arrival.id,
            setting: found.fixed ?? current,
            extension: found.extension,
            toFix: found.fixed === undefined,
            dates: edited ?? found.arrival,
            ...(edited
              ? { edit: { current: found.arrival, next: edited } }
              : {}),
          };
        }
        return {
          arrivalId: "",
          setting: current,
          extension: 0,
          toFix: true,
          dates: {
            expectedDate: input.newArrival!.expectedDate,
            actualDate: null,
          },
        };
      };

      let dry = false;
      const write = async (trx: Transaction<DB>): Promise<AddTimeOffResult> => {
        const lock = await lockWorker(trx, worker.id);
        const arrival = await arrivalFor(trx);
        if (arrival && "failure" in arrival) {
          return { ok: false, failure: arrival.failure };
        }
        const found = await settingFor(
          trx,
          { workerId: worker.id, typeId: input.typeId },
          input,
          counting,
          policy,
          calendar.workingWeek,
        );
        if (!found.ok) return found;
        const its = found.value;
        const counts: CountedIn =
          arrival?.setting ??
          its ??
          // Under the lock, as a switch into or out of calendar days takes
          // it too, so what's counted is what that sees.
          (await readFirstDayCountedIn(trx, { ...input, workerId: worker.id }));
        // By date, as it may run from a closed Leave year into an open one.
        const countsBy: CountedInByDate =
          arrival || its
            ? counts
            : await readDatesCountedIn(trx, {
                workerId: worker.id,
                typeId: input.typeId,
              });
        const { unit } = counts;
        if (
          countsEveryDay(unit) &&
          (input.startsAfternoon || input.endsMorning)
        ) {
          return { ok: false, failure: "noHalfDays" };
        }
        if (arrival) {
          const window = extendedWindow(
            arrivalWindowOf(arrival.dates, arrival.setting),
            arrival.extension,
          );
          const outsideWindow = outsideWindowOf(input, window);
          if (outsideWindow) {
            return {
              ok: false,
              failure: "outsideWindow",
              window,
              ...outsideWindow,
            };
          }
        }
        const counted = countTimeOffIn(countsBy, calendar, input);
        if (counted.total === 0) {
          return countsNothing(counts);
        }
        const overlap = await refusedOverlap(trx);
        if (overlap) return overlap;
        const steps = offered.settings.approval
          ? await readStepsToFollow(trx, worker.id)
          : null;
        const recorded =
          steps && recording
            ? recordedSteps(
                author,
                { steps, typeId: input.typeId, days: counted.total },
                recording,
              )
            : undefined;
        if (recorded === "reasonNeeded") {
          return { ok: false, failure: recorded };
        }
        const state =
          recorded?.state ?? startingState(offered.settings.approval);
        if (asShown) {
          const shown = await asShown({
            worker,
            policy,
            leaveYears,
            offered,
            state,
            steps,
            unit,
            counted,
            time: createTimeData(trx),
            timeOff: createTimeOffReads(trx, author, publisher),
            policies: createPoliciesData(trx, author, publisher),
          });
          if (!shown) dry = true;
        }
        let arrivalId: string | null = null;
        if (arrival) {
          arrivalId =
            input.newArrival !== undefined && input.arrivalId === undefined
              ? await makeArrival(trx, author, worker.id, input.newArrival)
              : arrival.arrivalId;
          if (arrival.edit) {
            await writeArrivalEdit(
              trx,
              author,
              worker.id,
              arrival.edit.current,
              arrival.edit.next,
            );
          }
          if (arrival.toFix) {
            await fixSetting(trx, arrivalId, input.typeId, arrival.setting);
          }
        }
        const occasionId = its
          ? await occasionFor(trx, author, worker.id, input, its)
          : null;
        const { row, days } = await addNewTimeOff(
          trx,
          author,
          lock,
          {
            typeId: input.typeId,
            typeName: offered.type.name,
            unit,
            state,
            span: {
              firstDay: input.firstDay,
              lastDay: input.lastDay,
              startsAfternoon: input.startsAfternoon,
              endsMorning: input.endsMorning,
            },
            counted: counted.days,
            arrivalId,
            occasionId,
            approvalSteps: steps,
            ...(recorded && { recorded }),
          },
          { today, ...(recorded?.reason && { reason: recorded.reason }) },
        );
        if (toolKey) {
          await storeKey(trx, {
            ...toolKey,
            userSub: author.id,
            recordId: row.id,
          });
        }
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
            days,
            unit,
            arrivalId,
            occasionId,
          },
        };
      };

      try {
        return await writeThenDrain(
          db,
          publisher,
          async (trx): Promise<AddTimeOffResult> => {
            const written = await write(trx);
            if (dry) throw new RolledBack(written);
            return written;
          },
        );
      } catch (error) {
        if (error instanceof RolledBack) {
          return error.result as AddTimeOffResult;
        }
        // The constraint backs up the check above: name what it clashed with.
        if (!violates(error, noOverlap)) throw error;
        const overlap = await refusedOverlap(db);
        if (!overlap) throw error;
        return overlap;
      }
    },

    async changeOwnTimeOff(input, today, options) {
      if (spanProblem(input)) return { ok: false, failure: "notASpan" };
      const current = await reads.ownTimeOff(input.workerId, input.id, today);
      if (!current) return { ok: false, failure: "notFound" };
      const found = await reads.workerPolicy(input.workerId);
      if (!found) return { ok: false, failure: "notFound" };
      const was = current.timeOff;
      const backdating = backdatingOf(found.policy, was.typeId);
      const problem = ownChangeProblem(was, input, backdating, today);
      if (problem?.problem === "tooFarBack") {
        return { ok: false, failure: "tooFarBack", earliest: problem.earliest };
      }
      if (problem) return { ok: false, failure: problem.problem };
      if (was.lastDay === null) return { ok: false, failure: "notAllowed" };
      const outside = outsideEmployment(input, found.worker, {
        firstDay: was.firstDay,
        lastDay: was.lastDay,
      });
      if (outside) return outsideFailure(outside);
      const calendar = await calendarFor(
        db,
        input.workerId,
        was.firstDay < input.firstDay ? was.firstDay : input.firstDay,
        was.lastDay > input.lastDay ? was.lastDay : input.lastDay,
      );
      if (!calendar) return { ok: false, failure: "notFound" };

      return rewriteDates(
        input,
        today,
        was,
        calendar,
        (before) =>
          ownChangeProblem(before, input, backdating, today) ||
          before.lastDay === null
            ? "notAllowed"
            : undefined,
        options,
      );
    },

    async cancelOwnTimeOff(input, today) {
      const current = await reads.ownTimeOff(input.workerId, input.id, today);
      if (!current) return { ok: false, failure: "notFound" };
      const found = await reads.workerPolicy(input.workerId);
      if (!found) return { ok: false, failure: "notFound" };
      const backdating = backdatingOf(found.policy, current.timeOff.typeId);
      return writeCancel(
        input,
        today,
        current.timeOff,
        (before) => workerMay(before, backdating, today).cancel !== undefined,
      );
    },
  };
}
