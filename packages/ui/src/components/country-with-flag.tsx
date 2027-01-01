import { countryName, type Country } from "../lib/countries";
import { Flag } from "./flag";

/**
 * A Country's flag and name, for a detail, a table cell or a row. Use
 * `CountryAndRegion` when the record can have a Region, and `Flag` where the name
 * is already on show.
 */
export function CountryWithFlag({ country }: { country: Country }) {
  return (
    <span data-slot="country-with-flag" className="flex items-center gap-2">
      <Flag country={country} decorative className="h-4 w-auto shrink-0" />
      {countryName(country)}
    </span>
  );
}
