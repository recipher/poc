/**
 * Time's Timesheets (ADR 0077): a Worker's days, each its Stretches or Not
 * worked, read as a Week sheet with what else is on each day, and saved
 * whole, each real save one transaction of the day, its Change and its
 * Event. Who may save whose is the route's to ask: this module checks what
 * the record itself refuses.
 */
import { newId, type Author, type Result } from "@poc/db";
import {
  type TimeEvent,
  type TimesheetDayChangedEvent,
  type TimesheetDayRecord,
  timeSource,
  timesheetDayChangedDetailType,
} from "@poc/events";
import {
  addToOutbox,
  drainAfterWrite,
  type Publisher,
} from "@poc/events/server";
import { addChange } from "@poc/history";
import { sql, type Kysely } from "kysely";
import { createContext } from "react-router";

import type { DB } from "../../db/types.ts";
import { addDays, isIsoDate } from "../lib/days.ts";
import type { Timesheet } from "../lib/policies.ts";
import { halvesOn, type StandingState } from "../lib/time-off.ts";
import {
  inOrder,
  isClockTime,
  mondayOf,
  type Stretch,
  stretchesProblem,
} from "../lib/timesheet.ts";
import { ulid } from "../lib/ulid.ts";
import { dayOf, type Day } from "../lib/working-days.ts";
import { calendarFor } from "./time-off-core.server.ts";
import { createTimeOffReads } from "./time-off-reads.server.ts";

/** Who may see and write a Worker's Timesheet, and what it is. */
export interface TimesheetAccess {
  /** Whether it shows: Required or Optional, or Off with days recorded. */
  shown: boolean;
  /** Whether it may be saved: Required or Optional, and not Archived. */
  writable: boolean;
  /** What their Effective Policy makes it. */
  timesheet: Timesheet;
}

/** Time off on a day of a Week sheet: its Type, which half, and its state. */
export interface TimeOffOnDay {
  typeName: string;
  /** The half it holds, or `null` for all day. */
  half: "morning" | "afternoon" | null;
  state: StandingState;
}

/** A day of a Worker's Week sheet. */
export interface TimesheetDay {
  date: string;
  /** Its record's id, or `null` while it has never been recorded. */
  id: string | null;
  /** Its record's version, the one a save carries: `0` for never recorded. */
  version: number;
  stretches: Stretch[];
  notWorked: boolean;
  /** What the day is for the Worker: a Working day, a Holiday, a weekend day or a Closure. */
  day: Day;
  /** Whether it falls within their employment, so may be recorded. */
  employed: boolean;
  /** Their Standing Time off on it. */
  timeOff: TimeOffOnDay[];
}

/** A day as a save sends it, with the version it read. */
export interface DayToSave {
  workerId: string;
  date: string;
  stretches: Stretch[];
  notWorked: boolean;
  /** The version read: `0` for a day never recorded. */
  version: number;
}

/** A day as a save leaves it. */
export interface SavedDay {
  workerId: string;
  date: string;
  /** `0` for a day never recorded and still empty. */
  version: number;
  stretches: Stretch[];
  notWorked: boolean;
}

/**
 * What saving a day did: kept it, or nothing when it changed nothing; or
 * refused it, because Time holds no such Worker (`workerNotFound`); their
 * Timesheet is Off or they're Archived (`readOnly`); the date isn't one
 * (`notADate`) or is after today in UTC+14 (`notYet`); a time isn't
 * `HH:MM` (`notATime`); it has Stretches and Not worked
 * (`stretchesAndNotWorked`); a Stretch is 24 hours or more (`tooLong`);
 * two overlap, the days beside it included (`overlaps`); the version read
 * isn't the day's (`stale`); or it falls before the Start date or after
 * the Leaving date.
 */
export type SaveDayResult =
  | Result<
      SavedDay,
      | "workerNotFound"
      | "readOnly"
      | "notADate"
      | "notYet"
      | "notATime"
      | "stretchesAndNotWorked"
      | "tooLong"
      | "overlaps"
      | "stale"
    >
  | { ok: false; failure: "beforeStartDate"; startDate: string }
  | { ok: false; failure: "afterLeavingDate"; leavingDate: string };

/**
 * What Same as <day> did: saved the empty day as its source is, or refused
 * it as a save of that day would be, or because the day is already
 * recorded (`recorded`) or its source isn't (`nothingToCopy`).
 */
