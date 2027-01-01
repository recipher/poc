import type { Author } from "@poc/db";
import { CountryWithFlag } from "@poc/ui/components/country-with-flag";
import { Moment } from "@poc/ui/components/moment";
import { Link } from "react-router";

import { countryYearPath } from "../lib/country";
import { failureText } from "../lib/sync";
import type { SyncFailure } from "../sync/types";

export function StartedBy({ by, at }: { by: Author; at: Date }) {
  return (
    <>
      Started by {by.name} <Moment at={at} show="ago" />
    </>
  );
}

export function FailedCountries({
  failures,
  year,
  search,
}: {
  failures: SyncFailure[];
  year: number;
  search: string;
}) {
  if (failures.length === 0) return null;
  return (
    <ul aria-label="Failed Countries" className="flex flex-col gap-1 text-sm">
      {failures.map((failure) => (
        <li key={failure.country}>
          <Link
            to={{ pathname: countryYearPath(failure.country, year), search }}
            className="flex items-center gap-3 rounded-md px-2 py-1 hover:bg-muted"
          >
            <span className="font-medium">
              <CountryWithFlag country={failure.country} />
            </span>
            <span className="text-muted-foreground">
              {failureText(failure)}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
