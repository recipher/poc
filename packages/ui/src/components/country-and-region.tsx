import { countryName, type Country } from "../lib/countries";
import { isRegionOf, regionName } from "../lib/regions";
import { rawValue } from "../patterns/changes-tab";
import { Flag } from "./flag";

export function CountryAndRegion({
  country,
  region,
}: {
  country: Country;
  region: string | null;
}) {
  const name = countryName(country);
  return (
    <span data-slot="country-and-region" className="flex items-center gap-2">
      <Flag country={country} decorative className="h-4 w-auto shrink-0" />
      {region && isRegionOf(country, region)
        ? `${regionName(region)}, ${name}`
        : name}
    </span>
  );
}

export function regionValue(value: unknown): string {
  return typeof value === "string" ? regionName(value) : rawValue(value);
}
