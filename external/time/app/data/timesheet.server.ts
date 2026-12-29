import { newId, type Author, type Result } from "@poc/db";
import {
  type TimeEvent,
  type TimesheetDayChangedEvent,
  type TimesheetDayRecord,
  timeSource,
  timesheetDayChangedDetailType,
} from "@poc/events";
import {
  type Publisher,
  recordAndAnnounce,
  writeThenDrain,
} from "@poc/events/server";
import type { Viewable } from "@poc/fga";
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
import { policyWorkerColumns } from "./effective-policies.server.ts";
import { readPoliciesInUse } from "./policies-in-use.server.ts";
import { reachOf, readTimeOffTouching } from "./standing-time-off.server.ts";
import { calendarFor, yearsTouching } from "./time-off-core.server.ts";
import { createTimeOffReads } from "./time-off-reads.server.ts";
import { workingCalendarInputs } from "./workers.server.ts";

export interface TimesheetAccess {
  shown: boolean;
  writable: boolean;
  timesheet: Timesheet;
}

export interface TimeOffOnDay {
  typeName: string;
  half: "morning" | "afternoon" | null;
  state: StandingState;
}

// A type, not an interface, so a Change's and an Event's fields take it.
export type DayHolding = {
  stretches: Stretch[];
  notWorked: boolean;
};

export interface CorrectionOfDay {
  by: Author;
  /** When it was made, as an ISO instant. */
  at: string;
  reason: string;
  before: DayHolding;
}

export interface TimesheetDay {
  date: string;
  id: string | null;
  version: number;
  stretches: Stretch[];
  notWorked: boolean;
  changed: boolean;
  corrections: CorrectionOfDay[];
  day: Day;
  employed: boolean;
  timeOff: TimeOffOnDay[];
  /**
   * Its Expected, in minutes (`expectedOf`), worked out as it's read and
   * never stored: `null` for none, as on a day outside their employment.
   */
  expected: number | null;
}

export interface DayToSave extends DayHolding {
  workerId: string;
  date: string;
  version: number;
  reason?: string;
}

export interface SavedDay extends DayHolding {
  workerId: string;
  date: string;
  version: number;
}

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

export type SameAsResult =
  SaveDayResult | { ok: false; failure: "recorded" | "nothingToCopy" };

export type CopyLastWeekResult = Result<
  { filled: string[] },
  "workerNotFound" | "readOnly" | "notADate"
>;

export interface TimesheetData {
  access(workerId: string): Promise<TimesheetAccess | undefined>;
  days(workerId: string, from: string, to: string): Promise<TimesheetDay[]>;
  missingDays(workerId: string, now?: Date, since?: string): Promise<string[]>;
  missingCounts(
    managed: Viewable,
    counting: { since: string; own?: string | undefined; now?: Date },
  ): Promise<Record<string, number>>;
  exportRows(
    range: { workerId: string; from: string; to: string },
    now?: Date,
  ): Promise<ExportRow[]>;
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
  sameAs(
    copy: { workerId: string; from: string; to: string },
    now?: Date,
  ): Promise<SameAsResult>;
  copyLastWeek(
    copy: { workerId: string; monday: string; today: string },
    now?: Date,
  ): Promise<CopyLastWeekResult>;
}

export const timesheetDataContext = createContext<TimesheetData>();

const record = "timesheet-day";

/** Today in UTC+14, the last place a day starts: no later day may be saved. */
const latestToday = (now: Date) =>
  new Date(now.getTime() + 14 * 60 * 60 * 1000).toISOString().slice(0, 10);

const holdingOf = (row: DayHolding): DayHolding => ({
  stretches: row.stretches,
  notWorked: row.notWorked,
});

const isEmpty = (day: DayHolding) =>
  day.stretches.length === 0 && !day.notWorked;

const sameDay = (a: DayHolding, b: DayHolding) =>
  a.notWorked === b.notWorked &&
  a.stretches.length === b.stretches.length &&
  a.stretches.every(
    ({ start, end }, i) =>
      start === b.stretches[i]!.start && end === b.stretches[i]!.end,
  );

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

  const workerOf = async (workerId: string) => {
    const found = await timeOff.workerPolicy(workerId);
    if (!found) return undefined;
    const { timesheet } = found.policy.timesheet;
    return { ...found.worker, timesheet };
  };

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
        .select((eb) => ["workerCopies.id", ...policyWorkerColumns(eb)])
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

      return writeThenDrain(
        db,
        publisher,
        async (trx): Promise<SaveDayResult> => {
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
          const timesheetDay: TimesheetDayRecord = {
            workerId: row.workerId,
            date: row.date,
            version: row.version,
            stretches: row.stretches,
            notWorked: row.notWorked,
            updatedAt: row.updatedAt.toISOString(),
            updatedBy: row.updatedBy,
          };
          await recordAndAnnounce(
            trx,
            // Its Change holds the whole day before and after, Stretches
            // and Not worked, not only what changed (ADR 0080).
            {
              record,
              kind: current ? "edited" : "added",
              by: author,
              whole: true,
              before: current ? holdingOf(current) : null,
              after: {
                id: row.id,
                version: row.version,
                ...(current ? {} : { workerId: row.workerId, date: row.date }),
                ...holdingOf(row),
              },
              ...(correction ? { reason } : {}),
            },
            {
              source: timeSource,
              detailType: timesheetDayChangedDetailType,
              detail: {
                id: newId(),
                by: author,
                timesheetDay,
                ...(correction ? { reason } : {}),
              },
            } satisfies TimesheetDayChangedEvent,
          );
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
        },
      );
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