export type SameAsResult =
  SaveDayResult | { ok: false; failure: "recorded" | "nothingToCopy" };

/**
 * What Copy last week did: the days it filled, or why it filled none,
 * as a save of any day would be refused.
 */
export type CopyLastWeekResult = Result<
  { filled: string[] },
  "workerNotFound" | "readOnly" | "notADate"
>;

/** What Time's pages read and write of Timesheets. */
export interface TimesheetData {
  /** Who may see and write the Worker with `workerId`'s Timesheet, or none when Time doesn't hold them. */
  access(workerId: string): Promise<TimesheetAccess | undefined>;
  /**
   * Each day from `from` to `to` of the Worker with `workerId`'s
   * Timesheet, as its Week sheet shows it: none when Time doesn't hold them.
   */
  days(workerId: string, from: string, to: string): Promise<TimesheetDay[]>;
  /**
   * Saves a day whole, by the User, at `now`: its Stretches in order of
   * their starts, or Not worked, or neither, emptying it. A save that
   * changes something bumps its version and adds its Change and `Timesheet
   * day changed` to the outbox in one transaction, drained once it
   * commits; one that changes nothing does nothing. Refused as
   * `SaveDayResult` says. Takes the Worker's Timesheet lock.
   */
  saveDay(day: DayToSave, now?: Date): Promise<SaveDayResult>;
  /**
   * Same as <day>: saves the empty day `to` of the Worker with `workerId`'s
   * Timesheet as the day `from` is, its Stretches or Not worked, as an
   * ordinary save of `to`. Never a recorded day.
   */
  sameAs(
    copy: { workerId: string; from: string; to: string },
    now?: Date,
  ): Promise<SameAsResult>;
  /**
   * Copy last week: saves each empty day of the week from `monday` of the
   * Worker with `workerId`'s Timesheet as the same weekday of the week
   * before is, each as an ordinary save, and none that is recorded, after
   * `today` (the device's), or that a save refuses (outside employment, or
   * overlapping a day beside it).
   */
  copyLastWeek(
    copy: { workerId: string; monday: string; today: string },
    now?: Date,
  ): Promise<CopyLastWeekResult>;
}

/** Each route's `TimesheetData`, which the root middleware sets for the request. */
export const timesheetDataContext = createContext<TimesheetData>();

/** The record kind of a Timesheet day's History. */
const record = "timesheet-day";

/** Today in UTC+14, the last place a day starts: no later day may be saved. */
const latestToday = (now: Date) =>
  new Date(now.getTime() + 14 * 60 * 60 * 1000).toISOString().slice(0, 10);

/** The fields a Timesheet day's Changes hold. */
const changeFields = (row: {
  id: string;
  version: number;
  workerId: string;
  date: string;
  stretches: Stretch[];
  notWorked: boolean;
}) => ({
  id: row.id,
  version: row.version,
  workerId: row.workerId,
  date: row.date,
  stretches: row.stretches,
  notWorked: row.notWorked,
});

/** Whether a day holds no record: no Stretches, and not Not worked. */
const isEmpty = (day: { stretches: readonly Stretch[]; notWorked: boolean }) =>
  day.stretches.length === 0 && !day.notWorked;

/** Whether two days hold the same Stretches, in the same order, and Not worked. */
const sameDay = (
  a: { stretches: readonly Stretch[]; notWorked: boolean },
  b: { stretches: readonly Stretch[]; notWorked: boolean },
) =>
  a.notWorked === b.notWorked &&
  a.stretches.length === b.stretches.length &&
  a.stretches.every(
    ({ start, end }, i) =>
      start === b.stretches[i]!.start && end === b.stretches[i]!.end,
  );

/**
 * Time's Timesheets, read and written as `author`, whom saves record as
 * their Author, each draining the outbox to `publisher` once it commits
 * (ADR 0044).
 */
