import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/16/solid";
import { data, Link, redirect } from "react-router";

import { CalendarKey, YearCalendar } from "../components/year-calendar";
import { policiesDataContext } from "../data/policies.server";
import { timeDataContext } from "../data/workers.server";
import { partsOf, shortDayText } from "../lib/days";
import { resolveLeaveYear, stackOf } from "../lib/effective-policy";
import { leaveYearBounds, yearOf } from "../lib/leave-year";
import { sectionPaths } from "../lib/sections";
import { sectionsOf } from "../lib/sections.server";
import { todayContext } from "../lib/today.server";
import { workingCalendarOf } from "../lib/working-days";

import type { Route } from "./+types/my-time";

/**
 * My time, for the User's own Worker, in the Leave year `:year` starts in,
 * or without it the one today falls in: their Leave year's start from their
 * Effective Policy, and their Working days in it. A User who owns no Worker
 * has no My time, so goes to `/`, which opens the section they do have. A
 * `:year` that isn't a year is Not found.
 */
export async function loader({ params, context }: Route.LoaderArgs) {
  const { myTime } = await sectionsOf(context);
  if (!myTime) throw redirect("/");
  const today = context.get(todayContext);
  const timeData = context.get(timeDataContext);
  const worker = await timeData.findWorker(myTime);
  if (!worker) throw data(null, { status: 404 });
  const policies = await context.get(policiesDataContext).policiesInUse();
  const { leaveYear } = resolveLeaveYear(
    stackOf(policies, {
      country: worker.country,
      accountId: worker.accountId,
      accountArchived: worker.account?.archived ?? false,
    }),
  );
  const year = yearOf(params.year, leaveYear, today);
  if (year === undefined) throw data(null, { status: 404 });
  const bounds = leaveYearBounds(leaveYear, year);
  const input = await timeData.workingCalendarInput(myTime, [
    ...new Set([partsOf(bounds.start).year, partsOf(bounds.end).year]),
  ]);
  if (!input) throw data(null, { status: 404 });
  return { year, bounds, today, calendar: workingCalendarOf(input) };
}

export function meta() {
  return [{ title: "My time" }];
}

/**
 * My time: the Leave year as twelve months, a switch to the year before or
 * after, and a panel beside it with the key under it. Below `xl` the panel
 * waits until there's something to show, and the key sits under the
 * calendar.
 */
export default function MyTime({ loaderData }: Route.ComponentProps) {
  const { year, bounds, today, calendar } = loaderData;
  return (
    <main className="flex flex-1 flex-col gap-6 p-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold">My time</h1>
          <p className="text-sm text-muted-foreground">
            Leave year {shortDayText(bounds.start)} – {shortDayText(bounds.end)}
          </p>
        </div>
        <nav aria-label="Leave years" className="flex items-center gap-1">
          <YearLink year={year - 1} label="Previous Leave year">
            <ChevronLeftIcon aria-hidden className="size-4" />
          </YearLink>
          <span className="w-12 text-center font-medium tabular-nums">
            {year}
          </span>
          <YearLink year={year + 1} label="Next Leave year">
            <ChevronRightIcon aria-hidden className="size-4" />
          </YearLink>
        </nav>
      </header>
      <div className="flex flex-col gap-6 xl:flex-row">
        <YearCalendar bounds={bounds} today={today} calendar={calendar} />
        <aside className="flex flex-col gap-4 xl:w-80 xl:shrink-0">
          <section
            aria-label="Panel"
            className="hidden min-h-40 rounded-xl border p-4 xl:block"
          />
          <CalendarKey />
        </aside>
      </div>
    </main>
  );
}

/** A link to My time in the Leave year starting in `year`. */
function YearLink({
  year,
  label,
  children,
}: {
  year: number;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <Link
      to={`${sectionPaths.myTime}/${year}`}
      aria-label={label}
      className="inline-flex size-8 items-center justify-center rounded-md hover:bg-muted"
    >
      {children}
    </Link>
  );
}
