import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/16/solid";
import { Link, type To } from "react-router";

import { shortDayText } from "../lib/days";
import type { LeaveYearBounds } from "../lib/leave-year";

/**
 * The Leave year shown, starting in `year`, between links to the ones
 * `before` and `after`, at `pathOf` their years. Where `shown` has more than
 * one of that name (ADR 0106), the dates they span in its place. Time's own, for My time off and a
 * Worker's page in Team.
 */
export function LeaveYears({
  year,
  shown,
  before,
  after,
  pathOf,
}: {
  year: number;
  shown: readonly LeaveYearBounds[];
  before: number;
  after: number;
  pathOf: (year: number) => To;
}) {
  return (
    <nav aria-label="Leave years" className="flex items-center gap-1">
      <YearLink to={pathOf(before)} label="Previous Leave year">
        <ChevronLeftIcon aria-hidden className="size-4" />
      </YearLink>
      {shown.length > 1 ? (
        <span className="px-1 text-center font-medium tabular-nums">
          {shortDayText(shown[0]!.start)} – {shortDayText(shown.at(-1)!.end)}
        </span>
      ) : (
        <span className="w-12 text-center font-medium tabular-nums">
          {year}
        </span>
      )}
      <YearLink to={pathOf(after)} label="Next Leave year">
        <ChevronRightIcon aria-hidden className="size-4" />
      </YearLink>
    </nav>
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
