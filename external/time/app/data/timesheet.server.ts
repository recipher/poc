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
import type { Viewable } from "@poc/fga";
import { addChange } from "@poc/history";
import { sql, type Kysely } from "kysely";
import { createContext } from "react-router";

import type { DB } from "../../db/types.ts";
import { addDays, isIsoDate } from "../lib/days.ts";
import {
  resolveTimesheet,
  stackOf,
  type StackWorker,
} from "../lib/effective-policy.ts";
import { groupedBy } from "../lib/grouped.ts";
import { daysThatMayBeMissing, missingDays } from "../lib/missing-days.ts";
import { type ExportRow, exportRowsOf } from "../lib/timesheet-export.ts";
import type { Timesheet } from "../lib/policies.ts";
import {
  halvesOn,
  type StandingState,
  standingState,
  standingStates,
} from "../lib/time-off.ts";
import {
  expectedOf,
  inOrder,
  isClockTime,
  isCorrection,
  mondayOf,
  type Stretch,
  stretchesProblem,
} from "../lib/timesheet.ts";
import { ulid } from "../lib/ulid.ts";
import {
  dayLengthOf,
  dayOf,
  type Day,
  workingCalendarOf,
} from "../lib/working-days.ts";
import { readPoliciesInUse } from "./policies-in-use.server.ts";
import { reachOf, readTimeOffTouching } from "./standing-time-off.server.ts";
import { calendarFor, yearsTouching } from "./time-off-core.server.ts";
import { createTimeOffReads } from "./time-off-reads.server.ts";
import { workingCalendarInputs } from "./workers.server.ts";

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

/**
 * What a day of a Timesheet holds: its Stretches, or Not worked, or
 * neither while it holds no record. A save keeps it whole, and its Change
 * holds it whole before and after (ADR 0080).
 */
// A type, not an interface, so a Change's and an Event's fields take it.
export type DayHolding = {
  stretches: Stretch[];
  notWorked: boolean;
};

/** What a day said before a Correction, who made it, when, and why (ADR 0080). */
export interface CorrectionOfDay {
  by: Author;
  /** When it was made, as an ISO instant. */
  at: string;
  reason: string;
  before: DayHolding;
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
  /** Whether it's been Corrected, so is Changed for good (ADR 0080). */
  changed: boolean;
  /** Its Corrections, the latest first: none unless it's Changed. */
  corrections: CorrectionOfDay[];
  /** What the day is for the Worker: a Working day, a Holiday, a weekend day or a Closure. */
  day: Day;
  /** Whether it falls within their employment, so may be recorded. */
  employed: boolean;
  /** Their Standing Time off on it. */
  timeOff: TimeOffOnDay[];
  /**
   * Its Expected, in minutes (`expectedOf`), worked out as it's read and
   * never stored: `null` for none, as on a day outside their employment.
   */
  expected: number | null;
}

/** A day as a save sends it, with the version it read. */
export interface DayToSave extends DayHolding {
  workerId: string;
  date: string;
  /** The version read: `0` for a day never recorded. */
  version: number;
  /** Why, which a Correction needs and any other save ignores (ADR 0080). */
  reason?: string;
}

/** A day as a save leaves it. */
export interface SavedDay extends DayHolding {
  workerId: string;
  date: string;
  /** `0` for a day never recorded and still empty. */
  version: number;
}

