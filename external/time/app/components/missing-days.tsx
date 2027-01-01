import { Alert, AlertDescription, AlertTitle } from "@poc/ui/components/alert";
import { formatDate } from "@poc/ui/lib/date";
import { Link } from "react-router";

export function MissingDays({
  missing,
  hrefOf,
}: {
  missing: string[];
  hrefOf: (date: string) => string;
}) {
  if (missing.length === 0) return null;
  return (
    <Alert tone="warning" role="region" aria-labelledby="missing-days">
      <AlertTitle>
        <h2 id="missing-days">Missing</h2>
      </AlertTitle>
      <AlertDescription className="flex flex-col gap-1">
        <span>
          {missing.length === 1
            ? "1 day needs a record."
            : `${missing.length} days need a record.`}
        </span>
        <ul className="flex flex-wrap gap-x-3 gap-y-1">
          {missing.map((date) => (
            <li key={date}>
              <Link to={hrefOf(date)}>
                {formatDate(date, { weekday: true, year: false })}
              </Link>
            </li>
          ))}
        </ul>
      </AlertDescription>
    </Alert>
  );
}
