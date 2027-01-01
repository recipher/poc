/**
 * Open Absence: reporting it, writing it up to today, ending it, and an
 * Approver's correction of its first day (ADRs 0066, 0067).
 * `standing-time-off.server.ts` counts it on read, and
 * `time-off-change.server.ts` gives it back the days other Time off frees.
 */
import type { Author, Result } from "@poc/db";
import type { TimeEvent } from "@poc/events";
import { type Publisher, writeThenDrain } from "@poc/events/server";
import type { Kysely, Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import type { CountedIn, CountedInByDate } from "../lib/day-counts.ts";
import { addDays, dayNumber, isoOf } from "../lib/days.ts";
import {
  correctedDays,
  countOpenAbsence,
  type CountedDay,
  earliestFirstDay,
  halvesOn,
  mayBeOpen,
  type OpenStart,
  outsideEmployment,
  slotsOf,
  isEmptyDay,
  type TimeOffSpan,
  type TimeOffState,
} from "../lib/time-off.ts";
import { countsEveryDay } from "../lib/unit-facts.ts";
import { violates } from "./constraints.server.ts";
import {
  readFirstDayCountedIn,
  readDatesCountedIn,
  readEnteredCountedIn,
} from "./counted-in.server.ts";
import {
  type OccasionChoice,
  type OccasionFailure,
  occasionFor,
  occasionProblem,
  settingFor,
} from "./occasions.server.ts";
import {
  calendarFor,
  countedRows,
  firstSlotOf,
  lockWorker,
  noOverlap,
  oneOpen,
  type OutsideEmploymentFailure,
  outsideFailure,
  overlapping,
  type OverlappingTimeOff,
  countsNothing,
  type RecordingOptions,
  spanOf,
  spansOf,
  standingWithin,
  type TimeOff,
  totalOf,
} from "./time-off-core.server.ts";
import { countedThrough, openSince } from "./standing-time-off.server.ts";
import type { TimeOffReads } from "./time-off-reads.server.ts";
import {
  addNewTimeOff,
  changeTimeOff,
  lockedTimeOff,
} from "./time-off-change.server.ts";

export interface NewOpenAbsence extends OccasionChoice {
  workerId: string;
  typeId: string;
  firstDay: string;
  startsAfternoon: boolean;
}

export type AddOpenAbsenceResult =
  | Result<
      TimeOff & { runsInto: OverlappingTimeOff[] },
      | "workerNotFound"
      | "workerArchived"
      | "typeNotOffered"
      | "notOpenable"
      | "alreadyOpen"
      | "noHalfDays"
      | OccasionFailure
    >
  | { ok: false; failure: "tooFarBack"; earliest: string }
  | { ok: false; failure: "overlaps"; other: OverlappingTimeOff }
  | OutsideEmploymentFailure;

export interface OpenAbsenceEnd {
  id: string;
  workerId: string;
  lastDay: string;
  endsMorning: boolean;
}

export type EndOpenAbsenceResult =
  | Result<
      TimeOff,
      | "notFound"
      | "notAllowed"
      | "notASpan"
      | "emptyDay"
      | "noHalfDays"
      | "noWorkingDays"
      | "noDaysCounted"
    >
  | { ok: false; failure: "overlaps"; other: OverlappingTimeOff }
  | OutsideEmploymentFailure;

export interface OpenAbsenceStart {
  id: string;
  workerId: string;
  firstDay: string;
  startsAfternoon: boolean;
}

export type CorrectOpenAbsenceResult =
  | Result<
      TimeOff,
      | "notFound"
      | "notAllowed"
      | "notOpenable"
      | "noHalfDays"
      | "unchanged"
      | "onlyCutting"
    >
  | { ok: false; failure: "overlaps"; other: OverlappingTimeOff }
  | OutsideEmploymentFailure;

/**
 * Writes the Worker's Standing Open Absence, if any, up to `today` in
 * `trx`, by the calendar as it stands: its days since its last write get
 * their rows, and it's counted to today (ADR 0066). No Change and no
 * Event: it's what a read would have worked out. Call it under the
 * Worker's lock (`lockWorker`), before a calendar change is applied.
 */
export async function writeOpenAbsence(
  trx: Transaction<DB>,
  workerId: string,
  today: string,
): Promise<void> {
  const since = await openSince(trx, workerId, today);
  if (!since) return;
  if (since.days.length > 0) {
    await trx
      .insertInto("timeOffDays")
      .values(countedRows(since.open.id, since.days))
      .execute();
  }
  if (since.open.countedTo === null || since.open.countedTo < today) {
    await trx
      .updateTable("timeOff")
      .set({ countedTo: today })
      .where("id", "=", since.open.id)
      .execute();
  }
}

export interface OpenAbsenceWrites {
  addOpenAbsence(
    input: NewOpenAbsence,
    today: string,
    options?: RecordingOptions,
  ): Promise<AddOpenAbsenceResult>;
  /**
   * Gives the Worker's Open Absence its last day, on `today`, by the User:
   * its rows written through today are kept, the rest of its days counted
   * now, and those past its last day deleted; with its Edited Change and
   * `Time off changed` in the outbox. Refused as `EndOpenAbsenceResult`
   * says. Takes the Worker's advisory lock.
   */
  endOpenAbsence(
    input: OpenAbsenceEnd,
    today: string,
  ): Promise<EndOpenAbsenceResult>;
  /**
   * Moves the first day of the Worker's Open Absence, as an Approver, on
   * `today`, by the User, days gone included: it stays Recorded with no
   * last day; rows of days still covered are kept, days newly covered
   * through its last write counted by the calendar now, less those of the
   * Time off it runs into, and the rest deleted; with its Edited Change and
   * `Time off changed` in the outbox. Only its new first half day must be
   * free (ADR 0067). Refused as `CorrectOpenAbsenceResult` says. Takes the
   * Worker's advisory lock.
   */
  correctOpenAbsence(
    input: OpenAbsenceStart,
    today: string,
  ): Promise<CorrectOpenAbsenceResult>;
}

export function createOpenAbsenceWrites(
  db: Kysely<DB>,
  author: Author,
  publisher: Publisher<TimeEvent>,
  reads: TimeOffReads,
): OpenAbsenceWrites {
  return {
    async addOpenAbsence(input, today, { recording = false } = {}) {
      const found = await reads.workerPolicy(input.workerId);
      if (!found) return { ok: false, failure: "workerNotFound" };
      const { worker, policy } = found;
      if (worker.archived) return { ok: false, failure: "workerArchived" };
      const offered = policy.types.find(({ type }) => type.id === input.typeId);
      if (!offered) return { ok: false, failure: "typeNotOffered" };
      const { counting } = offered.settings;
      const unfit = occasionProblem(counting, input);
      if (unfit) return { ok: false, failure: unfit };
      if (!mayBeOpen(offered.settings.approval, input.firstDay, today)) {
        return { ok: false, failure: "notOpenable" };
      }
      const outside = outsideEmployment(
        { firstDay: input.firstDay, lastDay: input.firstDay },
        worker,
      );
      if (outside) return outsideFailure(outside);
      // It counts nothing after the Leaving date.
      const through = countedThrough(today, worker.leavingDate);
      const earliest = earliestFirstDay(offered.settings.backdating, today);
      if (!recording && earliest !== undefined && input.firstDay < earliest) {
        return { ok: false, failure: "tooFarBack", earliest };
      }
      const calendar = await calendarFor(db, worker.id, input.firstDay, today);
      if (!calendar) return { ok: false, failure: "workerNotFound" };
      const firstSlot = firstSlotOf(input.firstDay, input.startsAfternoon);

      const refused = async (trx: Kysely<DB>) => {
        const already = await trx
          .selectFrom("timeOff")
          .select("id")
          .where("workerId", "=", worker.id)
          .where("state", "=", "recorded")
          .where("lastDay", "is", null)
          .executeTakeFirst();
        if (already) return { ok: false, failure: "alreadyOpen" } as const;
        const other = await overlapping(
          trx,
          worker.id,
          { from: firstSlot, to: firstSlot },
          today,
        );
        return other
          ? ({ ok: false, failure: "overlaps", other } as const)
          : undefined;
      };

      try {
        return await writeThenDrain(
          db,
          publisher,
          async (trx): Promise<AddOpenAbsenceResult> => {
            const lock = await lockWorker(trx, worker.id);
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
              its ??
              (await readFirstDayCountedIn(trx, {
                ...input,
                workerId: worker.id,
              }));
            const countsBy: CountedInByDate =
              its ??
              (await readDatesCountedIn(trx, {
                workerId: worker.id,
                typeId: input.typeId,
              }));
            const { unit } = counts;
            if (countsEveryDay(unit) && input.startsAfternoon) {
              return { ok: false, failure: "noHalfDays" };
            }
            const refusal = await refused(trx);
            if (refusal) return refusal;
            const runsInto = await standingWithin(
              trx,
              worker.id,
              input.firstDay,
              today,
            );
            const counted = countOpenAbsence(
              calendar,
              input,
              through,
              spansOf(runsInto),
              countsBy,
            );
            const occasionId = its
              ? await occasionFor(trx, author, worker.id, input, its)
              : null;
            const { row } = await addNewTimeOff(
              trx,
              author,
              lock,
              {
                typeId: input.typeId,
                typeName: offered.type.name,
                unit,
                state: "recorded",
                span: {
                  firstDay: input.firstDay,
                  lastDay: null,
                  startsAfternoon: input.startsAfternoon,
                  endsMorning: false,
                },
                counted: counted.days,
                arrivalId: null,
                occasionId,
                approvalSteps: null,
              },
              { today },
            );
            return {
              ok: true,
              value: {
                id: row.id,
                workerId: row.workerId,
                typeId: row.typeId,
                typeName: offered.type.name,
                unit,
                arrivalId: null,
                occasionId,
                family: offered.type.family,
                state: row.state,
                firstDay: row.firstDay,
                lastDay: null,
                startsAfternoon: row.startsAfternoon,
                endsMorning: row.endsMorning,
                days: null,
                runsInto,
              },
            };
          },
        );
      } catch (error) {
        // The index backs up the check above.
        if (!violates(error, oneOpen)) throw error;
        return { ok: false, failure: "alreadyOpen" };
      }
    },

    async endOpenAbsence(input, today) {
      const current = await reads.ownTimeOff(input.workerId, input.id, today);
      if (!current) return { ok: false, failure: "notFound" };
      const was = current.timeOff;
      if (was.lastDay !== null || was.state !== "recorded") {
        return { ok: false, failure: "notAllowed" };
      }
      const after: TimeOffSpan = {
        firstDay: was.firstDay,
        lastDay: input.lastDay,
        startsAfternoon: was.startsAfternoon,
        endsMorning: input.endsMorning,
      };
      if (after.lastDay < after.firstDay) {
        return { ok: false, failure: "notASpan" };
      }
      if (countsEveryDay(was.unit) && input.endsMorning) {
        return { ok: false, failure: "noHalfDays" };
      }
      if (isEmptyDay(after)) return { ok: false, failure: "emptyDay" };
      const found = await reads.workerPolicy(input.workerId);
      if (!found) return { ok: false, failure: "notFound" };
      const { leavingDate } = found.worker;
      // It has covered its days to today so far: only days after that are
      // newly covered.
      const outside = outsideEmployment(after, found.worker, {
        firstDay: was.firstDay,
        lastDay: today > was.firstDay ? today : was.firstDay,
      });
      if (outside) return outsideFailure(outside);
      const calendar = await calendarFor(
        db,
        input.workerId,
        was.firstDay,
        input.lastDay > today ? input.lastDay : today,
      );
      if (!calendar) return { ok: false, failure: "notFound" };

      const refusedOverlap = async (trx: Kysely<DB>) => {
        const other = await overlapping(
          trx,
          input.workerId,
          slotsOf(after),
          today,
          input.id,
        );
        return other
          ? ({ ok: false, failure: "overlaps", other } as const)
          : undefined;
      };

      try {
        return await writeThenDrain(
          db,
          publisher,
          async (trx): Promise<EndOpenAbsenceResult> => {
            const before = await lockedTimeOff(trx, input);
            if (!before) return { ok: false, failure: "notFound" };
            if (before.lastDay !== null || before.state !== "recorded") {
              return { ok: false, failure: "notAllowed" };
            }
            const overlap = await refusedOverlap(trx);
            if (overlap) return overlap;
            const { counted, countedTo } = before;
            // Rows written through its last write stay as they are; the
            // days since are counted now, as a read would; those past its
            // last day go (ADR 0066).
            const writtenTo =
              countedTo ?? counted.at(-1)?.date ?? addDays(before.firstDay, -1);
            const recounted = correctedDays(
              { ...after, lastDay: writtenTo, endsMorning: false },
              counted,
              after,
              calendar,
              await readEnteredCountedIn(trx, before, was),
            );
            // Open Absence counts nothing after the Leaving date: of the
            // days counted now, those past it go.
            const written = new Set(counted.map(({ date }) => date));
            const days = recounted.days.filter(
              ({ date }) =>
                leavingDate === null ||
                date <= leavingDate ||
                written.has(date),
            );
            if (totalOf(days) === 0) {
              return countsNothing(was);
            }
            const ended = await changeTimeOff(
              trx,
              author,
              before,
              {
                dates: {
                  span: {
                    ...spanOf(before),
                    lastDay: input.lastDay,
                    endsMorning: input.endsMorning,
                  },
                  counted: days,
                },
              },
              { today },
            );
            return {
              ok: true,
              value: { ...was, ...spanOf(ended.row), days: ended.days },
            };
          },
        );
      } catch (error) {
        // The constraint backs up the check above: name what it clashed with.
        if (!violates(error, noOverlap)) throw error;
        const overlap = await refusedOverlap(db);
        if (!overlap) throw error;
        return overlap;
      }
    },

    async correctOpenAbsence(input, today) {
      const current = await reads.ownTimeOff(input.workerId, input.id, today);
      if (!current) return { ok: false, failure: "notFound" };
      const found = await reads.workerPolicy(input.workerId);
      if (!found) return { ok: false, failure: "notFound" };
      const { worker } = found;
      const was = current.timeOff;
      const isOpen = (row: { state: TimeOffState; lastDay: string | null }) =>
        row.state === "recorded" && row.lastDay === null;
      if (!isOpen(was)) return { ok: false, failure: "notAllowed" };
      if (input.firstDay > today) return { ok: false, failure: "notOpenable" };
      if (countsEveryDay(was.unit) && input.startsAfternoon) {
        return { ok: false, failure: "noHalfDays" };
      }
      const firstSlot = firstSlotOf(input.firstDay, input.startsAfternoon);
      const wasSlot = firstSlotOf(was.firstDay, was.startsAfternoon);
      if (firstSlot === wasSlot) return { ok: false, failure: "unchanged" };
      // An Archived Worker's may be cut, never newly cover a day.
      if (worker.archived && firstSlot < wasSlot) {
        return { ok: false, failure: "onlyCutting" };
      }
      // It has covered its days to today so far: only days before its old
      // first day are newly covered.
      const outside = outsideEmployment(
        { firstDay: input.firstDay, lastDay: input.firstDay },
        worker,
        { firstDay: was.firstDay, lastDay: today },
      );
      if (outside) return outsideFailure(outside);
      const from =
        input.firstDay < was.firstDay ? input.firstDay : was.firstDay;
      const calendar = await calendarFor(db, worker.id, from, today);
      if (!calendar) return { ok: false, failure: "notFound" };

      return writeThenDrain(
        db,
        publisher,
        async (trx): Promise<CorrectOpenAbsenceResult> => {
          const before = await lockedTimeOff(trx, input);
          if (!before) return { ok: false, failure: "notFound" };
          // What it was may have changed since it was read: ask again.
          if (!isOpen(before)) return { ok: false, failure: "notAllowed" };
          const other = await overlapping(
            trx,
            worker.id,
            { from: firstSlot, to: firstSlot },
            today,
            before.id,
          );
          if (other) return { ok: false, failure: "overlaps", other };
          const { counted, countedTo } = before;
          // Rows are written through its last write; days since are
          // worked out on read, so only days up to it are rewritten: those
          // still covered with the same halves kept, those newly covered
          // counted now, less the Time off it runs into, the rest gone
          // (ADR 0066). It counts nothing after the Leaving date.
          const writtenTo = countedTo ?? counted.at(-1)?.date;
          const days: CountedDay[] = [];
          if (writtenTo !== undefined && writtenTo >= input.firstDay) {
            const through = countedThrough(writtenTo, worker.leavingDate);
            const runsInto = await standingWithin(
              trx,
              worker.id,
              input.firstDay,
              writtenTo,
              before.id,
            );
            const fresh = new Map(
              countOpenAbsence(
                calendar,
                input,
                through,
                spansOf(runsInto),
                await readEnteredCountedIn(trx, before, was),
              ).days.map((day) => [day.date, day]),
            );
            const kept = new Map(counted.map((day) => [day.date, day]));
            const span = (start: OpenStart): TimeOffSpan => ({
              ...start,
              lastDay: writtenTo,
              endsMorning: false,
            });
            for (
              let day = dayNumber(input.firstDay);
              day <= dayNumber(writtenTo);
              day++
            ) {
              const date = isoOf(day);
              const wasHalves =
                date >= before.firstDay
                  ? halvesOn(span(before), date)
                  : { morning: false, afternoon: false };
              const isHalves = halvesOn(span(input), date);
              const stillCovered =
                (wasHalves.morning || wasHalves.afternoon) &&
                wasHalves.morning === isHalves.morning &&
                wasHalves.afternoon === isHalves.afternoon;
              const row = stillCovered ? kept.get(date) : fresh.get(date);
              if (row !== undefined) days.push(row);
            }
          }
          const { row } = await changeTimeOff(
            trx,
            author,
            before,
            {
              dates: {
                span: {
                  ...spanOf(before),
                  firstDay: input.firstDay,
                  startsAfternoon: input.startsAfternoon,
                },
                counted: days,
              },
            },
            { today },
          );
          return { ok: true, value: { ...was, ...spanOf(row), days: null } };
        },
      );
    },
  };
}
