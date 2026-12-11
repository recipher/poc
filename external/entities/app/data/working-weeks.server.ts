import type { Author, Result } from "@poc/db";
import { addChange } from "@poc/history";
import { countryName, type Country } from "@poc/ui/lib/countries";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import {
  mondayToFriday,
  type IsoWeekday,
  type WorkingWeek,
} from "../lib/working-weeks.ts";
import { updatedBy } from "./writes.server.ts";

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
 * What Entities' loaders read of its Working weeks (ADR 0053): the
 * Countries an Administrator has set, and any Country's, for Schedules.
 * Working weeks announce no Events.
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
}

/** A Working week's columns, as the pages show it. */
const workingWeekColumns = ["country", "days"] as const;

/**
 * The columns a Working week's Changes hold, record kind `working-week`:
 * its Country, days and whether it's removed, beside the id and version
 * `addChange` keeps apart.
 */
const changeColumns = ["id", "version", "country", "days", "removed"] as const;

/**
 * Entities' Working weeks, read and written as `author`, whom writes
 * record as their Author. `createEntitiesData` gives them with the rest
 * of Entities' data.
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

    async setWorkingDay(country, day, working) {
      return db
        .transaction()
        .execute(async (trx): Promise<SetWorkingDayResult> => {
          const current = await trx
            .selectFrom("workingWeeks")
            .select(changeColumns)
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
            .returning(changeColumns)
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
  };
}
