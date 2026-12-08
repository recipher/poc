import { isCountry, type Country } from "@poc/ui/lib/countries";
import { data } from "react-router";

/** A Country's code as its URLs write it: lowercase alpha-2, such as `gb`. */
export function countryPath(country: Country) {
  return `/countries/${country.toLowerCase()}`;
}

/**
 * The Country a URL's `:country` names, in any case, or a 404 for one that
 * isn't any of the 249.
 */
export function countryOfParam(param: string | undefined): Country {
  const code = param?.toUpperCase() ?? "";
  if (!isCountry(code)) throw data(null, { status: 404 });
  return code;
}

/** The current year, in UTC. */
export function currentYear() {
  return new Date().getUTCFullYear();
}
