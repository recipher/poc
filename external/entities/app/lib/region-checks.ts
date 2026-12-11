import { isCountry } from "@poc/ui/lib/countries";
import { isRegionOf } from "@poc/ui/lib/regions";

/** What a form says of a Region that isn't its Country's. */
export const regionMessage = "Choose one of the country’s regions";

/**
 * Whether a form's `region`, trimmed, is one its `country` doesn't have.
 * Says nothing while the country is wrong, which is the Country's error,
 * nor of no Region, which is none.
 */
export function wrongRegion(values: Record<string, string>): boolean {
  const region = values.region?.trim() ?? "";
  return (
    region !== "" &&
    isCountry(values.country) &&
    !isRegionOf(values.country, region)
  );
}
