import { Link } from "react-router";

import { weekdayShortText } from "../lib/days";

/**
 * A Worker's Missing days (ADR 0076), above their Week sheet, each a link
 * to `hrefOf` it, its week; nothing when they have none.
 */
export function MissingDays({
  missing,
  hrefOf,
}: {
  missing: string[];
  hrefOf: (date: string) => string;
}) {
  if (missing.length === 0) return null;
  return (
    <section
      aria-labelledby="missing-days"
      className="flex flex-col gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-800 dark:bg-amber-950"
    >
      <h2 id="missing-days" className="font-medium">
        Missing
      </h2>
      <p className="text-muted-foreground">
        {missing.length === 1
          ? "1 day needs a record."
          : `${missing.length} days need a record.`}
      </p>
      <ul className="flex flex-wrap gap-x-3 gap-y-1">
        {missing.map((date) => (
          <li key={date}>
            <Link to={hrefOf(date)} className="underline">
              {weekdayShortText(date)}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
