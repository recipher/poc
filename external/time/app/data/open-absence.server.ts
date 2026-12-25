/**
 * Open Absence: reporting it, counting it on read and writing it up to
 * today, giving it back the days other Time off frees, ending it, and an
 * Approver's correction of its first day (ADRs 0066, 0067).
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
import { sql, type Kysely, type Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import { addDays, dayNumber, isoOf } from "../lib/days.ts";
import { countsEveryDay, unitOf } from "../lib/policies.ts";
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
  spanProblem,
  type TimeOffSpan,
  type TimeOffState,
} from "../lib/time-off.ts";
import {
  carryOverCauses,
  fixCarryOversAgain,
} from "./carry-overs-fixed-again.server.ts";
import { violates } from "./constraints.server.ts";
import { giveNewDays, moveDaysGiven } from "./days-given.server.ts";
import {
  type OccasionChoice,
  type OccasionFailure,
  occasionFor,
  occasionProblem,
  settingFor,
} from "./occasions.server.ts";
import {
  type TimeOff,
  type OverlappingTimeOff,
  type OutsideEmploymentFailure,
  type RecordingOptions,
  writtenColumns,
  timeOffRecordOf,
  changeFields,
  spanOf,
  totalOf,
  outsideFailure,
  noOverlap,
  oneOpen,
  firstSlotOf,
  calendarFor,
  countedOf,
  countedRows,
  standingWithin,
  spansOf,
  overlapping,
  lockedRow,
  announceChanged,
  lockWorker,
} from "./time-off-core.server.ts";
import type { TimeOffReads } from "./time-off-reads.server.ts";

/**
 * Open Absence a Worker reports: theirs, of a Type, from a first day,
 * perhaps its afternoon, with no last day yet; for a Type counted per
 * Occasion, for one of theirs or a new one, as `NewTimeOff` is.
 */
export interface NewOpenAbsence extends OccasionChoice {
  workerId: string;
  typeId: string;
  firstDay: string;
  startsAfternoon: boolean;
}

/**
 * What reporting Open Absence did: recorded it, with the Standing Time
 * off it has run into so far (`runsInto`), whose days it doesn't count; or
 * refused it as `AddTimeOffResult` does, or because its Type needs
 * approval or it starts after today (`notOpenable`), or the Worker has
 * Open Absence already (`alreadyOpen`). Only its first half day must be
 * free (ADR 0067), and only its first day must fall between the Start
 * date and the Leaving date: it counts nothing after the Leaving date.
 */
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

/** The last day given to a Worker's Open Absence, perhaps at midday. */
export interface OpenAbsenceEnd {
  id: string;
  workerId: string;
  lastDay: string;
  endsMorning: boolean;
}

/**
 * What ending Open Absence did: gave it its last day, or refused, as the
 * Worker has no such Time off (`notFound`); it isn't Open Absence
 * (`notAllowed`); the last day isn't one for its first (`notASpan`); it's
 * counted in weeks or calendar days and would end at midday (`noHalfDays`); it
 * would count no Working day (`noWorkingDays`); it would end inside or
 * past `other` Standing Time off (`overlaps`); or it would end after
 * today and the Worker's Leaving date both (`afterLeavingDate`).
 */
export type EndOpenAbsenceResult =
  | Result<
      TimeOff,
      "notFound" | "notAllowed" | "notASpan" | "noHalfDays" | "noWorkingDays"
    >
  | { ok: false; failure: "overlaps"; other: OverlappingTimeOff }
  | OutsideEmploymentFailure;

/** A new first day an Approver gives a Worker's Open Absence. */
export interface OpenAbsenceStart {
  id: string;
  workerId: string;
  firstDay: string;
  startsAfternoon: boolean;
}

/**
 * What an Approver's correction of Open Absence's first day did: moved
 * it, still with no last day, or refused it, because the Worker has no
 * such Time off (`notFound`); it isn't Open Absence (`notAllowed`); it
 * would start after today (`notOpenable`); it's counted in weeks or calendar days and would
 * start in an afternoon (`noHalfDays`); it starts there already
 * (`unchanged`); the Worker is Archived and it would newly cover a day
 * (`onlyCutting`); its new first half day is `other` Standing Time off's
 * (`overlaps`); or it would newly cover a day before the Start date
 * (`beforeStartDate`).
 */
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
 * The Standing Open Absence of each Worker with `workerIds` who has some,
 * by Worker, read in one go, with the days it counts
 * since its last write through `today`, or through their Leaving date when
 * that's earlier, as their Copy holds it: Open Absence counts nothing after
 * it. By the calendar now, less the days of the Time off it runs into (ADR
 * 0066), and what it runs into so far. For an Occasion, in the unit it
 * fixed (`occasionUnit`).
 */
