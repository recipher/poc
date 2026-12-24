import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/16/solid";
import { Link, type To } from "react-router";

import type { LeaveYearBounds } from "../lib/leave-year";
import { leaveYearDatesText } from "../lib/leave-year-names";

/**
 * The dates of the Leave year `shown`, or those they span where its `:year`
 * names more than one (ADR 0106), between links to the ones `before` and
 * `after`, at `pathOf` their years. Time's own, for My time off and a
 * Worker's page in Team, with what they go by beside them, if it's said.
 */
export function LeaveYears({
  shown,
  before,
  after,
  pathOf,
  goesBy,
}: {
  shown: readonly LeaveYearBounds[];
  before: number;
  after: number;
  pathOf: (year: number) => To;
  /** That they go by the Worker's Start date, where they do (`byStartDateText`). */
  goesBy?: string | undefined;
}) {
  const years = (
    <nav aria-label="Leave years" className="flex items-center gap-1">
      <YearLink to={pathOf(before)} label="Previous Leave year">
        <ChevronLeftIcon aria-hidden className="size-4" />
      </YearLink>
      <span className="px-1 text-center font-medium tabular-nums">
        {leaveYearDatesText({ start: shown[0]!.start, end: shown.at(-1)!.end })}
      </span>
      <YearLink to={pathOf(after)} label="Next Leave year">
        <ChevronRightIcon aria-hidden className="size-4" />
      </YearLink>
    </nav>
  );
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
      {years}
      {goesBy && <p className="text-sm text-muted-foreground">{goesBy}</p>}
    </div>
  );
}

function YearLink({
  to,
  label,
  children,
}: {
  to: To;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <Link
      to={to}
      aria-label={label}
      className="inline-flex size-8 items-center justify-center rounded-md hover:bg-muted"
    >
      {children}
    </Link>
  );
}
