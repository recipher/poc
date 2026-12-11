import { readHistory, type Change } from "@poc/history";
import { countryName, type Country } from "@poc/ui/lib/countries";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { mondayToFriday, type WorkingWeek } from "../lib/working-weeks.ts";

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
 * Entities' Working weeks. `createEntitiesData` gives them with the rest
 * of Entities' data.
 */
export function createWorkingWeeksData(db: Kysely<DB>): WorkingWeeksData {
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
