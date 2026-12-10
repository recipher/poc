import { isCountry, type Country } from "@poc/ui/lib/countries";

import { notFound } from "./not-found";

/** A Country's code as its URLs write it: lowercase alpha-2, such as `gb`. */
export function countryPath(country: Country) {
  return `/countries/${country.toLowerCase()}`;
}

/** A Country's Holidays for a year: `/countries/gb/2027`. */
export function countryYearPath(country: Country, year: number) {
  return `${countryPath(country)}/${year}`;
}

/** A Holiday's page: `/countries/gb/2027/holidays/<id>`. */
export function holidayPath(holiday: {
  id: string;
  country: Country;
  year: number;
}) {
  return `${countryYearPath(holiday.country, holiday.year)}/holidays/${holiday.id}`;
}

/** Where a link to a Holiday's page goes, keeping `search`, the lists' search. */
export function holidayLink(
  holiday: Parameters<typeof holidayPath>[0],
  search: string,
) {
  return { pathname: holidayPath(holiday), search };
}

/**
 * The Country a URL's `:country` names, in any case, or a 404 for one that
 * isn't any of the 249.
 */
export function countryOfParam(param: string | undefined): Country {
  const code = param?.toUpperCase() ?? "";
  if (!isCountry(code)) notFound();
  return code;
}

/** The year a URL's `:year` names, four digits, or a 404 for anything else. */
export function yearOfParam(param: string | undefined): number {
  if (!param || !/^\d{4}$/.test(param)) notFound();
  return Number(param);
}

/** The current year, in UTC. */
export function currentYear() {
  return new Date().getUTCFullYear();
}