export const openSinceOf = async (
  on: Kysely<DB>,
  workerIds: readonly string[],
  today: string,
) => {
  const absences = await on
    .selectFrom("timeOff")
    .innerJoin("workerCopies", "workerCopies.id", "timeOff.workerId")
    .leftJoin("occasions", "occasions.id", "timeOff.occasionId")
    .select([
      "timeOff.id",
      "timeOff.workerId",
      "timeOff.typeId",
      "timeOff.occasionId",
      "occasions.unit as occasionUnit",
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
    .where("timeOff.workerId", "=", sql<string>`any(${[...workerIds]}::text[])`)
    .where("timeOff.state", "=", "recorded")
    .where("timeOff.lastDay", "is", null)
    .execute();
  // Only a Worker with Open Absence, one at most each, is read further.
  const since = await Promise.all(
    absences.map(async (open) => {
      const { workerId } = open;
      const runsInto = await standingWithin(
        on,
        workerId,
        open.firstDay,
        today,
        open.id,
      );
      const through = countedThrough(today, open.leavingDate);
      const since = open.countedTo ?? open.lastCounted;
      const from = since === null ? open.firstDay : addDays(since, 1);
      let days: CountedDay[] = [];
      if (from <= through) {
        const calendar = await calendarFor(
          on,
          workerId,
          open.firstDay,
          through,
        );
        days = calendar
          ? countOpenAbsence(
              calendar,
              open,
              through,
              spansOf(runsInto),
              open.occasionUnit ?? undefined,
            ).days.filter(({ date }) => date >= from)
          : [];
      }
      return [workerId, { open, runsInto, days }] as const;
    }),
  );
  return new Map(since);
};

/** `openSinceOf` one Worker, or nothing where they have none. */
export const openSince = async (
  on: Kysely<DB>,
  workerId: string,
  today: string,
) => (await openSinceOf(on, [workerId], today)).get(workerId);

/**
 * The last day Open Absence counts through on `today`: today, or the
 * Leaving date `leavingDate` when that's earlier.
 */
export const countedThrough = (today: string, leavingDate: string | null) =>
  leavingDate !== null && leavingDate < today ? leavingDate : today;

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

/**
 * Counts into the Worker's Open Absence, if any, the days of `freed`
 * through its last write that other Time off no longer holds, by the
 * calendar now, once that Time off is cut or cancelled in `trx`: days it
 * ran into and didn't count, which are its own again (ADR 0067), up to
 * the Worker's Leaving date. Days since its last write are worked out on
 * read already.
 */
export const giveBackToOpen = async (
  trx: Transaction<DB>,
  workerId: string,
  freed: TimeOffSpan,
) => {
  const open = await trx
    .selectFrom("timeOff")
    .innerJoin("workerCopies", "workerCopies.id", "timeOff.workerId")
    .leftJoin("occasions", "occasions.id", "timeOff.occasionId")
    .select([
      "timeOff.id",
      "occasions.unit as occasionUnit",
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
    open.occasionUnit ?? undefined,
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
};

/** What `createTimeOffData` writes of Open Absence. */
export interface OpenAbsenceWrites {
  /**
   * Records Open Absence the Worker reports themself, on `today`, by the
   * User: Recorded at once, with a row per Working day it counts through
   * today, less those of the Standing Time off it runs into, its Added
   * Change and `Time off added` in the outbox, `days` null in both.
   * Refused as `AddOpenAbsenceResult` says. Takes the Worker's advisory
   * lock, under which it checks there's no other Open Absence and its
   * first half day is free.
   */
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

/**
 * Open Absence's writes, as `author`, reading through `reads`, each
 * draining the outbox to `publisher` once it commits.
 */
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

      /** What refuses it now, in `trx`: another Open Absence, or its first half day held. */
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

      let announced = false;
      let result: AddOpenAbsenceResult;
      try {
        result = await db
          .transaction()
          .execute(async (trx): Promise<AddOpenAbsenceResult> => {
            await lockWorker(trx, worker.id);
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
            const unit = its?.unit ?? unitOf(offered.settings);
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
              unit,
            );
            const occasionId = its
              ? await occasionFor(trx, author, worker.id, input, its)
              : null;
            const row = await trx
              .insertInto("timeOff")
              .values({
                id: newId(),
                workerId: worker.id,
                typeId: input.typeId,
                occasionId,
                state: "recorded",
                firstDay: input.firstDay,
                lastDay: null,
                startsAfternoon: input.startsAfternoon,
                endsMorning: false,
                countedTo: today,
                createdBy: author,
                updatedBy: author,
              })
              .returning(writtenColumns)
              .executeTakeFirstOrThrow();
            if (counted.days.length > 0) {
              await trx
                .insertInto("timeOffDays")
                .values(countedRows(row.id, counted.days))
                .execute();
            }
            await giveNewDays(trx, row.id, row, today);
            await fixCarryOversAgain(trx, {
              workerId: worker.id,
              from: input.firstDay,
              to: today,
              cause: carryOverCauses.timeOffChanged,
              today,
            });
            await addChange(trx, {
              record: "time-off",
              kind: "added",
              by: author,
              before: null,
              after: changeFields(row, null, unit),
            });
            await addToOutbox(trx, {
              source: timeSource,
              detailType: timeOffDetailTypes.added,
              detail: {
                id: newId(),
                by: author,
                timeOff: timeOffRecordOf(row, null, null),
                typeName: offered.type.name,
                unit,
              },
            } satisfies TimeOffEvent);
            announced = true;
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
          });
      } catch (error) {
        // The index backs up the check above.
        if (!violates(error, oneOpen)) throw error;
        return { ok: false, failure: "alreadyOpen" };
      }
      if (announced) await drainAfterWrite(db, publisher);
      return result;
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
      if (spanProblem(after)) return { ok: false, failure: "notASpan" };
      if (countsEveryDay(was.unit) && input.endsMorning) {
        return { ok: false, failure: "noHalfDays" };
      }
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

      let announced = false;
      let result: EndOpenAbsenceResult;
      try {
        result = await db
          .transaction()
          .execute(async (trx): Promise<EndOpenAbsenceResult> => {
            await lockWorker(trx, input.workerId);
            const before = await lockedRow(trx, input);
            if (!before) return { ok: false, failure: "notFound" };
            if (before.lastDay !== null || before.state !== "recorded") {
              return { ok: false, failure: "notAllowed" };
            }
            const overlap = await refusedOverlap(trx);
            if (overlap) return overlap;
            const { countedTo } = await trx
              .selectFrom("timeOff")
              .select("countedTo")
              .where("id", "=", before.id)
              .executeTakeFirstOrThrow();
            const counted = await countedOf(trx, before.id);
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
              was.unit,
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
            const corrected = { days, total: totalOf(days) };
            if (corrected.total === 0) {
              return { ok: false, failure: "noWorkingDays" };
            }
            const ended = await trx
              .updateTable("timeOff")
              .set({
                lastDay: input.lastDay,
                endsMorning: input.endsMorning,
                countedTo: null,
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
            await moveDaysGiven(trx, before.id, before, ended, today);
            await fixCarryOversAgain(trx, {
              workerId: input.workerId,
              from: before.firstDay,
              to: input.lastDay > today ? input.lastDay : today,
              cause: carryOverCauses.timeOffChanged,
              today,
            });
            await announceChanged(trx, author, {
              before,
              beforeDays: null,
              after: ended,
              afterDays: corrected.total,
              typeName: was.typeName,
            });
            announced = true;
            return {
              ok: true,
              value: { ...was, ...spanOf(ended), days: corrected.total },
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

      let announced = false;
      const result = await db
        .transaction()
        .execute(async (trx): Promise<CorrectOpenAbsenceResult> => {
          await lockWorker(trx, worker.id);
          const before = await lockedRow(trx, input);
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
          const { countedTo } = await trx
            .selectFrom("timeOff")
            .select("countedTo")
            .where("id", "=", before.id)
            .executeTakeFirstOrThrow();
          const counted = await countedOf(trx, before.id);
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
                was.unit,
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
          const after = await trx
            .updateTable("timeOff")
            .set({
              firstDay: input.firstDay,
              startsAfternoon: input.startsAfternoon,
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
          if (days.length > 0) {
            await trx
              .insertInto("timeOffDays")
              .values(countedRows(before.id, days))
              .execute();
          }
          await moveDaysGiven(trx, before.id, before, after, today);
          await fixCarryOversAgain(trx, {
            workerId: worker.id,
            from:
              input.firstDay < before.firstDay
                ? input.firstDay
                : before.firstDay,
            to: today,
            cause: carryOverCauses.timeOffChanged,
            today,
          });
          await announceChanged(trx, author, {
            before,
            beforeDays: null,
            after,
            afterDays: null,
            typeName: was.typeName,
          });
          announced = true;
          return { ok: true, value: { ...was, ...spanOf(after), days: null } };
        });
      if (announced) await drainAfterWrite(db, publisher);
      return result;
    },
  };
}