/**
 * What saving a day did: kept it, or nothing when it changed nothing; or
 * refused it, because Time holds no such Worker (`workerNotFound`); their
 * Timesheet is Off or they're Archived (`readOnly`); the date isn't one
 * (`notADate`) or is after today in UTC+14 (`notYet`); a time isn't
 * `HH:MM` (`notATime`); it has Stretches and Not worked
 * (`stretchesAndNotWorked`); a Stretch is 24 hours or more (`tooLong`);
 * two overlap, the days beside it included (`overlaps`); the version read
 * isn't the day's (`stale`); it's a Correction with no reason
 * (`reasonNeeded`); or it falls before the Start date or after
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
      | "reasonNeeded"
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
   * The Worker with `workerId`'s Missing days at `now`, oldest first, those
   * from `since` on alone when it's given (`missingDays`, ADR 0076): none
   * when Time doesn't hold them.
   */
  missingDays(workerId: string, now?: Date, since?: string): Promise<string[]>;
  /**
   * How many Missing days at `now`, from `since` on, each Worker among
   * `managed` (`"all"` for every Worker) has, Archived Workers included, by
   * Worker id: only those with any, and never the User's `own` Worker.
   * Team's list's "N missing", the same rule as `missingDays`, so it agrees
   * with the Timesheet tab and the export.
   */
  missingCounts(
    managed: Viewable,
    counting: { since: string; own?: string | undefined; now?: Date },
  ): Promise<Record<string, number>>;
  /**
   * The Worker with `workerId`'s Timesheet export rows from `from` to `to`,
   * at `now` (`exportRowsOf`): each Stretch, each day Not worked, and each
   * Missing day, none outside their employment; none when Time doesn't
   * hold them. Who may export is the route's to ask.
   */
  exportRows(
    range: { workerId: string; from: string; to: string },
    now?: Date,
  ): Promise<ExportRow[]>;
  /**
   * The Account with `accountId`'s Timesheet export from `from` to `to`, at
   * `now`: its name, and the export rows of each of its Workers among
   * `managed` (`"all"` for every Worker) who has any, whatever their
   * Timesheet is now, Archived Workers and leavers included, one Worker
   * after another by name; and how many of its Workers are among
   * `managed`, rows or none. None when Time doesn't hold the Account. Who
   * may export is the route's to ask.
   */
  accountExportRows(
    range: { accountId: string; from: string; to: string; managed: Viewable },
    now?: Date,
  ): Promise<{ name: string; workers: number; rows: ExportRow[] } | undefined>;
  /**
   * Saves a day whole, by the User, at `now`: its Stretches in order of
   * their starts, or Not worked, or neither, emptying it. A save that
   * changes something bumps its version and adds its Change and `Timesheet
   * day changed` to the outbox in one transaction, drained once it
   * commits; one that changes nothing does nothing. A change to a day
   * that had a record, from 12:00 UTC the day after, is a Correction
   * (ADR 0080): it needs a reason, kept on its Change and its Event, and
   * marks the day Changed for good. Refused as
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

/** What a row holds of its day, and nothing else of the row. */
const holdingOf = (row: DayHolding): DayHolding => ({
  stretches: row.stretches,
  notWorked: row.notWorked,
});

/** Whether a day holds no record: no Stretches, and not Not worked. */
const isEmpty = (day: DayHolding) =>
  day.stretches.length === 0 && !day.notWorked;

