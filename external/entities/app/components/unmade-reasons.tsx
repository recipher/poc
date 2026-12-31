import { listInWords, unmadeReasonWords } from "../lib/schedules/generations";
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
  const countryYears = [
    ...new Set(
      reasons
        .filter(({ kind }) => kind === "missing-country-year")
        .map(unmadeReasonWords),
    ),
  ].sort();
  const parties = [
    ...new Set(
      reasons
        .filter(({ kind }) => kind !== "missing-country-year")
        .map(unmadeReasonWords),
    ),
  ];
  return (
    <ul className="list-disc pl-5">
      {countryYears.length > 0 && (
        <li>
          Entities doesn’t hold the Holidays for {listInWords(countryYears)}
        </li>
      )}
      {parties.map((party) => (
        <li key={party}>{party}</li>
      ))}
    </ul>
  );
}