export function createTimesheetData(
  db: Kysely<DB>,
  author: Author,
  publisher: Publisher<TimeEvent>,
): TimesheetData {
  const timeOff = createTimeOffReads(db, author, publisher);

  const hasRecords = async (workerId: string) =>
    (await db
      .selectFrom("timesheetDays")
      .select("id")
      .where("workerId", "=", workerId)
      .limit(1)
      .executeTakeFirst()) !== undefined;

  const access = async (workerId: string) => {
    const found = await timeOff.workerPolicy(workerId);
    if (!found) return undefined;
    const { timesheet } = found.policy.timesheet;
    const on = timesheet.state !== "off";
    return {
      found,
      access: {
        shown: on || (await hasRecords(workerId)),
        writable: on && !found.worker.archived,
        timesheet,
      },
    };
  };

  /** The rows of `workerId`'s days from `from` to `to`, by date. */
  const rowsOf = (on: Kysely<DB>, workerId: string, from: string, to: string) =>
    on
      .selectFrom("timesheetDays")
      .select(["id", "workerId", "date", "version", "stretches", "notWorked"])
      .where("workerId", "=", workerId)
      .where("date", ">=", from)
      .where("date", "<=", to)
      .orderBy("date")
      .execute();

  const timesheet: TimesheetData = {
    async access(workerId) {
      return (await access(workerId))?.access;
    },

    async days(workerId, from, to) {
      const found = await timeOff.workerPolicy(workerId);
      if (!found) return [];
      const { startDate, leavingDate } = found.worker;
      const [rows, calendar, standing] = await Promise.all([
        rowsOf(db, workerId, from, to),
        calendarFor(db, workerId, from, to),
        timeOff.standingTimeOff(workerId, from, to),
      ]);
      const byDate = new Map(rows.map((row) => [row.date, row]));
      const days: TimesheetDay[] = [];
      for (let date = from; date <= to; date = addDays(date, 1)) {
        const row = byDate.get(date);
        days.push({
          date,
          id: row?.id ?? null,
          version: row?.version ?? 0,
          stretches: row?.stretches ?? [],
          notWorked: row?.notWorked ?? false,
          day: calendar ? dayOf(calendar, date) : { kind: "working" },
          employed:
            date >= startDate && (leavingDate === null || date <= leavingDate),
          timeOff: standing.flatMap((piece) => {
            const { morning, afternoon } = halvesOn(
              { ...piece, lastDay: piece.lastDay ?? to },
              date,
            );
            if (!morning && !afternoon) return [];
            return [
              {
                typeName: piece.typeName,
                half:
                  morning && afternoon
                    ? null
                    : morning
                      ? "morning"
                      : "afternoon",
                state: piece.state as StandingState,
              },
            ];
          }),
        });
      }
      return days;
    },

    async saveDay(day, now = new Date()) {
      if (!ulid.test(day.workerId))
        return { ok: false, failure: "workerNotFound" };
      if (!isIsoDate(day.date)) return { ok: false, failure: "notADate" };
      if (
        day.stretches.some(
          ({ start, end }) => !isClockTime(start) || !isClockTime(end),
        )
      ) {
        return { ok: false, failure: "notATime" };
      }
      if (day.notWorked && day.stretches.length > 0) {
        return { ok: false, failure: "stretchesAndNotWorked" };
      }
      const found = await access(day.workerId);
      if (!found) return { ok: false, failure: "workerNotFound" };
      if (!found.access.writable) return { ok: false, failure: "readOnly" };
      const { startDate, leavingDate } = found.found.worker;
      if (day.date < startDate) {
        return { ok: false, failure: "beforeStartDate", startDate };
      }
      if (leavingDate !== null && day.date > leavingDate) {
        return { ok: false, failure: "afterLeavingDate", leavingDate };
      }
      if (day.date > latestToday(now)) return { ok: false, failure: "notYet" };
      const stretches = inOrder(day.stretches);
      const own = stretchesProblem(day.date, stretches);
      if (own) return { ok: false, failure: own };

      let announced = false;
      const result = await db
        .transaction()
        .execute(async (trx): Promise<SaveDayResult> => {
          await sql`select pg_advisory_xact_lock(hashtext(${`timesheet:${day.workerId}`}))`.execute(
            trx,
          );
          const rows = await rowsOf(
            trx,
            day.workerId,
            addDays(day.date, -1),
            addDays(day.date, 1),
          );
          const current = rows.find(({ date }) => date === day.date);
          if ((current?.version ?? 0) !== day.version) {
            return { ok: false, failure: "stale" };
          }
          const around = rows.filter(({ date }) => date !== day.date);
          if (stretchesProblem(day.date, stretches, around)) {
            return { ok: false, failure: "overlaps" };
          }
          const wanted = { stretches, notWorked: day.notWorked };
          const before = current ?? {
            version: 0,
            stretches: [] as Stretch[],
            notWorked: false,
          };
          if (sameDay(before, wanted)) {
            return {
              ok: true,
              value: {
                workerId: day.workerId,
                date: day.date,
                version: before.version,
                ...wanted,
              },
            };
          }
          const written = [
            "id",
            "workerId",
            "date",
            "version",
            "stretches",
            "notWorked",
            "updatedAt",
            "updatedBy",
          ] as const;
          const row = current
            ? await trx
                .updateTable("timesheetDays")
                .set({
                  stretches: JSON.stringify(stretches),
                  notWorked: day.notWorked,
                  version: current.version + 1,
                  updatedAt: sql<Date>`now()`,
                  updatedBy: author,
                })
                .where("id", "=", current.id)
                .returning(written)
                .executeTakeFirstOrThrow()
            : await trx
                .insertInto("timesheetDays")
                .values({
                  id: newId(),
                  workerId: day.workerId,
                  date: day.date,
                  stretches: JSON.stringify(stretches),
                  notWorked: day.notWorked,
                  createdBy: author,
                  updatedBy: author,
                })
                .returning(written)
                .executeTakeFirstOrThrow();
          const changedBefore = await addChange(trx, {
            record,
            kind: current ? "edited" : "added",
            by: author,
            before: current ? changeFields(current) : null,
            after: changeFields(row),
          });
          const timesheetDay: TimesheetDayRecord = {
            workerId: row.workerId,
            date: row.date,
            version: row.version,
            stretches: row.stretches,
            notWorked: row.notWorked,
            updatedAt: row.updatedAt.toISOString(),
            updatedBy: row.updatedBy,
          };
          await addToOutbox(trx, {
            source: timeSource,
            detailType: timesheetDayChangedDetailType,
            detail: {
              id: newId(),
              by: author,
              timesheetDay,
              ...(changedBefore ? { before: changedBefore } : {}),
            },
          } satisfies TimesheetDayChangedEvent);
          announced = true;
          return {
            ok: true,
            value: {
              workerId: row.workerId,
              date: row.date,
              version: row.version,
              stretches: row.stretches,
              notWorked: row.notWorked,
            },
          };
        });
      if (announced) await drainAfterWrite(db, publisher);
      return result;
    },

    async sameAs({ workerId, from, to }, now = new Date()) {
      if (!ulid.test(workerId)) return { ok: false, failure: "workerNotFound" };
      if (!isIsoDate(from) || !isIsoDate(to)) {
        return { ok: false, failure: "notADate" };
      }
      const found = await access(workerId);
      if (!found) return { ok: false, failure: "workerNotFound" };
      if (!found.access.writable) return { ok: false, failure: "readOnly" };
      const [[source], [target]] = await Promise.all([
        rowsOf(db, workerId, from, from),
        rowsOf(db, workerId, to, to),
      ]);
      if (target && !isEmpty(target)) return { ok: false, failure: "recorded" };
      if (!source || isEmpty(source)) {
        return { ok: false, failure: "nothingToCopy" };
      }
      return timesheet.saveDay(
        {
          workerId,
          date: to,
          stretches: source.stretches,
          notWorked: source.notWorked,
          version: target?.version ?? 0,
        },
        now,
      );
    },

    async copyLastWeek({ workerId, monday, today }, now = new Date()) {
      if (!ulid.test(workerId)) return { ok: false, failure: "workerNotFound" };
      if (!isIsoDate(monday) || !isIsoDate(today)) {
        return { ok: false, failure: "notADate" };
      }
      const found = await access(workerId);
      if (!found) return { ok: false, failure: "workerNotFound" };
      if (!found.access.writable) return { ok: false, failure: "readOnly" };
      const first = mondayOf(monday);
      const rows = await rowsOf(
        db,
        workerId,
        addDays(first, -7),
        addDays(first, 6),
      );
      const byDate = new Map(rows.map((row) => [row.date, row]));
      const filled: string[] = [];
      for (let i = 0; i < 7; i++) {
        const to = addDays(first, i);
        if (to > today) break;
        const source = byDate.get(addDays(to, -7));
        const target = byDate.get(to);
        if (!source || isEmpty(source) || (target && !isEmpty(target))) {
          continue;
        }
        const saved = await timesheet.saveDay(
          {
            workerId,
            date: to,
            stretches: source.stretches,
            notWorked: source.notWorked,
            version: target?.version ?? 0,
          },
          now,
        );
        if (saved.ok) filled.push(to);
      }
      return { ok: true, value: { filled } };
    },
  };
  return timesheet;
}
