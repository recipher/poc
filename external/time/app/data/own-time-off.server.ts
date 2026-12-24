/**
 * A Worker's own writes to their Time off: entering it (and an Approver
 * recording it for them), changing its dates and cancelling it, as
 * `workerMay` (`app/lib/own-time-off.ts`) lets them.
 */
import { newId, type Author, type Result } from "@poc/db";
import {
  type TimeEvent,
  type TimeOffEvent,
  timeOffDetailTypes,
  timeSource,
} from "@poc/events";
import {
  addToOutbox,
  drainAfterWrite,
  type Publisher,
} from "@poc/events/server";
import { addChange } from "@poc/history";
import { storeKey } from "@poc/tools/keys";
import type { Kysely, Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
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
import {
  countsEveryDay,
  unitOf,
  type ArrivalSetting,
  type Unit,
} from "../lib/policies.ts";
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
import { workingCalendarOf } from "../lib/working-days.ts";
import { carryOverCauses, fixCarryOversAgain } from "./carry-overs.server.ts";
import {
  fixSetting,
  lockedArrival,
  type LockedArrival,
  makeArrival,
  type NewArrival,
  writeArrivalEdit,
} from "./arrivals.server.ts";
import { violates } from "./constraints.server.ts";
import { giveNewDays } from "./days-given.server.ts";
import {
  type OccasionChoice,
  type OccasionFailure,
  occasionFor,
  occasionProblem,
  settingFor,
  settingsToFix,
} from "./occasions.server.ts";
import { createPoliciesData } from "./policies.server.ts";
import type { PoliciesData } from "./policies-data.ts";
import {
  type TimeOff,
  type TimeOffWorker,
  type OverlappingTimeOff,
  type OutsideEmploymentFailure,
  type RecordingOptions,
  writtenColumns,
  minutesOf,
  timeOffRecordOf,
  changeFields,
  backdatingOf,
  outsideFailure,
  noOverlap,
  calendarFor,
  overlapping,
  lockWorker,
  countedRows,
} from "./time-off-core.server.ts";
import {
  createTimeOffReads,
  type TimeOffReads,
} from "./time-off-reads.server.ts";
import {
  type OwnTimeOffChange,
  type CancelTimeOffResult,
  createTimeOffRewrites,
} from "./time-off-rewrites.server.ts";
import { createTimeData, type TimeData } from "./workers.server.ts";

/**
 * Time off a Worker asks for: theirs, of a Type, over a span; for a Type
 * counted per Arrival, against one of their Arrivals (`arrivalId`) or a
 * new one, made with it (`newArrival`), and per Occasion likewise
 * (`occasionId`, `newOccasion`).
 */
export interface NewTimeOff extends TimeOffSpan, OccasionChoice {
  workerId: string;
  typeId: string;
  arrivalId?: string;
  newArrival?: NewArrival;
  /**
   * What the Arrival `arrivalId` becomes, saved with the Time off: its
   * details, shown in "Which Arrival?" once it's no longer shown, put
   * right by whoever may (`arrivalEditProblem`).
   */
  arrivalEdit?: ArrivalFacts;
}

/**
 * Days refused for falling outside the Window of the Arrival they're for:
 * its dates, and which ends fall outside it.
 */
export interface OutsideWindowFailure {
  ok: false;
  failure: "outsideWindow";
  window: WindowDates;
  early: boolean;
  late: boolean;
}

/**
 * What adding Time off did: gave it, or refused it, because Time holds no
 * such Worker (`workerNotFound`) or they're Archived (`workerArchived`);
 * their Effective Policy doesn’t offer the Type (`typeNotOffered`); what
 * it's for doesn't fit how the Type counts (`OccasionFailure`); it
 * counts the Type per Arrival and none is given (`arrivalNeeded`), or
 * doesn't and one is (`notPerArrival`); the Arrival isn't the Worker's
 * (`arrivalNotFound`); its Arrival's details are edited by someone who
 * may not (`arrivalNotEditable`), or to an actual date in the future
 * (`actualInFuture`);
 * it's counted in weeks or calendar days and has a Half day
 * (`noHalfDays`); a day of it falls outside the Arrival's Window
 * (`outsideWindow`); the dates aren't a span (`notASpan`); it starts
 * before the `earliest` day
 * its Type may be backdated to (`tooFarBack`); it counts no Working day
 * (`noWorkingDays`); it shares a half day with `other` Standing Time off
 * (`overlaps`); or a day of it falls before the Worker's Start date
 * (`beforeStartDate`) or after their Leaving date (`afterLeavingDate`).
 */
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
      | OccasionFailure
    >
  | { ok: false; failure: "tooFarBack"; earliest: string }
  | { ok: false; failure: "overlaps"; other: OverlappingTimeOff }
  | OutsideWindowFailure
  | OutsideEmploymentFailure;

/**
 * What a Worker's change to their own Time off did: changed it, or
 * refused it, because the Worker has no such Time off (`notFound`); they
 * may not change it (`notAllowed`); the dates aren't a span
 * (`notASpan`); they change nothing (`unchanged`); they add or move days
 * of Approved Leave, or give back days gone (`notGivingBack`); it would
 * start before the `earliest` day they could have entered it
 * (`tooFarBack`); it would count no Working day (`noWorkingDays`); it
 * would share a half day with `other` Standing Time off (`overlaps`); it
 * would newly cover a day before the Start date or after the Leaving
 * date (`beforeStartDate`, `afterLeavingDate`); or, for leave for an
 * Arrival, it would newly cover a day outside its Window (`outsideWindow`)
 * or, counted in weeks or calendar days, have a Half day (`noHalfDays`).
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
      | "noHalfDays"
    >
  | { ok: false; failure: "tooFarBack"; earliest: string }
  | { ok: false; failure: "overlaps"; other: OverlappingTimeOff }
  | OutsideWindowFailure
  | OutsideEmploymentFailure;

/**
 * How Time off is added for one of Time's Tools that acts (ADR 0094), which
 * first says what it would add and adds it only once the User confirms.
 */
export interface AddingOptions extends RecordingOptions {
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

/**
 * What `addTimeOff` is about to add, for a Tool to say or to compare with
 * what it said: all the write itself goes by, and nothing read beside it.
 */
export interface Adding {
  worker: TimeOffWorker;
  policy: EffectivePolicy;
  /** The Type, as the Worker's Effective Policy offers it. */
  offered: EffectivePolicy["types"][number];
  /** The state it starts in. */
  state: TimeOffState;
  unit: Unit;
  /** The days it counts and passes over, as its rows are written. */
  counted: ReturnType<typeof countTimeOffIn>;
  /**
   * Time's data as the write's transaction reads it, the Worker locked
   * and the Time off not added: what it leaves is read from here.
   */
  time: TimeData;
  timeOff: TimeOffReads;
  policies: PoliciesData;
}

/** What a dry run of a write came to, thrown to roll its transaction back. */
class RolledBack extends Error {
  readonly result: AddTimeOffResult;
  constructor(result: AddTimeOffResult) {
    super("A dry run, rolled back.");
    this.result = result;
  }
}

/** What `createTimeOffData` writes of a Worker's own Time off. */
export interface OwnTimeOffWrites {
  /**
   * Adds Time off the Worker enters themself, on `today`, by the User, as
   * Requested when its Type needs approval and Recorded when it doesn't,
   * with a row per Working day it counts, its Added Change and `Time off
   * added` in the outbox, drained once it commits. Refused as
   * `AddTimeOffResult` says. Takes the Worker's advisory lock. For a Tool,
   * as `AddingOptions` says.
   */
  addTimeOff(
    input: NewTimeOff,
    today: string,
    options?: AddingOptions,
  ): Promise<AddTimeOffResult>;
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
   * frozen, and its days are free again (Open Absence ends today, its
   * days written through today first); with its Edited Change and `Time
   * off changed` in the outbox, whose `before` holds its old state.
   * Refused as `CancelTimeOffResult` says. Takes the Worker's advisory
   * lock.
   */
  cancelOwnTimeOff(
    input: { id: string; workerId: string },
    today: string,
  ): Promise<CancelTimeOffResult>;
}

/**
 * A Worker's own writes, as `author`, reading through `reads`, each
 * draining the outbox to `publisher` once it commits.
 */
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
    async addTimeOff(
      input,
      today,
      { recording = false, toolKey, asShown } = {},
    ) {
      if (spanProblem(input)) return { ok: false, failure: "notASpan" };
      const found = await reads.workerPolicy(input.workerId);
      if (!found) return { ok: false, failure: "workerNotFound" };
      const { worker, policy } = found;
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

      /**
       * The Arrival the Time off is for, made if it's new, the setting it
       * fixes, or has fixed, for the Type, and whether that's still to be
       * fixed; or why it's refused.
       */
      const arrivalFor = async (
        trx: Transaction<DB>,
      ): Promise<
        | {
            arrivalId: string;
            setting: ArrivalSetting;
            /** The days its Adjustments add to the Window's close. */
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

      let announced = false;
      /** Whether the transaction is rolled back once it has run. */
      let dry = false;
      /** Adds it in `trx`, or says why it's refused. */
      const write = async (trx: Transaction<DB>): Promise<AddTimeOffResult> => {
        await lockWorker(trx, worker.id);
        const arrival = await arrivalFor(trx);
        if (arrival && "failure" in arrival) {
          return { ok: false, failure: arrival.failure };
        }
        const its =
          counting.per === "occasion"
            ? await settingFor(
                trx,
                { workerId: worker.id, typeId: input.typeId },
                input,
                settingsToFix(counting, policy, calendar.workingWeek),
              )
            : undefined;
        if (counting.per === "occasion" && !its) {
          return { ok: false, failure: "occasionNotFound" };
        }
        const unit =
          arrival?.setting.unit ?? its?.unit ?? unitOf(offered.settings);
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
        const counted = countTimeOffIn(unit, calendar, input);
        if (counted.total === 0) {
          return { ok: false, failure: "noWorkingDays" };
        }
        const overlap = await refusedOverlap(trx);
        if (overlap) return overlap;
        const state = startingState(offered.settings.approval, recording);
        if (asShown) {
          const shown = await asShown({
            worker,
            policy,
            offered,
            state,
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
        const row = await trx
          .insertInto("timeOff")
          .values({
            id: newId(),
            workerId: worker.id,
            typeId: input.typeId,
            arrivalId,
            occasionId,
            state,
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
          .values(countedRows(row.id, counted.days))
          .execute();
        await giveNewDays(trx, row.id, row, today);
        await fixCarryOversAgain(trx, {
          workerId: worker.id,
          from: input.firstDay,
          to: input.lastDay,
          cause: carryOverCauses.timeOffChanged,
          today,
        });
        await addChange(trx, {
          record: "time-off",
          kind: "added",
          by: author,
          before: null,
          after: changeFields(row, counted.total, unit),
        });
        await addToOutbox(trx, {
          source: timeSource,
          detailType: timeOffDetailTypes.added,
          detail: {
            id: newId(),
            by: author,
            timeOff: timeOffRecordOf(
              row,
              counted.total,
              minutesOf(counted.days),
            ),
            typeName: offered.type.name,
            unit,
          },
        } satisfies TimeOffEvent);
        if (toolKey) {
          await storeKey(trx, {
            ...toolKey,
            userSub: author.id,
            recordId: row.id,
          });
        }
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
            unit,
            arrivalId,
            occasionId,
          },
        };
      };

      let result: AddTimeOffResult;
      try {
        result = await db
          .transaction()
          .execute(async (trx): Promise<AddTimeOffResult> => {
            const written = await write(trx);
            if (dry) throw new RolledBack(written);
            return written;
          });
      } catch (error) {
        if (error instanceof RolledBack) return error.result;
        // The constraint backs up the check above: name what it clashed with.
        if (!violates(error, noOverlap)) throw error;
        const overlap = await refusedOverlap(db);
        if (!overlap) throw error;
        return overlap;
      }
      if (announced) await drainAfterWrite(db, publisher);
      return result;
    },

    async changeOwnTimeOff(input, today) {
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

      return rewriteDates(input, today, was, calendar, (before) =>
        ownChangeProblem(before, input, backdating, today) ||
        before.lastDay === null
          ? "notAllowed"
          : undefined,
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
