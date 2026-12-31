import {
  missingCountryYears,
  missingHolidaysWords,
  unmadeReasonWords,
} from "../lib/schedules/generations";
import type { UnmadeReason } from "../lib/schedules/schedule";

/**
 * Why Schedules can't be made, as a list, each reason once: the
 * Country-years Entities doesn't hold together, then the others.
 */
export function UnmadeReasons({
  reasons,
}: {
  reasons: readonly UnmadeReason[];
}) {
  const countryYears = missingCountryYears(reasons);
  const parties = [
    ...new Set(
      reasons
        .filter(({ kind }) => kind !== "missing-country-year")
        .map(unmadeReasonWords),
    ),
  ];
  return (
    <ul className="list-disc pl-5">
      {countryYears.length > 0 && <li>{missingHolidaysWords(countryYears)}</li>}
      {parties.map((party) => (
        <li key={party}>{party}</li>
      ))}
    </ul>
  );
}
