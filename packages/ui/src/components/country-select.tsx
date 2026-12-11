import { useState, type ComponentProps } from "react";

import {
  byCountryName,
  countries,
  countryName,
  type Country,
} from "../lib/countries";
import { Flag } from "./flag";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./select";

const byName = [...countries].sort(byCountryName);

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
  ComponentProps<typeof SelectTrigger>,
  "aria-label" | "aria-invalid" | "aria-describedby"
>;

/**
 * Picks one of the 249 countries, less any it `leaveOut`, by name with its
 * flag, and submits its code. The flags load only once the list opens.
 */
export function CountrySelect({
  name,
  defaultValue,
  leaveOut = [],
  required,
  className,
  onValueChange,
  ...trigger
}: CountrySelectProps) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(defaultValue);

  return (
    <Select
      name={name}
      defaultValue={defaultValue}
      required={required}
      onOpenChange={setOpen}
      onValueChange={(code) => {
        setValue(code as Country);
        onValueChange?.(code as Country);
      }}
    >
      <SelectTrigger className={className} {...trigger}>
        <SelectValue placeholder="Choose a country">
          {value && (
            <>
              <Flag country={value} decorative className="h-4 w-auto" />
              {countryName(value)}
            </>
          )}
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        {byName
          .filter((country) => !leaveOut.includes(country))
          .map((country) => (
            <SelectItem key={country} value={country}>
              {open && (
                <Flag country={country} decorative className="h-4 w-auto" />
              )}
              {countryName(country)}
            </SelectItem>
          ))}
      </SelectContent>
    </Select>
  );
}
