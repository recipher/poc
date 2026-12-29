import { redirect } from "react-router";

import { countryOfParam, countryPath, currentYear } from "../lib/country";

import type { Route } from "./+types/country";

export function loader({ request, params }: Route.LoaderArgs) {
  const country = countryOfParam(params.country);
  return redirect(
    `${countryPath(country)}/${currentYear()}${new URL(request.url).search}`,
  );
}
