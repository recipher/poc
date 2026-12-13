import { newId, type Author, type Result } from "@poc/db";
import {
  entitiesSource,
  type EntitiesEvent,
  type WorkingWeekEvent,
  workingWeekDetailTypes,
  type WorkingWeekRecord,
} from "@poc/events";
import {
  addToOutbox,
  drainAfterWrite,
  type Publisher,
} from "@poc/events/server";
import {
  addChange,
  readHistory,
  type Change,
  type ChangeFields,
  type ChangeKind,
} from "@poc/history";
import { byCountryName, type Country } from "@poc/ui/lib/countries";
import type { Kysely, Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import {
  mondayToFriday,
  type IsoWeekday,
  type WorkingWeek,
} from "../lib/working-weeks.ts";
import { isUniqueClash, updatedBy } from "./writes.server.ts";

/**
 * What adding a Country's Working week did: listed it, or refused it
 * because it's already listed (`alreadyListed`).
 */
export type AddWorkingWeekResult = Result<WorkingWeek, "alreadyListed">;

/**
 * What removing a Country's Working week did: took it off the list, giving
 * the Working week it has now, Monday to Friday, or refused it because it
 * isn't listed (`notListed`).
 */
export type RemoveWorkingWeekResult = Result<WorkingWeek, "notListed">;

/**
 * What setting a day of a Country's Working week did: set it, or refused
 * it because the Country isn't listed (`notListed`), or because it would
 * leave the Country no Working day (`noWorkingDays`).
 */
export type SetWorkingDayResult = Result<
  WorkingWeek,
  "notListed" | "noWorkingDays"
>;

/**
 * What Entities' loaders read and its actions write of its Working weeks
 * (ADR 0053), for one request's User: the Countries an Administrator has
 * set, and any Country's, for Schedules. Each write that changes a Working
 * week announces it, `Working week added` or `Working week changed`,
 * through the outbox, for Time's Copy.
 */
export interface WorkingWeeksData {
  /**
   * The Working weeks of the Countries listed, those not removed, by the
   * Country's name: the Settings grid's rows.
   */
  listWorkingWeeks(): Promise<WorkingWeek[]>;
  /**
   * `country`'s Working week: its own if it's listed, else Monday to
   * Friday, as for every Country nobody has set, a removed one included.
   * The one place that rule is kept.
   */
  workingWeekOf(country: Country): Promise<WorkingWeek>;
  /**
   * Lists `country` at Monday to Friday, by the User, with an Added Change
   * of its Country, days and `removed`. A removed Country comes back as
   * the same record, a version on, so its History continues. Refused if
   * it's already listed: of two Adds of one Country at once, the unique key
   * (or a removed one's row lock) lets one through and refuses the other.
   */
  addWorkingWeek(country: Country): Promise<AddWorkingWeekResult>;
  /**
   * Takes `country` off the list, back to Monday to Friday, by the User,
   * with a Removed Change: recorded as an Edited one whose `removed`
   * becomes `true`, and whose days, unless already Monday to Friday,
   * become it. The row
   * stays, marked removed, so Add can bring it back with its History.
   * Refused if it isn't listed, a removed one included, adding no Change.
   */
  removeWorkingWeek(country: Country): Promise<RemoveWorkingWeekResult>;
  /**
   * Makes `day` a Working day of the listed `country`, or not, as
   * `working` says, by the User: an absolute value, never a flip, so a
   * stale page or a colleague's click at the same moment undoes nothing.
   * It and its Edited Change, of the days before and after, commit
   * together; a day already as `working` says writes nothing. The row is
   * locked while it's read and written, so two days set at once both land.
   * Refused for a Country not listed, and for unticking its last Working
   * day.
   */
  setWorkingDay(
    country: Country,
    day: IsoWeekday,
    working: boolean,
  ): Promise<SetWorkingDayResult>;
  /**
   * Page `page` (1 by default) of every Working week's Changes as one,
   * newest first, `size` to a page, a removed Country's included: Settings'
   * Changes tab. Each Change says its Country, and a Remove is Removed.
   */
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

/** A page of every Working week's Changes, newest first. */
export interface WorkingWeekChangesPage {
  changes: WorkingWeekChange[];
  /** The page shown: the last, for one past the end. */
  page: number;
  /** How many pages they fill: at least 1. */
  pages: number;
}

/** A Working week's columns, as the pages show it. */
const workingWeekColumns = ["country", "days"] as const;

/**
 * A Working week's columns as a write reads and returns them for its
 * Change and its Event: its Country, days and `removed`, beside the id,
 * version and audit columns `addChange` keeps apart.
 */
export const workingWeekChangeColumns = [
  "id",
  "version",
  "country",
  "days",
  "removed",
  "updatedAt",
  "updatedBy",
] as const;

/** A Working week as a write returns it (`workingWeekChangeColumns`). */
type WrittenWorkingWeek = {
  id: string;
  version: number;
  country: Country;
  days: IsoWeekday[];
  removed: boolean;
  updatedAt: Date;
  updatedBy: Author;
};

/** A Working week as its Events carry it, from the row a write left. */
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
 * Entities' Working weeks, read and written as `author`, whom writes
 * record as their Author. Each write adds its Event to the outbox in its
 * own transaction and drains the outbox to `publisher` once it commits
 * (ADR 0044). `createEntitiesData` gives them with the rest of Entities'
 * data.
 */
export function createWorkingWeeksData(
  db: Kysely<DB>,
  author: Author,
  publisher: Publisher<EntitiesEvent>,
): WorkingWeeksData {
  const updatedByAuthor = updatedBy(author);

  /** The Working weeks not removed. */
  const listed = () =>
    db
      .selectFrom("workingWeeks")
      .select(workingWeekColumns)
      .where("removed", "=", false);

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

  /**
   * Runs `write` in one transaction, handing it `record`, which records a
   * write to a Working week, by the User, and adds its Event to the
   * outbox: `Working week added` for an Added Change, else `Working week
   * changed`, carrying the Change's `before`, so a Remove is a `changed`
   * with `removed` true. Once it commits, it drains the outbox to
   * `publisher` (`drainAfterWrite`, which never throws) if it recorded
   * anything: a write that's refused or changes nothing announces nothing.
   */
  async function announcing<R>(
    write: (
      trx: Transaction<DB>,
      record: (
        kind: "added" | "edited",
        before: ChangeFields | null,
        after: WrittenWorkingWeek,
      ) => Promise<void>,
    ) => Promise<R>,
  ): Promise<R> {
    let announced = false;
    const result = await db.transaction().execute((trx) =>
      write(trx, async (kind, before, after) => {
        const changed = await addChange(trx, {
          record: "working-week",
          kind,
          by: author,
          before,
          after,
        });
        await addToOutbox(trx, {
          source: entitiesSource,
          detailType:
            workingWeekDetailTypes[kind === "added" ? "added" : "changed"],
          detail: {
            id: newId(),
            by: author,
            workingWeek: workingWeekRecordOf(after),
            ...(changed && { before: changed }),
          },
        } satisfies WorkingWeekEvent);
        announced = true;
      }),
    );
    if (announced) await drainAfterWrite(db, publisher);
    return result;
  }

  /** Puts row `id` back at Monday to Friday, `removed` or not, in `trx`. */
  const resetRow = (trx: Transaction<DB>, id: string, removed: boolean) =>
    trx
      .updateTable("workingWeeks")
      .set({ days: [...mondayToFriday], removed, ...updatedByAuthor })
      .where("id", "=", id)
      .returning(workingWeekChangeColumns)
      .executeTakeFirstOrThrow();

  return {
    async listWorkingWeeks() {
      const rows = await listed().execute();
      return rows.sort((a, b) => byCountryName(a.country, b.country));
    },

    async workingWeekOf(country) {
      const row = await listed()
        .where("country", "=", country)
        .executeTakeFirst();
      return row ?? { country, days: mondayToFriday };
    },

    async addWorkingWeek(country) {
      try {
        return await announcing(
          async (trx, record): Promise<AddWorkingWeekResult> => {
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
            await record("added", null, row);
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
      return announcing(
        async (trx, record): Promise<RemoveWorkingWeekResult> => {
          const current = await lockedRow(trx, country);
          if (!current || current.removed) {
            return { ok: false, failure: "notListed" };
          }
          const row = await resetRow(trx, current.id, true);
          // `ChangeKind` has no Removed: `listWorkingWeekChanges` reads
          // `removed` as it.
          await record("edited", current, row);
          return { ok: true, value: { country, days: row.days } };
        },
      );
    },

    setWorkingDay(country, day, working) {
      return announcing(async (trx, record): Promise<SetWorkingDayResult> => {
        const current = await lockedRow(trx, country);
        if (!current || current.removed) {
          return { ok: false, failure: "notListed" };
        }
        const others = current.days.filter((other) => other !== day);
        const days = working ? [...others, day].sort((a, b) => a - b) : others;
        if (days.length === 0) return { ok: false, failure: "noWorkingDays" };
        if (days.length === current.days.length) {
          return { ok: true, value: { country, days: current.days } };
        }
        const row = await trx
          .updateTable("workingWeeks")
          .set({ days, ...updatedByAuthor })
          .where("id", "=", current.id)
          .returning(workingWeekChangeColumns)
          .executeTakeFirstOrThrow();
        await record("edited", current, row);
        return { ok: true, value: { country, days: row.days } };
      });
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