/** Whether two days hold the same Stretches, in the same order, and Not worked. */
const sameDay = (a: DayHolding, b: DayHolding) =>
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

  /**
   * The Worker with `workerId`, with their Timesheet as their Effective
   * Policy makes it: none when Time doesn't hold them.
   */
  const workerOf = async (workerId: string) => {
    const found = await timeOff.workerPolicy(workerId);
    if (!found) return undefined;
    const { timesheet } = found.policy.timesheet;
    return { ...found.worker, timesheet };
  };

  /** The Worker with `workerId` and who may see and write their Timesheet. */
  const accessOf = async (workerId: string) => {
    const worker = await workerOf(workerId);
    if (!worker) return undefined;
    const on = worker.timesheet.state !== "off";
    const access: TimesheetAccess = {
      shown: on || (await hasRecords(workerId)),
      writable: on && !worker.archived,
      timesheet: worker.timesheet,
    };
    return { worker, access };
  };

  /**
   * The Worker with `workerId`, if their Timesheet may be saved; or why
   * not: Time holds no such Worker, or it's read-only.
   */
  const writableWorker = async (
    workerId: string,
  ): Promise<
    Result<
      NonNullable<Awaited<ReturnType<typeof workerOf>>>,
      "workerNotFound" | "readOnly"
    >
  > => {
    const held = await accessOf(workerId);
    if (!held) return { ok: false, failure: "workerNotFound" };
    if (!held.access.writable) return { ok: false, failure: "readOnly" };
    return { ok: true, value: held.worker };
  };

  /** The rows of `workerId`'s days from `from` to `to`, by date. */
  const rowsOf = (on: Kysely<DB>, workerId: string, from: string, to: string) =>
    on
      .selectFrom("timesheetDays")
      .select([
        "id",
        "workerId",
        "date",
        "version",
        "stretches",
        "notWorked",
        "changed",
      ])
      .where("workerId", "=", workerId)
      .where("date", ">=", from)
      .where("date", "<=", to)
      .orderBy("date")
      .execute();

  /** The Corrections of the days with `ids`, by day, the latest first. */
  const correctionsOf = async (ids: string[]) => {
    const byDay = new Map<string, CorrectionOfDay[]>();
    if (ids.length === 0) return byDay;
    const rows = await db
      .selectFrom("history")
      .select(["recordId", "at", "reason"])
      .select(sql<Author>`author`.as("author"))
      .select(sql<DayHolding>`before`.as("before"))
      .where("recordKind", "=", record)
      .where("recordId", "in", ids)
      .where("reason", "is not", null)
      .orderBy("version", "desc")
      .execute();
    for (const row of rows) {
      const corrections = byDay.get(row.recordId) ?? [];
      corrections.push({
        by: row.author,
        at: new Date(row.at).toISOString(),
        reason: row.reason!,
        before: holdingOf(row.before),
      });
      byDay.set(row.recordId, corrections);
    }
    return byDay;
  };

  /**
   * The Missing days at `now` of `worker`, whose Timesheet is `timesheet`,
   * from `since` on when it's given.
   */
  const missingOf = async (
    worker: {
      id: string;
      startDate: string;
      leavingDate: string | null;
      timesheet: Timesheet;
    },
    now: Date,
    since?: string,
  ) => {
    const { id, startDate, leavingDate, timesheet } = worker;
    const days = daysThatMayBeMissing({
      timesheet,
      startDate,
      leavingDate,
      now,
      since,
    });
    if (!days) return [];
    const [recorded, calendar, standing] = await Promise.all([
      rowsOf(db, id, days.from, days.to),
      calendarFor(db, id, days.from, days.to),
      timeOff.standingTimeOff(id, days.from, days.to),
    ]);
    if (!calendar) return [];
    return missingDays({
      timesheet,
      startDate,
      leavingDate,
      calendar,
      timeOff: standing,
      recorded,
      now,
      since,
    });
  };

  const data: TimesheetData = {
    async access(workerId) {
      return (await accessOf(workerId))?.access;
    },

    async days(workerId, from, to) {
      const worker = await workerOf(workerId);
      if (!worker) return [];
      const { startDate, leavingDate } = worker;
      const [rows, calendar, standing] = await Promise.all([
        rowsOf(db, workerId, from, to),
        calendarFor(db, workerId, from, to),
        timeOff.standingTimeOff(workerId, from, to),
      ]);
      const byDate = new Map(rows.map((row) => [row.date, row]));
      const corrections = await correctionsOf(
        rows.filter(({ changed }) => changed).map(({ id }) => id),
      );
      const days: TimesheetDay[] = [];
      for (let date = from; date <= to; date = addDays(date, 1)) {
        const row = byDate.get(date);
        const employed =
          date >= startDate && (leavingDate === null || date <= leavingDate);
        const halves = standing.map((piece) =>
          halvesOn({ ...piece, lastDay: piece.lastDay ?? to }, date),
        );
        const off = {
          morning: halves.some(({ morning }) => morning),
          afternoon: halves.some(({ afternoon }) => afternoon),
        };
        days.push({
          date,
          id: row?.id ?? null,
          version: row?.version ?? 0,
          stretches: row?.stretches ?? [],
          notWorked: row?.notWorked ?? false,
          changed: row?.changed ?? false,
          corrections: (row && corrections.get(row.id)) ?? [],
          day: calendar ? dayOf(calendar, date) : { kind: "working" },
          employed,
          timeOff: standing.flatMap((piece, i) => {
            const { morning, afternoon } = halves[i]!;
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
                state: standingState(piece.state),
              },
            ];
          }),
          expected:
            employed && calendar
              ? expectedOf(dayLengthOf(calendar, date), off)
              : null,
        });
      }
      return days;
    },

    async missingDays(workerId, now = new Date(), since) {
      const worker = await workerOf(workerId);
      return worker ? missingOf(worker, now, since) : [];
    },

    async missingCounts(managed, { since, own, now = new Date() }) {
      if (managed !== "all" && managed.length === 0) return {};
      const workers = await db
        .selectFrom("workerCopies")
        .leftJoin("accountCopies", "accountCopies.id", "workerCopies.accountId")
        .select((eb) => [
          "workerCopies.id",
          "workerCopies.country",
          "workerCopies.accountId",
          "workerCopies.startDate",
          "workerCopies.leavingDate",
          eb.fn
            .coalesce("accountCopies.archived", eb.val(false))
            .as("accountArchived"),
        ])
        .$if(managed !== "all", (qb) =>
          qb.where(
            "workerCopies.id",
            "=",
            sql<string>`any(${managed}::text[])`,
          ),
        )
        .$if(own !== undefined, (qb) => qb.where("workerCopies.id", "!=", own!))
        .execute();
      const asked = (await withRequiredTimesheet(db, workers)).flatMap(
        (worker) => {
          const days = daysThatMayBeMissing({ ...worker, now, since });
          return days
            ? [{ worker, span: { workerId: worker.id, ...days } }]
            : [];
        },
      );
      if (asked.length === 0) return {};
      const spans = asked.map(({ span }) => span);
      const { ofWorkers, first, last } = reachOf(spans);
      // In as many queries for many Workers as for one.
      const [rows, calendars, standing] = await Promise.all([
        db
          .selectFrom("timesheetDays")
          .select(["workerId", "date", "stretches", "notWorked"])
          .where("workerId", "=", ofWorkers)
          .where("date", ">=", first)
          .where("date", "<=", last)
          .execute(),
        workingCalendarInputs(
          db,
          spans.map(({ workerId }) => workerId),
          yearsTouching(first, last),
        ),
        readTimeOffTouching(db, spans, standingStates),
      ]);
      const recordedOf = groupedBy(
        rows,
        ({ workerId }) => workerId,
        (row) => row,
      );
      const counts: Record<string, number> = {};
      for (const { worker } of asked) {
        const input = calendars.get(worker.id);
        if (!input) continue;
        const { length } = missingDays({
          ...worker,
          calendar: workingCalendarOf(input),
          timeOff: standing.get(worker.id) ?? [],
          recorded: recordedOf.get(worker.id) ?? [],
          now,
          since,
        });
        if (length > 0) counts[worker.id] = length;
      }
      return counts;
    },

    async exportRows({ workerId, from, to }, now = new Date()) {
      if (!ulid.test(workerId)) return [];
      const worker = await db
        .selectFrom("workerCopies")
        .leftJoin("accountCopies", "accountCopies.id", "workerCopies.accountId")
        .select([
          "workerCopies.id",
          "workerCopies.name",
          "accountCopies.name as account",
        ])
        .where("workerCopies.id", "=", workerId)
        .executeTakeFirst();
      if (!worker) return [];
      const [days, missing] = await Promise.all([
        data.days(workerId, from, to),
        data.missingDays(workerId, now),
      ]);
      return exportRowsOf(worker, days, new Set(missing));
    },

    async accountExportRows(
      { accountId, from, to, managed },
      now = new Date(),
    ) {
      if (!ulid.test(accountId)) return undefined;
      const account = await db
        .selectFrom("accountCopies")
        .select("name")
        .where("id", "=", accountId)
        .executeTakeFirst();
      if (!account) return undefined;
      if (managed !== "all" && managed.length === 0) {
        return { name: account.name, workers: 0, rows: [] };
      }
      const workers = await db
        .selectFrom("workerCopies")
        .select("id")
        .where("accountId", "=", accountId)
        .$if(managed !== "all", (qb) =>
          qb.where("id", "=", sql<string>`any(${managed}::text[])`),
        )
        .orderBy("name")
        .orderBy("id")
        .execute();
      // A Worker at a time, so an Account's many don't hold the pool.
      const rows: ExportRow[] = [];
      for (const { id } of workers) {
        rows.push(...(await data.exportRows({ workerId: id, from, to }, now)));
      }
      return { name: account.name, workers: workers.length, rows };
    },

    async saveDay(day, now = new Date()) {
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
      const writable = await writableWorker(day.workerId);
      if (!writable.ok) return writable;
      const { startDate, leavingDate } = writable.value;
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
          const wanted: DayHolding = { stretches, notWorked: day.notWorked };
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
          const correction = isCorrection(day.date, before, now);
          const reason = day.reason?.trim() ?? "";
          if (correction && reason === "") {
            return { ok: false, failure: "reasonNeeded" };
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
                  ...(correction ? { changed: true } : {}),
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
          // Its Change holds the whole day before and after, Stretches
          // and Not worked, not only what changed (ADR 0080).
          const changedBefore = current ? holdingOf(current) : null;
          await addChange(trx, {
            record,
            kind: current ? "edited" : "added",
            by: author,
            whole: true,
            before: changedBefore,
            after: {
              id: row.id,
              version: row.version,
              ...(current ? {} : { workerId: row.workerId, date: row.date }),
              ...holdingOf(row),
            },
            ...(correction ? { reason } : {}),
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
              ...(correction ? { reason } : {}),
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
      if (!isIsoDate(from) || !isIsoDate(to)) {
        return { ok: false, failure: "notADate" };
      }
      const writable = await writableWorker(workerId);
      if (!writable.ok) return writable;
      const [[source], [target]] = await Promise.all([
        rowsOf(db, workerId, from, from),
        rowsOf(db, workerId, to, to),
      ]);
      if (target && !isEmpty(target)) return { ok: false, failure: "recorded" };
      if (!source || isEmpty(source)) {
        return { ok: false, failure: "nothingToCopy" };
      }
      return data.saveDay(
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
      if (!isIsoDate(monday) || !isIsoDate(today)) {
        return { ok: false, failure: "notADate" };
      }
      const writable = await writableWorker(workerId);
      if (!writable.ok) return writable;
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
        const saved = await data.saveDay(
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
  return data;
}

/**
 * Those of `workers` whose Effective Policy, by the Policies in use, makes
 * their Timesheet Required, each with it: the only Timesheets with Missing
 * days. Team's "N missing" and the Timesheet reminders pick their Workers
 * by it alike.
 */
export async function withRequiredTimesheet<W extends StackWorker>(
  db: Kysely<DB>,
  workers: readonly W[],
): Promise<(W & { timesheet: Timesheet })[]> {
  if (workers.length === 0) return [];
  const inUse = await readPoliciesInUse(db);
  return workers.flatMap((worker) => {
    const { timesheet } = resolveTimesheet(stackOf(inUse, worker));
    return timesheet.state === "required" ? [{ ...worker, timesheet }] : [];
  });
}
