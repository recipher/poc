import { type Country, isCountry } from "@poc/ui/lib/countries";
import { isRegionOf } from "@poc/ui/lib/regions";
import { data } from "react-router";

/** Not found: a Country, Region or Account the address names that isn't one. */
export function notFound(): never {
  throw data(null, { status: 404 });
}

/**
 * The Country `params` address, by its code, and the one of its Regions, by
 * its ISO 3166-2 code, if any, each in capitals however it's written. Not
 * found for anything else.
 */
export function placeInAddress(params: { country: string; region?: string }): {
  country: Country;
  region: string | null;
} {
  const country = params.country.toUpperCase();
  if (!isCountry(country)) notFound();
  const region = params.region?.toUpperCase() ?? null;
  if (region !== null && !isRegionOf(country, region)) notFound();
  return { country, region };
}

/** Whether the address has `place`'s codes as they're written, in capitals. */
export const isAddressOf = (
  params: { country: string; region?: string },
  { country, region }: { country: string; region: string | null },
) => params.country === country && (params.region ?? null) === region;
