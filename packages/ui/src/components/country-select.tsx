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

const options: readonly (ComboboxOption & { value: Country })[] = byName.map(
  (country) => ({
    value: country,
    label: countryName(country),
    keywords: [country],
  }),
);

const flagOf = (country: string) => (
  <Flag
    country={country as Country}
    decorative
    className="h-4 w-auto shrink-0"
  />
);

type CountrySelectProps = {
  name: string;
  defaultValue?: Country;
  leaveOut?: readonly Country[];
  id?: string;
  required?: boolean;
  className?: string;
  onValueChange?: (country: Country) => void;
} & Pick<
  ComponentProps<typeof Combobox>,
  "aria-label" | "aria-invalid" | "aria-describedby"
>;

/**
 * Chooses a Country, by name or code, and submits its code. `leaveOut` drops those
 * already taken. Put it in a `FormField`, beside a `RegionSelect` if the record
 * has a Region.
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
      placeholder="Choose a Country"
      iconOf={flagOf}
      searchPlaceholder="Search by name or code"
      aria-required={required}
      onValueChange={(code) => onValueChange?.(code as Country)}
    />
  );
}
