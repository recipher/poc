import { countryName, type Country } from "../lib/countries";
import { isRegionOf, regionName } from "../lib/regions";
import { rawValue } from "../patterns/changes-tab";
import { Flag } from "./flag";

/**
 * A Country's flag and name, after its Region's where there is one: "Bavaria,
 * Germany". For a Country alone, use `CountryWithFlag`.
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

/**
 * A Region in a `ChangesTab` field: its name, or the raw value if it isn't one.
 */
export function regionValue(value: unknown): string {
  return typeof value === "string" ? regionName(value) : rawValue(value);
}
