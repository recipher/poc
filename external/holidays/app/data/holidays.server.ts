import {
  newId,
  offsetOf,
  pageSize,
  pagesOf,
  shownPage,
  type Author,
} from "@poc/db";
import {
  addChange,
  readHistory,
  type ChangeKind,
  type ChangesPage,
} from "@poc/history";
import { countries, countryName, type Country } from "@poc/ui/lib/countries";
import type { ExpressionBuilder, Kysely, Selectable } from "kysely";
import { createContext } from "react-router";

import type { DB, Holidays } from "../../db/types.ts";
import type { HolidayInput } from "./holiday-input.server.ts";

/** A Country as the Countries column lists one. */
export interface CountryListing {
  country: Country;
  name: string;
}

/** A page of the Countries matching a search, and how many pages they fill. */
export interface CountriesPage {
  countries: CountryListing[];
  /** The page shown: the one asked for, or the last if it's past the end. */
  page: number;
  pages: number;
}

/**
 * A Holiday as the pages show one: its shown values and markers, never
 * HolidayAPI's uuid or what the last Sync said. `added` is whether an
 * Administrator added it rather than Sync.
 */
export type Holiday = Pick<
  Selectable<Holidays>,
  | "id"
  | "country"
  | "year"
  | "name"
  | "date"
  | "observed"
  | "regions"
  | "corrected"
  | "removed"
  | "dropped"
> & { added: boolean };

/**
 * Holidays' reads and writes, for a request's User. Loaders and actions
 * reach Holidays' data only through it, from the router context, never
 * through Kysely.
 */
export interface HolidaysData {
  /**
   * Page `page`, `size` to a page, of the Countries whose English name
   * contains `query` (ignoring case and accents) or whose alpha-2 code is
   * `query` (ignoring case), by name, a Country whose code it is first.
   * Every Country for a blank query.
   */
  searchCountries(
    query: string,
    options?: { page?: number; size?: number },
  ): Promise<CountriesPage>;

  /** The years `country` has any Holidays in, oldest first. */
  listYears(country: Country): Promise<number[]>;

  /**
   * `country`'s Holidays in `year`, in date order, then by name: neither
   * Removed nor Dropped ones.
   */
  listHolidays(country: Country, year: number): Promise<Holiday[]>;

  /** The Holiday with `id`, whatever its markers, if there is one. */
  findHoliday(id: string | undefined): Promise<Holiday | undefined>;

  /**
   * Adds a Holiday, nationwide, to `country`'s `year`, by the User, with
   * its first Change, which holds every field.
   */
  addHoliday(
    country: Country,
    year: number,
    input: HolidayInput,
  ): Promise<Holiday>;

  /** Page `page` of the Holiday with `id`'s History, newest first. */
  listChanges(id: string, options?: { page?: number }): Promise<ChangesPage>;
}

/** The request's Holidays data, which the root middleware sets. */
export const holidaysDataContext = createContext<HolidaysData>();

/** The kind of record a Holiday's History holds Changes to (ADR 0027). */
const record = "holiday";

/** Every Country, by its English name. */
const listed: CountryListing[] = countries
  .map((country) => ({ country, name: countryName(country) }))
  .sort((a, b) => a.name.localeCompare(b.name, "en-GB"));

/** `text` in lower case without accents, so "aland" finds "Åland Islands". */
function folded(text: string) {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

/** A Holiday's columns as the pages show them. */
const columns = [
  "id",
  "country",
  "year",
  "name",
  "date",
  "observed",
  "regions",
  "corrected",
  "removed",
  "dropped",
] as const;

/** Whether a Holiday is Added: it has no HolidayAPI uuid. */
const added = (eb: ExpressionBuilder<DB, "holidays">) =>
  eb("uuid", "is", null).$castTo<boolean>().as("added");

/**
 * The fields a Holiday's Changes hold, keyed as the Changes tab shows them:
 * never HolidayAPI's uuid or what the last Sync said, nor its Country and
 * year, which never change. `id` and `version` say which record and version
 * the Change is to.
 */
function changeFields(
  holiday: Pick<Selectable<Holidays>, (typeof columns)[number] | "version">,
) {
  return {
    id: holiday.id,
    version: holiday.version,
    name: holiday.name,
    date: holiday.date,
    observed: holiday.observed,
    regions: holiday.regions,
    removed: holiday.removed,
    dropped: holiday.dropped,
    corrected: holiday.corrected,
  };
}

/**
 * Holidays' data, read and written as `user` on `db` (`holidays_app`).
 * Countries aren't a table: they're `@poc/ui`'s 249, named by `countryName`.
 *
 * Each write adds exactly one Change to the Holiday's History, in its own
 * transaction (ADR 0018).
 */
export function createHolidaysData(db: Kysely<DB>, user: Author): HolidaysData {
  // What writes record as the Author: a User from `getUser` also carries
  // roles, which must never be stored.
  const author: Author = { id: user.id, name: user.name, email: user.email };

  return {
    async searchCountries(query, { page = 1, size = pageSize } = {}) {
      const q = folded(query.trim());
      const matching = q
        ? [
            ...listed.filter(({ country }) => country.toLowerCase() === q),
            ...listed.filter(
              ({ country, name }) =>
                country.toLowerCase() !== q && folded(name).includes(q),
            ),
          ]
        : listed;
      const pages = pagesOf(matching.length, size);
      const shown = shownPage(page, pages);
      const offset = offsetOf(shown, size);
      return {
        countries: matching.slice(offset, offset + size),
        page: shown,
        pages,
      };
    },

    async listYears(country) {
      const rows = await db
        .selectFrom("holidays")
        .select("year")
        .distinct()
        .where("country", "=", country)
        .orderBy("year")
        .execute();
      return rows.map(({ year }) => year);
    },

    async listHolidays(country, year) {
      return db
        .selectFrom("holidays")
        .select(columns)
        .select(added)
        .where("country", "=", country)
        .where("year", "=", year)
        .where("removed", "=", false)
        .where("dropped", "=", false)
        .orderBy("date")
        .orderBy("name")
        .orderBy("id")
        .execute();
    },

    async findHoliday(id) {
      if (id === undefined) return undefined;
      return db
        .selectFrom("holidays")
        .select(columns)
        .select(added)
        .where("id", "=", id)
        .executeTakeFirst();
    },

    async addHoliday(country, year, input) {
      return db.transaction().execute(async (trx) => {
        const holiday = await trx
          .insertInto("holidays")
          .values({
            id: newId(),
            country,
            year,
            ...input,
            createdBy: author,
            updatedBy: author,
          })
          .returning([...columns, "version"])
          .executeTakeFirstOrThrow();
        const { version, ...shown } = holiday;
        await addChange(trx, {
          record,
          kind: "added" satisfies ChangeKind,
          by: author,
          before: null,
          after: changeFields({ ...shown, version }),
        });
        return { ...shown, added: true };
      });
    },

    async listChanges(id, { page } = {}) {
      return readHistory(db, { record, id, page });
    },
  };
}
