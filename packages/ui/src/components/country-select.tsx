import { useState, type ComponentProps } from "react";

import { countries, countryName, type Country } from "../lib/countries";
import { Flag } from "./flag";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./select";

const byName = [...countries].sort((a, b) =>
  countryName(a).localeCompare(countryName(b), "en"),
);

type CountrySelectProps = {
  /** The form field it submits the country's code as. */
  name: string;
  defaultValue?: Country;
  id?: string;
  required?: boolean;
  className?: string;
} & Pick<
  ComponentProps<typeof SelectTrigger>,
  "aria-label" | "aria-invalid" | "aria-describedby"
>;

/**
 * Picks one of the 249 countries, by name with its flag, and submits its
 * code. The flags load only once the list opens.
 */
export function CountrySelect({
  name,
  defaultValue,
  required,
  className,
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
      onValueChange={(code) => setValue(code as Country)}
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
        {byName.map((country) => (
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
