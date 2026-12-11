import type { ComponentProps } from "react";

import {
  byCountryName,
  countries,
  countryName,
  type Country,
} from "../lib/countries";
import { Combobox, type ComboboxOption } from "./combobox";
import { Flag } from "./flag";

const byName = [...countries].sort(byCountryName);

/** Every country, by name, found by its name or its code. */
const options: readonly (ComboboxOption & { value: Country })[] = byName.map(
  (country) => ({
    value: country,
    label: countryName(country),
    keywords: [country],
  }),
);

/** A country's flag, beside its name. */
const flagOf = (country: string) => (
  <Flag
    country={country as Country}
    decorative
    className="h-4 w-auto shrink-0"
  />
);

type CountrySelectProps = {
  /** The form field it submits the country's code as. */
  name: string;
  defaultValue?: Country;
  /** Countries it doesn't offer, such as those already chosen elsewhere. */
  leaveOut?: readonly Country[];
  id?: string;
  required?: boolean;
  className?: string;
  /** Called with each country's code as it's chosen. */
  onValueChange?: (country: Country) => void;
} & Pick<
  ComponentProps<typeof Combobox>,
  "aria-label" | "aria-invalid" | "aria-describedby"
>;

/**
 * Picks one of the 249 countries, less any it `leaveOut`, by name with its
 * flag, searchable by name or code (“king” or “GB”), and submits its code.
 * The flags load only once the list opens, but for the chosen one's.
 */
export function CountrySelect({
  leaveOut = [],
  required,
  onValueChange,
  ...props
}: CountrySelectProps) {
  return (
    <Combobox
      {...props}
      options={options.filter(({ value }) => !leaveOut.includes(value))}
      placeholder="Choose a country"
      iconOf={flagOf}
      searchPlaceholder="Search by name or code"
      aria-required={required}
      onValueChange={(code) => onValueChange?.(code as Country)}
    />
  );
}
