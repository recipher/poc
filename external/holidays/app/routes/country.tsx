import { redirect } from "react-router";

import { countryOfParam, countryPath, currentYear } from "../lib/country";

import type { Route } from "./+types/country";

/**
 * A Country opens on the current year, in UTC: `/countries/GB` goes to
 * `/countries/gb/<year>`, keeping the search. An unknown Country is a 404.
 */
export function loader({ request, params }: Route.LoaderArgs) {
  const country = countryOfParam(params.country);
  return redirect(
    `${countryPath(country)}/${currentYear()}${new URL(request.url).search}`,
  );
}
