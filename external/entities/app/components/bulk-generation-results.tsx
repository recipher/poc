import { useId } from "react";
import { Link } from "react-router";

import { schedulesPath, useOtherPayGroupSearch } from "../lib/schedule-search";
import type {
  BulkGenerationResultsShown,
  ShownResult,
} from "../lib/schedules/bulk-generation-results";

/**
 * What became of each Cycle a Bulk generation covers, problems first, below
 * the Countries and years whose Holidays are missing.
 */
export function BulkGenerationResults({
  results: { missingHolidays, problems, others, notReached },
}: {
  results: BulkGenerationResultsShown;
}) {
  return (
    <>
      {missingHolidays.length > 0 && (
        <ul className="list-disc pl-5 text-sm">
          {missingHolidays.map(({ countryYear, cycles }) => (
            <li key={countryYear}>
              {`Entities doesn’t hold the Holidays for ${countryYear} · ${cycles} ${cycles === 1 ? "Cycle" : "Cycles"}`}
            </li>
          ))}
        </ul>
      )}
      <Results
        heading={
          problems.length === 1
            ? "1 Cycle needs attention"
            : `${problems.length} Cycles need attention`
        }
        results={problems}
      />
      <Results
        heading={problems.length > 0 ? "Other Cycles" : "Cycles"}
        results={others}
      />
      <Results heading="Not reached" results={notReached} />
    </>
  );
}

function Results({
  heading,
  results,
}: {
  heading: string;
  results: readonly ShownResult[];
}) {
  const headingId = useId();
  const search = useOtherPayGroupSearch();
  if (results.length === 0) return null;
  return (
    <section>
      <h3 id={headingId} className="font-medium">
        {heading}
      </h3>
      <ul
        aria-labelledby={headingId}
        className="flex flex-col divide-y text-sm"
      >
        {results.map((result, index) => (
          <li key={index} className="flex flex-col items-start py-2">
            <Link
              to={{
                pathname: `${schedulesPath}/${result.payGroupId}`,
                search,
              }}
              className="font-medium underline-offset-4 hover:underline"
            >
              {result.legalName} · {result.payGroupName}
            </Link>
            <span className="text-muted-foreground">{result.cycle}</span>
            {result.outcome && <span>{result.outcome}</span>}
            {result.skipped.length > 0 && (
              <ul className="list-disc pl-5">
                {result.skipped.map((period) => (
                  <li key={period}>{period}</li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
