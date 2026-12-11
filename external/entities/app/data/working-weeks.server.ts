import { newId, type Author, type Result } from "@poc/db";
import { addChange, readHistory, type Change } from "@poc/history";
import { countryName, type Country } from "@poc/ui/lib/countries";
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
 * set, and any Country's, for Schedules. Working weeks announce no Events.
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
   * with a Removed Change: an Edited one whose `removed` becomes `true`,
   * and whose days, unless already Monday to Friday, become it. The row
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
   * Changes tab. Each Change says its Country.
   */
  listWorkingWeekChanges(paging?: {
    page?: number;
    size?: number;
  }): Promise<WorkingWeekChangesPage>;
}

/** A Change to a Working week, saying which Country's. */
export interface WorkingWeekChange extends Change {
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
 * A Working week's columns as a write returns them for its Change: its
 * Country, days and `removed`, beside the id and version `addChange`
 * keeps apart.
 */
const workingWeekChangeColumns = [
  "id",
  "version",
  "country",
  "days",
  "removed",
] as const;

/**
 * Entities' Working weeks, read and written as `author`, whom writes
 * record as their Author. `createEntitiesData` gives them with the rest of
 * Entities' data.
 */
export function createWorkingWeeksData(
  db: Kysely<DB>,
  author: Author,
): WorkingWeeksData {
  const updatedByAuthor = updatedBy(author);

  /** The Working weeks not removed. */
  const listed = () =>
    db
      .selectFrom("workingWeeks")
      .select(workingWeekColumns)
      .where("removed", "=", false);

  /**
   * Lists `country` at Monday to Friday in `trx`, inserting its row or
   * bringing back its removed one, or refuses it if it's listed.
   */
  async function add(
    trx: Transaction<DB>,
    country: Country,
  ): Promise<AddWorkingWeekResult> {
    const current = await trx
      .selectFrom("workingWeeks")
      .select(["id", "removed"])
      .where("country", "=", country)
      // Locked, so of two Adds bringing it back, the second sees it listed.
      .forUpdate()
      .executeTakeFirst();
    if (current && !current.removed) {
      return { ok: false, failure: "alreadyListed" };
    }
    const days = [...mondayToFriday];
    const row = current
      ? await trx
          .updateTable("workingWeeks")
          .set({ days, removed: false, ...updatedByAuthor })
          .where("id", "=", current.id)
          .returning(workingWeekChangeColumns)
          .executeTakeFirstOrThrow()
      : await trx
          .insertInto("workingWeeks")
          .values({
            id: newId(),
            country,
            days,
            createdBy: author,
            updatedBy: author,
          })
          .returning(workingWeekChangeColumns)
          .executeTakeFirstOrThrow();
    // No `before`, even for one brought back, so every Added Change holds
    // its Country, days and `removed`, as the seed's do.
    await addChange(trx, {
      record: "working-week",
      kind: "added",
      by: author,
      before: null,
      after: row,
    });
    return { ok: true, value: { country: row.country, days: row.days } };
  }

  /** Takes `country` off the list in `trx`, or refuses it if it isn't. */
  async function remove(
    trx: Transaction<DB>,
    country: Country,
  ): Promise<RemoveWorkingWeekResult> {
    const current = await trx
      .selectFrom("workingWeeks")
      .select(workingWeekChangeColumns)
      .where("country", "=", country)
      .forUpdate()
      .executeTakeFirst();
    if (!current || current.removed) {
      return { ok: false, failure: "notListed" };
    }
    const days = [...mondayToFriday];
    const row = await trx
      .updateTable("workingWeeks")
      .set({ days, removed: true, ...updatedByAuthor })
      .where("id", "=", current.id)
      .returning(workingWeekChangeColumns)
      .executeTakeFirstOrThrow();
    // `ChangeKind` has no Removed: the Changes tab reads `removed` as it.
    await addChange(trx, {
      record: "working-week",
      kind: "edited",
      by: author,
      before: current,
      after: row,
    });
    return { ok: true, value: { country, days } };
  }

  return {
    async listWorkingWeeks() {
      const rows = await listed().execute();
      return rows.sort((a, b) =>
        countryName(a.country).localeCompare(countryName(b.country), "en"),
      );
    },

    async workingWeekOf(country) {
      const row = await listed()
        .where("country", "=", country)
        .executeTakeFirst();
      return row ?? { country, days: [...mondayToFriday] };
    },

    async addWorkingWeek(country) {
      try {
        return await db.transaction().execute((trx) => add(trx, country));
      } catch (error) {
        // Another Add inserted it first.
        if (!isUniqueClash(error, "working_weeks_country_key")) throw error;
        return { ok: false, failure: "alreadyListed" };
      }
    },

    removeWorkingWeek(country) {
      return db.transaction().execute((trx) => remove(trx, country));
    },

    async setWorkingDay(country, day, working) {
      return db
        .transaction()
        .execute(async (trx): Promise<SetWorkingDayResult> => {
          const current = await trx
            .selectFrom("workingWeeks")
            .select(workingWeekChangeColumns)
            .where("country", "=", country)
            .where("removed", "=", false)
            // Locked, so a day set at the same moment waits, then reads
            // this one's days.
            .forUpdate()
            .executeTakeFirst();
          if (!current) return { ok: false, failure: "notListed" };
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
            .set({ days, ...updatedByAuthor })
            .where("id", "=", current.id)
            .returning(workingWeekChangeColumns)
            .executeTakeFirstOrThrow();
          await addChange(trx, {
            record: "working-week",
            kind: "edited",
            by: author,
            before: current,
            after: row,
          });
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
          country: countries.get(change.recordId)!,
        })),
      };
    },
  };
}
