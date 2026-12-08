import { offsetOf, pageSize, pagesOf, shownPage, type Author } from "@poc/db";
import { countries, countryName, type Country } from "@poc/ui/lib/countries";
import type { Kysely } from "kysely";
import { createContext } from "react-router";

import type { DB } from "../../db/types.ts";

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
}

/** The request's Holidays data, which the root middleware sets. */
export const holidaysDataContext = createContext<HolidaysData>();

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

/**
 * Holidays' data, read and written as `user` on `db` (`holidays_app`).
 * Countries aren't a table: they're `@poc/ui`'s 249, named by `countryName`.
 */
export function createHolidaysData(
  // Holidays' tables and its Author arrive with its first records.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  db: Kysely<DB>,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  user: Author,
): HolidaysData {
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
  };
}
