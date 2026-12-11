import { countryName, type Country } from "../lib/countries";
import { isRegionOf, regionName } from "../lib/regions";
import { rawValue } from "./changes-tab";
import { Flag } from "./flag";

/**
 * A record's Country and optional Region as one: the flag, decorative, then
 * “Scotland, United Kingdom”, or the country's name alone when it has no
 * Region, or one that isn't the country's.
 */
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

/** A Region's code, such as `GB-SCT`, by its name; anything else raw. */
export function regionValue(value: unknown): string {
  return typeof value === "string" ? regionName(value) : rawValue(value);
}
