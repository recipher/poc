import { cn } from "@poc/ui/lib/utils";

import {
  addDays,
  dayNumber,
  dayText,
  isoFrom,
  isoWeekdayOf,
  monthText,
  partsOf,
} from "../lib/days";
import type { LeaveYearBounds } from "../lib/leave-year";
import { dayOf, type Day, type WorkingCalendar } from "../lib/working-days";

/** The weekdays' initials, Monday first, as each month heads its columns. */
const initials = ["M", "T", "W", "T", "F", "S", "S"];

/** The hatching a Closure is drawn with, in the calendar and its key. */
const hatched =
  "bg-[repeating-linear-gradient(135deg,var(--color-muted)_0_4px,transparent_4px_8px)]";

/**
 * A Worker's Leave year as small months, `bounds.start`'s month to
 * `bounds.end`'s, each day marked as `calendar`, their Working days, has
 * it: weekend days faint, a Holiday greyed with a mark, a Closure hatched,
 * a Worked Holiday as any Working day, and `today` ringed. Hovering a day
 * names it and what it is. The months reflow with the room they have, four
 * across down to one. Read-only, and Time's own, for My time and a
 * Worker's page in Team alike.
 */
export function YearCalendar({
  bounds,
  today,
  calendar,
}: {
  bounds: LeaveYearBounds;
  today: string;
  calendar: WorkingCalendar;
}) {
  return (
    <div className="@container min-w-0 flex-1">
      <div className="grid grid-cols-1 gap-x-6 gap-y-5 @lg:grid-cols-2 @3xl:grid-cols-3 @5xl:grid-cols-4">
        {monthsOf(bounds).map((first) => (
          <Month
            key={first}
            first={first}
            bounds={bounds}
            today={today}
            calendar={calendar}
          />
        ))}
      </div>
    </div>
  );
}

/** The first day of each month `bounds` touches. */
function monthsOf({ start, end }: LeaveYearBounds) {
  const months: string[] = [];
  const { year, month } = partsOf(start);
  for (let first = isoFrom(year, month, 1); first <= end;) {
    months.push(first);
    const parts = partsOf(first);
    first = isoFrom(parts.year, parts.month + 1, 1);
  }
  return months;
}

/** Every day from `first` to `last`. */
function eachDay(first: string, last: string) {
  return Array.from(
    { length: dayNumber(last) - dayNumber(first) + 1 },
    (_, i) => addDays(first, i),
  );
}

/** What a day is, in words, as hovering it and its label say. */
function dayWords(day: Day) {
  switch (day.kind) {
    case "working":
      return day.workedHoliday
        ? `Working day: ${day.workedHoliday} is a Worked Holiday`
        : "Working day";
    case "weekend":
      return "Weekend";
    case "holiday":
      return `${day.name} (Holiday)`;
    case "closure":
      return day.name ? `${day.name} (Closure)` : "Closure";
  }
}

/**
 * One month: its name, the weekdays' initials, and its days in a grid of
 * seven, Monday first. Days outside the Leave year are left blank.
 */
function Month({
  first,
  bounds,
  today,
  calendar,
}: {
  first: string;
  bounds: LeaveYearBounds;
  today: string;
  calendar: WorkingCalendar;
}) {
  const { year, month } = partsOf(first);
  const last = isoFrom(year, month + 1, 0);
  const heading = monthText(first);
  return (
    <section aria-label={heading} className="flex flex-col gap-1.5">
      <h2 className="text-sm font-medium">{heading}</h2>
      <div
        aria-hidden
        className="grid grid-cols-7 text-center text-xs text-muted-foreground"
      >
        {initials.map((initial, index) => (
          <span key={index}>{initial}</span>
        ))}
      </div>
      <ol className="grid grid-cols-7 gap-px text-center text-xs tabular-nums">
        {eachDay(first, last).map((date) => {
          const style =
            date === first
              ? { gridColumnStart: isoWeekdayOf(date) }
              : undefined;
          if (date < bounds.start || date > bounds.end) {
            return <li key={date} aria-hidden style={style} className="h-8" />;
          }
          const day = dayOf(calendar, date);
          const label = `${dayText(date)}: ${dayWords(day)}${date === today ? ", today" : ""}`;
          return (
            <li
              key={date}
              style={style}
              aria-label={label}
              aria-current={date === today ? "date" : undefined}
              title={label}
              className={cn(
                "relative flex h-8 items-center justify-center",
                day.kind === "weekend" && "text-muted-foreground/50",
                day.kind === "holiday" && "bg-muted text-muted-foreground",
                day.kind === "closure" && cn(hatched, "text-muted-foreground"),
              )}
            >
              <span
                className={cn(
                  date === today &&
                    "rounded-full px-1.5 py-0.5 font-medium ring-2 ring-primary",
                )}
              >
                {partsOf(date).day}
              </span>
              {day.kind === "holiday" && <HolidayMark />}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** The mark in a Holiday's corner. */
function HolidayMark() {
  return (
    <span className="absolute top-0.5 right-0.5 size-1 rounded-full bg-foreground/50" />
  );
}

/** What the calendar's marks mean. */
export function CalendarKey() {
  return (
    <section aria-label="Key">
      <ul className="flex flex-col gap-1.5 text-xs text-muted-foreground">
        <li className="flex items-center gap-2">
          <span className="w-4 text-center text-muted-foreground/50">7</span>
          Weekend
        </li>
        <li className="flex items-center gap-2">
          <span className="relative h-3 w-4 bg-muted">
            <HolidayMark />
          </span>
          Holiday
        </li>
        <li className="flex items-center gap-2">
          <span className={cn("h-3 w-4 ring-1 ring-border", hatched)} />
          Closure
        </li>
        <li className="flex items-center gap-2">
          <span className="size-3 rounded-full ring-2 ring-primary" />
          Today
        </li>
        <li>
          A Worked Holiday is a Working day: hover a day to see what it is.
        </li>
      </ul>
    </section>
  );
}
