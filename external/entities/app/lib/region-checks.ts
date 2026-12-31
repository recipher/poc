import { isCountry } from "@poc/ui/lib/countries";
import { isRegionOf } from "@poc/ui/lib/regions";

export const regionMessage = "Choose one of the Country’s Regions";

export function wrongRegion(values: Record<string, string>): boolean {
  const region = values.region?.trim() ?? "";
  return (
    region !== "" &&
    isCountry(values.country) &&
    !isRegionOf(values.country, region)
  );
}
