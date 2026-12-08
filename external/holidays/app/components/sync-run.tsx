import type { Author } from "@poc/db";
import { Flag } from "@poc/ui/components/flag";
import { countryName } from "@poc/ui/lib/countries";
import { exactTime, relativeTime } from "@poc/ui/lib/relative-time";
import { Link } from "react-router";

import { countryYearPath } from "../lib/country";
import { failureText } from "../lib/sync";
import type { SyncFailure } from "../sync/types";

/**
 * `at` relative to now, with the exact time on hover: "2 minutes ago".
 */
export function When({ at }: { at: Date }) {
  return (
    <time
      dateTime={at.toISOString()}
      title={exactTime(at)}
      // Relative to now, which moves between server and browser.
      suppressHydrationWarning
    >
      {relativeTime(at)}
    </time>
  );
}

/** Who started a run and when: "Started by Jane Doe 2 minutes ago". */
export function StartedBy({ by, at }: { by: Author; at: Date }) {
  return (
    <>
      Started by {by.name} <When at={at} />
    </>
  );
}

/**
 * A run's failed Countries, each with its flag, name and short reason,
 * linking to its Holidays for the run's `year`, keeping the lists'
 * `search`.
 */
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
            <Flag
              country={failure.country}
              decorative
              className="h-4 w-auto shrink-0"
            />
            <span className="font-medium">{countryName(failure.country)}</span>
            <span className="text-muted-foreground">
              {failureText(failure)}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
