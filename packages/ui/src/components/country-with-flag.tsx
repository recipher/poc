import { countryName, type Country } from "../lib/countries";
import { Flag } from "./flag";

/** The country's name with its flag beside it, the flag decorative. */
export function CountryWithFlag({ country }: { country: Country }) {
  return (
    <span data-slot="country-with-flag" className="flex items-center gap-2">
      <Flag country={country} decorative className="h-4 w-auto shrink-0" />
      {countryName(country)}
    </span>
  );
}
