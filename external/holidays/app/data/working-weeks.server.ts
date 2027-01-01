import { newId, type Author, type Result } from "@poc/db";
import {
  holidaysSource,
  type WorkingWeekEvent,
  workingWeekDetailTypes,
  type WorkingWeekRecord,
} from "@poc/events";
import {
  recordAndAnnounce,
  writeThenDrain,
  type Publisher,
} from "@poc/events/server";
import {
  readHistory,
  type Change,
  type ChangeFields,
  type ChangeKind,
} from "@poc/history";
import { byCountryName, type Country } from "@poc/ui/lib/countries";
import {
  type IsoWeekday,
  mondayToFriday,
  type WorkingWeek,
} from "@poc/ui/lib/working-weeks";
import type { Kysely, Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import type { HolidaysOutboxEvent } from "./country-years.server.ts";
import { isUniqueClash, updatedBy } from "./writes.server.ts";

export type AddWorkingWeekResult = Result<WorkingWeek, "alreadyListed">;

export type RemoveWorkingWeekResult = Result<WorkingWeek, "notListed">;

export type SetWorkingDayResult = Result<
  WorkingWeek,
  "notListed" | "noWorkingDays"
>;

/**
 * What Holidays' loaders read and its actions write of its Working weeks
 * (ADR 0122), for one request's User: the Countries an Administrator has
 * set. Any other works Monday to Friday. Each write that changes a Working
 * week announces it, `Working week added` or `Working week changed`,
 * through the outbox, for Entities' and Time's Copies.
 */
export interface WorkingWeeksData {
  listWorkingWeeks(): Promise<WorkingWeek[]>;
  addWorkingWeek(country: Country): Promise<AddWorkingWeekResult>;
  removeWorkingWeek(country: Country): Promise<RemoveWorkingWeekResult>;
  /**
   * Takes an absolute `working` value rather than a flip, and locks the row
   * while reading and writing, so concurrent clicks on different days or
   * stale pages never undo each other.
   */
  setWorkingDay(
    country: Country,
    day: IsoWeekday,
    working: boolean,
  ): Promise<SetWorkingDayResult>;
  listWorkingWeekChanges(paging?: {
    page?: number;
    size?: number;
  }): Promise<WorkingWeekChangesPage>;
}

/**
 * A Change to a Working week, saying which Country's. One that removes its
 * Country is `removed`, whatever kind it was recorded as, as `ChangeKind`
 * has no Removed.
 */
export interface WorkingWeekChange extends Omit<Change, "kind"> {
  kind: ChangeKind | "removed";
  country: Country;
}

export interface WorkingWeekChangesPage {
  changes: WorkingWeekChange[];
  page: number;
  pages: number;
  size: number;
  total: number;
}

export const workingWeekChangeColumns = [
  "id",
  "version",
  "country",
  "days",
  "removed",
  "updatedAt",
  "updatedBy",
] as const;

type WrittenWorkingWeek = {
  id: string;
  version: number;
  country: Country;
  days: IsoWeekday[];
  removed: boolean;
  updatedAt: Date;
  updatedBy: Author;
};

export function workingWeekRecordOf({
  id,
  country,
  days,
  removed,
  version,
  updatedAt,
  updatedBy,
}: WrittenWorkingWeek): WorkingWeekRecord {
  return {
    id,
    country,
    days,
    removed,
    version,
    updatedAt: updatedAt.toISOString(),
    updatedBy,
  };
}

/**
 * Holidays' Working weeks, read and written as `author`, whom writes
 * record as their Author. Each write adds its Event to the outbox in its
 * own transaction and drains the outbox to `publisher`, if there is one,
 * once it commits (ADR 0044). `createHolidaysData` gives them with the rest
 * of Holidays' data.
 */
export function createWorkingWeeksData(
  db: Kysely<DB>,
  author: Author,
  publisher: Publisher<HolidaysOutboxEvent> | undefined,
): WorkingWeeksData {
  /**
   * `country`'s row, removed or not, locked until `trx` ends, so a write
   * at the same moment waits, then reads what this one wrote.
   */
  const lockedRow = (trx: Transaction<DB>, country: Country) =>
    trx
      .selectFrom("workingWeeks")
      .select(workingWeekChangeColumns)
      .where("country", "=", country)
      .forUpdate()
      .executeTakeFirst();

  const record = (
    trx: Transaction<DB>,
    kind: "added" | "edited",
    before: ChangeFields | null,
    after: WrittenWorkingWeek,
  ) =>
    recordAndAnnounce(
      trx,
      { record: "working-week", kind, by: author, before, after },
      {
        source: holidaysSource,
        detailType:
          workingWeekDetailTypes[kind === "added" ? "added" : "changed"],
        detail: {
          id: newId(),
          by: author,
          workingWeek: workingWeekRecordOf(after),
        },
      } satisfies WorkingWeekEvent,
    );

  const resetRow = (trx: Transaction<DB>, id: string, removed: boolean) =>
    trx
      .updateTable("workingWeeks")
      .set({ days: [...mondayToFriday], removed, ...updatedBy(author) })
      .where("id", "=", id)
      .returning(workingWeekChangeColumns)
      .executeTakeFirstOrThrow();

  return {
    async listWorkingWeeks() {
      const rows = await db
        .selectFrom("workingWeeks")
        .select(["country", "days"])
        .where("removed", "=", false)
        .execute();
      return rows.sort((a, b) => byCountryName(a.country, b.country));
    },

    async addWorkingWeek(country) {
      try {
        return await writeThenDrain(
          db,
          publisher,
          async (trx): Promise<AddWorkingWeekResult> => {
            const current = await lockedRow(trx, country);
            if (current && !current.removed) {
              return { ok: false, failure: "alreadyListed" };
            }
            const row = current
              ? await resetRow(trx, current.id, false)
              : await trx
                  .insertInto("workingWeeks")
                  .values({
                    id: newId(),
                    country,
                    days: [...mondayToFriday],
                    createdBy: author,
                    updatedBy: author,
                  })
                  .returning(workingWeekChangeColumns)
                  .executeTakeFirstOrThrow();
            // No `before`, even for one brought back, so every Added
            // Change holds its Country, days and `removed`, as the seed's
            // do.
            await record(trx, "added", null, row);
            return { ok: true, value: { country, days: row.days } };
          },
        );
      } catch (error) {
        // Another Add inserted it first.
        if (!isUniqueClash(error, "working_weeks_country_key")) throw error;
        return { ok: false, failure: "alreadyListed" };
      }
    },

    removeWorkingWeek(country) {
      return writeThenDrain(
        db,
        publisher,
        async (trx): Promise<RemoveWorkingWeekResult> => {
          const current = await lockedRow(trx, country);
          if (!current || current.removed) {
            return { ok: false, failure: "notListed" };
          }
          const row = await resetRow(trx, current.id, true);
          // `ChangeKind` has no Removed: `listWorkingWeekChanges` reads
          // `removed` as it.
          await record(trx, "edited", current, row);
          return { ok: true, value: { country, days: row.days } };
        },
      );
    },

    setWorkingDay(country, day, working) {
      return writeThenDrain(
        db,
        publisher,
        async (trx): Promise<SetWorkingDayResult> => {
          const current = await lockedRow(trx, country);
          if (!current || current.removed) {
            return { ok: false, failure: "notListed" };
          }
          const others = current.days.filter((other) => other !== day);
          const days = working
            ? [...others, day].sort((a, b) => a - b)
            : others;
          if (days.length === 0) return { ok: false, failure: "noWorkingDays" };
          if (days.length === current.days.length) {
            return { ok: true, value: { country, days: current.days } };
          }
          const row = await trx
            .updateTable("workingWeeks")
            .set({ days, ...updatedBy(author) })
            .where("id", "=", current.id)
            .returning(workingWeekChangeColumns)
            .executeTakeFirstOrThrow();
          await record(trx, "edited", current, row);
          return { ok: true, value: { country, days: row.days } };
        },
      );
    },

    async listWorkingWeekChanges({ page, size } = {}) {
      // Every Country ever set, a removed one included: a Working week
      // keeps its id, and so its History, for good.
      const rows = await db
        .selectFrom("workingWeeks")
        .select(["id", "country"])
        .execute();
      const countries = new Map(rows.map(({ id, country }) => [id, country]));
      const { changes, ...pages } = await readHistory(db, {
        records: rows.map(({ id }) => ({ record: "working-week", id })),
        page,
        size,
      });
      return {
        ...pages,
        changes: changes.map((change) => ({
          ...change,
          kind: change.after.removed === true ? "removed" : change.kind,
          country: countries.get(change.recordId)!,
        })),
      };
    },
  };
}
