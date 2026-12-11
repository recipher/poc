/* eslint-disable react-refresh/only-export-components -- PROTOTYPE */
/**
 * PROTOTYPE, throw me away. Three ways to show a country and its region.
 *
 * - A: the header's Country detail as it is, and the region as a detail of
 *   its own, named for the country ("State: Texas"), only when there is one.
 * - B: one Location detail: the flag, then "Scotland, United Kingdom". The
 *   list's rows name the region under the Account.
 * - C: the location moves out of the details into the header's summary
 *   line, beside the Owner: a pin, the flag, "Scotland, United Kingdom".
 */
import { MapPinIcon } from "@heroicons/react/16/solid";
import { CountryWithFlag } from "@poc/ui/components/country-with-flag";
import { Flag } from "@poc/ui/components/flag";
import type { RecordDetail } from "@poc/ui/components/record-header";
import { countryName, type Country } from "@poc/ui/lib/countries";

import { regionNoun } from "./regions";
import type { Variant } from "./store";

/** The flag and "Region, Country", or the country alone. */
function Location({ country, region }: { country: Country; region: string }) {
  return (
    <span className="flex items-center gap-2">
      <Flag country={country} decorative className="h-4 w-auto shrink-0" />
      {region ? (
        <span>
          {region}, {countryName(country)}
        </span>
      ) : (
        countryName(country)
      )}
    </span>
  );
}

/** What the header shows of the location, for `variant`. */
export function locationIdentity(
  variant: Variant,
  country: Country,
  region: string,
): { summary?: React.ReactNode; details: RecordDetail[] } {
  if (variant === "B") {
    return {
      details: [
        { label: "Location", value: <Location {...{ country, region }} /> },
      ],
    };
  }
  if (variant === "C") {
    return {
      summary: (
        <span className="flex items-center gap-1.5">
          <MapPinIcon aria-hidden className="size-4" />
          <Location {...{ country, region }} />
        </span>
      ),
      details: [],
    };
  }
  return {
    details: [
      { label: "Country", value: <CountryWithFlag country={country} /> },
      ...(region ? [{ label: regionNoun(country), value: region }] : []),
    ],
  };
}

/** What a list row adds under the Account's name, for `variant`. */
export function ListRowRegion({
  variant,
  region,
}: {
  variant: Variant;
  region: string;
}) {
  if (variant !== "B" || !region) return null;
  return <> · {region}</>;
}
