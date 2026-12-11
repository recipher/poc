import type { ComponentProps } from "react";

import { countryName, type Country } from "../lib/countries";
import { regionNoun, regionsOf } from "../lib/regions";
import { Combobox } from "./combobox";

type RegionSelectProps = {
  /** The form field it submits the Region's code as, "" for none. */
  name: string;
  /** The country chosen beside it, whose Regions it offers. */
  country: Country | undefined;
  /** The Region to start with, if it's one of `country`'s. */
  defaultValue?: string | null;
  className?: string;
} & Pick<
  ComponentProps<typeof Combobox>,
  "id" | "aria-label" | "aria-invalid" | "aria-describedby"
>;

/**
 * Picks one of the country's Regions by name, searchable, or “No …” in the
 * country's word for them, and submits its code (`GB-SCT`). Disabled until
 * a country is chosen, and for one without Regions. A new country starts
 * with none.
 */
export function RegionSelect({
  country,
  defaultValue,
  ...props
}: RegionSelectProps) {
  const noun = regionNoun(country).toLowerCase();
  const regions = country ? regionsOf(country) : [];
  return (
    <Combobox
      // A new country remounts it, so it starts with none.
      key={country}
      {...props}
      options={regions.map(({ code, name }) => ({ value: code, label: name }))}
      none={`No ${noun}`}
      searchPlaceholder={`Search ${noun}s`}
      defaultValue={defaultValue ?? ""}
      disabled={regions.length === 0}
    />
  );
}

/**
 * The Region field's label, in the country's word for its Regions, and its
 * line of help, if it needs one.
 */
export function regionField(country: Country | undefined): {
  label: string;
  hint?: string;
} {
  const label = `${regionNoun(country)} (optional)`;
  if (!country) return { label, hint: "Choose a country first" };
  if (regionsOf(country).length === 0) {
    return { label, hint: `${countryName(country)} has none to choose` };
  }
  return { label };
}
