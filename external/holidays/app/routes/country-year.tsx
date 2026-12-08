import { Flag } from "@poc/ui/components/flag";
import { countryName } from "@poc/ui/lib/countries";
import { data } from "react-router";

import { countryOfParam } from "../lib/country";

import type { Route } from "./+types/country-year";

/**
 * The Country and year picked. For now only its heading: the year's
 * Holidays come with Holidays' first records.
 */
export function loader({ params }: Route.LoaderArgs) {
  const country = countryOfParam(params.country);
  if (!/^\d{4}$/.test(params.year)) throw data(null, { status: 404 });
  return { country, year: Number(params.year) };
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [
    {
      title: loaderData
        ? `${countryName(loaderData.country)} ${loaderData.year} · Holidays`
        : "Holidays",
    },
  ];
}

export default function CountryYear({ loaderData }: Route.ComponentProps) {
  const { country, year } = loaderData;
  return (
    <header className="flex flex-col gap-1">
      <h2 className="flex items-center gap-3 text-2xl font-semibold">
        <Flag country={country} decorative className="h-5 w-auto shrink-0" />
        {countryName(country)}
      </h2>
      <p className="text-sm text-muted-foreground">{year}</p>
    </header>
  );
}
