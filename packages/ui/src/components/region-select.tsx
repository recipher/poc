import type { ComponentProps } from "react";

import { countryName, type Country } from "../lib/countries";
import { regionNoun, regionsOf } from "../lib/regions";
import { Combobox } from "./combobox";

type RegionSelectProps = {
  name: string;
  country: Country | undefined;
  defaultValue?: string | null;
  className?: string;
} & Pick<
  ComponentProps<typeof Combobox>,
  "id" | "aria-label" | "aria-invalid" | "aria-describedby"
>;

/**
 * Chooses a Region of `country`, or none, and submits its code. It's disabled until
 * there's a Country with Regions, and starts again when that changes. Spread
 * `regionField(country)` onto its `FormField`, for the Country's own word for a
 * Region and the reason there's nothing to choose:
 *
 *     <FormField {...checks.field("region")} {...regionField(country)}>
 *       {(control) => <RegionSelect {...control} name="region" country={country} />}
 *     </FormField>
 */
export function RegionSelect({
  country,
  defaultValue,
  ...props
}: RegionSelectProps) {
  const noun = regionNoun(country);
  const regions = country ? regionsOf(country) : [];
  return (
    <Combobox
      // A new country remounts it, so it starts with none.
      key={country}
      {...props}
      options={regions.map(({ code, name }) => ({ value: code, label: name }))}
      // The glossary's Region keeps its capital; a Country's own word doesn't.
      none={`No ${noun === "Region" ? noun : noun.toLowerCase()}`}
      searchPlaceholder="Search by name"
      defaultValue={defaultValue ?? ""}
      disabled={regions.length === 0}
    />
  );
}

/**
 * The label and hint of a `RegionSelect`'s `FormField`.
 */
export function regionField(country: Country | undefined): {
  label: string;
  hint?: string;
} {
  const label = `${regionNoun(country)} (optional)`;
  if (!country) return { label, hint: "Choose a Country first" };
  if (regionsOf(country).length === 0) {
    return { label, hint: `${countryName(country)} has none to choose` };
  }
  return { label };
}
