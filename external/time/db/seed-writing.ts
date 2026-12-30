import type { Author, Result } from "@poc/db";
import { writeThenDrain } from "@poc/events/server";
import { sql, type Kysely, type Transaction } from "kysely";

import { announcesNothing } from "../app/data/carry-overs.server.ts";
import { createTimeOffData } from "../app/data/time-off.server.ts";
import { createTimeData } from "../app/data/workers.server.ts";
import { addDays, partsOf } from "../app/lib/days.ts";
import type { TimeOffSpan } from "../app/lib/time-off.ts";
import { dayOf, workingCalendarOf } from "../app/lib/working-days.ts";

import { seededWorkers } from "./seeded-workers.ts";
import type { DB } from "./types.ts";
import { decideAsShown } from "./decide-as-shown.ts";

/**
 * Runs one part of Time's seed in one transaction, the migrator's seed's
 * own when `db` already is one, sending nothing: the data functions `write`
 * calls on the transaction it's given join it, so none drains the outbox,
 * and the Events they add there are deleted before it commits: only those,
 * as another write may commit its own meanwhile. `wanted` decides, in the
 * transaction, whether to write at all.
 */
export async function seedingInOne(
  db: Kysely<DB>,
  wanted: (trx: Transaction<DB>) => Promise<boolean>,
  write: (trx: Transaction<DB>) => Promise<void>,
): Promise<void> {
  await writeThenDrain(db, undefined, async (trx) => {
    if (!(await wanted(trx))) return;
    // Of the rows this transaction wrote. One written in a savepoint would
    // have another `xmin`, so be left to be sent: no write here opens one.
    const eventIds = async () =>
      (
        await trx
          .selectFrom("outbox")
          .select("id")
          .where(sql<boolean>`xmin = pg_current_xact_id()::xid`)
          .execute()
      ).map(({ id }) => id);
    const before = new Set(await eventIds());
    await write(trx);
    const seeded = (await eventIds()).filter((id) => !before.has(id));
    if (seeded.length > 0) {
      await trx.deleteFrom("outbox").where("id", "in", seeded).execute();
    }
  });
}

/**
 * Dates the Changes of the Carry-overs this seed's transaction made in its
 * own world, not by the clock it runs on: each made on its anchor day, as
 * the job would have, and each fixed again on `today`. Its Changes are
 * those stamped with the transaction's time.
 */
export async function dateCarryOverChanges(db: Kysely<DB>, today: string) {
  await sql`
    update history set at = case history.kind
      when 'added' then carry_overs.anchor::timestamp at time zone 'UTC'
      else (${today}::date + time '12:00') at time zone 'UTC'
    end
    from carry_overs
    where history.record_kind = 'carry-over'
      and history.record_id = carry_overs.id
      and history.at = now()
  `.execute(db);
}

/** The value of a write the seed counts on, or throws. */
export function valueOf<T>(result: Result<T, string>, what: string): T {
  if (!result.ok) {
    throw new Error(`Time's seed couldn't ${what}: ${result.failure}`);
  }
  return result.value;
}

/** A seeded User as the Author of what they'd have done. */
export function seededUser(name: string, email: string): Author {
  return { id: `seed|${email}`, name, email };
}

/** A seeded Worker, by name, and themself as an Author. */
export function seededWorker(name: string) {
  const worker = seededWorkers.find((worker) => worker.name === name);
  if (!worker) throw new Error(`Time's seed has no Worker ${name}`);
  return { id: worker.id, author: seededUser(worker.name, worker.email) };
}

/**
 * Whether the seeded Worker `id` has left before `date`, by the Leaving
 * date the seed gives them, which is fixed whatever today is: Time off
 * dated from today can fall after it.
 */
export function leftBefore(id: string, date: string): boolean {
  const leavingDate = seededWorkers.find(
    (worker) => worker.id === id,
  )?.leavingDate;
  return leavingDate != null && leavingDate < date;
}

/** Says what a stage's Copies kept the seed from writing. */
export function skipped(what: string, failure: string) {
  console.warn(`Time's seed left out ${what}: ${failure}`);
}

/**
 * What the seed writes Time off with, dated from `today`: each seeded
 * Worker's story, Annual leave asked for and decided, and the data
 * functions as any Author.
 */
export function timeOffWriting(
  db: Kysely<DB>,
  types: { annual: string },
  today: string,
) {
  const as = (author: Author) =>
    createTimeOffData(db, author, announcesNothing);
  const time = createTimeData(db);
  const day = (offset: number) => addDays(today, offset);

  /** A Worker's Working days around today, to date their Time off by. */
  async function calendarOf(workerId: string) {
    const { year } = partsOf(today);
    const input = await time.workingCalendarInput(workerId, [
      year - 1,
      year,
      year + 1,
      year + 2,
    ]);
    if (!input) return undefined;
    const calendar = workingCalendarOf(input);
    const working = (date: string) => dayOf(calendar, date).kind === "working";
    /** The first Working day on or after `from`, or before, going back. */
    const workingFrom = (from: string, step: 1 | -1 = 1) => {
      let date = from;
      while (!working(date)) date = addDays(date, step);
      return date;
    };
    /**
     * The first Holiday on or after `from`, within a year of it, on a day
     * they'd otherwise work, if there is one.
     */
    const holidayFrom = (from: string) => {
      const end = addDays(from, 365);
      for (let date = from; date <= end; date = addDays(date, 1)) {
        if (dayOf(calendar, date).kind === "holiday") return date;
      }
      return undefined;
    };
    /** `count` Working days from the first on or after `from`. */
    const span = (from: string, count: number): TimeOffSpan => {
      const firstDay = workingFrom(from);
      let lastDay = firstDay;
      for (let n = 1; n < count; n++) {
        lastDay = workingFrom(addDays(lastDay, 1));
      }
      return { firstDay, lastDay, startsAfternoon: false, endsMorning: false };
    };
    return { workingFrom, holidayFrom, span };
  }

  /**
   * The Worker named `name`'s story, given their id, themself as an
   * Author and their calendar; left out if Time holds no Copy of them.
   */
  async function story(
    name: string,
    write: (
      worker: { id: string; author: Author },
      calendar: NonNullable<Awaited<ReturnType<typeof calendarOf>>>,
    ) => Promise<void>,
  ) {
    const worker = seededWorker(name);
    const calendar = await calendarOf(worker.id);
    if (!calendar) return skipped(`${name}'s Time off`, "workerNotFound");
    await write(worker, calendar);
  }

  /**
   * Annual leave `worker` asks for on `askedOn`, as Requested, then, if
   * `decide` says so, decided by `approver` the day after; the request,
   * or none when the Copies refuse it.
   */
  async function request(
    worker: { id: string; author: Author },
    span: TimeOffSpan,
    askedOn: string,
    decide?: {
      approver: Author;
      decision: "approved" | "declined";
      reason?: string;
    },
  ) {
    const asked = await as(worker.author).addTimeOff(
      { workerId: worker.id, typeId: types.annual, ...span },
      askedOn,
    );
    if (!asked.ok) {
      return skipped(`Annual leave for ${worker.author.name}`, asked.failure);
    }
    if (decide) {
      const { approver, ...decision } = decide;
      const decided = await decideAsShown(
        as(approver),
        { id: asked.value.id, workerId: worker.id, ...decision },
        addDays(askedOn, 1),
      );
      if (!decided.ok) {
        return skipped(`a decision for ${worker.author.name}`, decided.failure);
      }
    }
    return asked.value;
  }

  return { as, day, story, request };
}
