import { Calendar } from "@poc/ui/components/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@poc/ui/components/popover";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@poc/ui/components/tooltip";
import { formatDateInFull, isoDay } from "@poc/ui/lib/date";
import { cn } from "@poc/ui/lib/utils";
import { isoWeekdays, type IsoWeekday } from "@poc/ui/lib/working-weeks";
import {
  createContext,
  use,
  useMemo,
  type ComponentProps,
  type ReactNode,
} from "react";
import { Link } from "react-router";

import type { Holiday } from "../data/holidays.server";
import { holidayLink } from "../lib/country";
import { localDate } from "../lib/dates";
import { highlightWhileOn, type Highlight } from "../lib/highlight";
import { isGone } from "../lib/is-gone";

/**
 * A year as twelve months. A day with Holidays names them, and opens the one it has or
 * lists them to choose from, so nothing needs a pointer that hovers.
 */
export function YearCalendar({
  year,
  holidays,
  search,
  highlight,
  workingDays,
  showsGone,
}: {
  year: number;
  holidays: readonly Holiday[];
  search: string;
  highlight: Highlight;
  /** The Country's Working week. */
  workingDays: readonly IsoWeekday[];
  /** Whether `holidays` may have Removed and Dropped ones, for the key to explain. */
  showsGone: boolean;
}) {
  const holidaysByDate = useMemo(() => {
    const byDate = new Map<string, Holiday[]>();
    for (const holiday of holidays) {
      byDate.set(holiday.date, [...(byDate.get(holiday.date) ?? []), holiday]);
    }
    return byDate;
  }, [holidays]);
  const modifiers = useMemo(() => {
    const marked: Date[] = [];
    const muted: Date[] = [];
    const regional: Date[] = [];
    for (const [date, onDate] of holidaysByDate) {
      marked.push(localDate(date));
      const kept = onDate.filter((holiday) => !isGone(holiday));
      if (kept.length === 0) muted.push(localDate(date));
      else if (kept.every(({ regions }) => regions.length > 0)) {
        regional.push(localDate(date));
      }
    }
    // ISO's Sunday is 7, and the calendar's 0.
    const dayOfWeek = isoWeekdays
      .filter((day) => !workingDays.includes(day))
      .map((day) => day % 7);
    return { marked, muted, regional, nonWorking: { dayOfWeek } };
  }, [holidaysByDate, workingDays]);
  const context = useMemo(
    () => ({ holidaysByDate, search, highlight }),
    [holidaysByDate, search, highlight],
  );

  return (
    <div className="@container flex flex-col gap-5">
      <CalendarKey showsGone={showsGone} />
      <CalendarContext value={context}>
        <Calendar
          month={new Date(year, 0, 1)}
          numberOfMonths={12}
          disableNavigation
          hideNavigation
          showOutsideDays={false}
          weekStartsOn={1}
          modifiers={modifiers}
          labels={labels}
          className="w-full p-0.5"
          classNames={{
            root: "w-full",
            months:
              "grid grid-cols-1 gap-x-6 gap-y-5 @sm:grid-cols-2 @xl:grid-cols-3 @4xl:grid-cols-4",
            month: "flex flex-col gap-1",
            month_caption: "flex h-6 items-center",
            weekday: "flex-1 text-2xs font-normal text-muted-foreground",
            week: "mt-px flex w-full gap-px",
            day: "relative flex-1 p-0 text-center",
          }}
          components={{ Day: CalendarDay }}
        />
      </CalendarContext>
    </div>
  );
}

/** Its shade in words, as its cell is all there is to read of a day with no Holiday. */
const labels = {
  labelGridcell: (day: Date, modifiers?: Record<string, boolean>) =>
    [
      formatDateInFull(isoDay(day)),
      modifiers?.today && "today",
      modifiers?.nonWorking && "non-working day",
    ]
      .filter(Boolean)
      .join(", "),
};

const CalendarContext = createContext<{
  holidaysByDate: ReadonlyMap<string, readonly Holiday[]>;
  search: string;
  highlight: Highlight;
} | null>(null);

type DayProps = ComponentProps<
  NonNullable<NonNullable<ComponentProps<typeof Calendar>["components"]>["Day"]>
>;

/**
 * Portalled popovers stay inside this cell in React's tree, so hover and
 * focus keep the day highlighted while the pointer is in the popover.
 */
function CalendarDay({
  day,
  modifiers,
  children,
  className,
  ...props
}: DayProps) {
  const calendar = use(CalendarContext);
  if (!calendar) throw new Error("A calendar day outside a YearCalendar");
  const { holidaysByDate, search, highlight } = calendar;
  // A day outside its month is hidden, but still rendered, so not marked.
  const marked = Boolean(modifiers.marked) && !day.outside;
  const muted = marked && Boolean(modifiers.muted);
  const regional = marked && Boolean(modifiers.regional);
  const nonWorking = Boolean(modifiers.nonWorking) && !day.outside;
  const holidays = marked ? (holidaysByDate.get(day.isoDate) ?? []) : [];
  const highlighted = marked && day.isoDate === highlight.date;
  const today = Boolean(modifiers.today) && !day.outside;
  const classes = cn(
    // Taller where there's one month across, to be pressed.
    "relative flex h-8 w-full items-center justify-center rounded-sm text-2xs @sm:h-6",
    // Not under a Holiday, whose text it would mute.
    nonWorking && (!marked || muted) && dayLooks.nonWorking,
    marked &&
      dayLooks[muted ? "gone" : regional ? "someRegions" : "wholeCountry"],
    highlighted && "outline-2 outline-ring",
  );
  const date = <span className={cn(today && "day-today")}>{children}</span>;

  return (
    <td
      {...props}
      // Above the days after it, so that they don't cover its outline.
      className={cn(className, highlighted && "z-10")}
      data-marked={marked || undefined}
      data-muted={muted || undefined}
      data-regional={regional || undefined}
      data-highlighted={highlighted || undefined}
      {...(marked && highlightWhileOn(day.isoDate, highlight))}
    >
      {holidays.length > 0 ? (
        <DayHolidays
          date={day.isoDate}
          today={today}
          holidays={holidays}
          search={search}
          className={classes}
        >
          {date}
        </DayHolidays>
      ) : (
        <span className={classes}>{date}</span>
      )}
    </td>
  );
}

/** What a day's look says of its Holiday, in words, for after its name. */
function aside({ regions, removed, dropped }: Holiday) {
  if (removed) return " (Removed)";
  if (dropped) return " (Dropped)";
  return regions.length > 0 ? " (some Regions)" : "";
}

/** Its name is struck through as its row's is, as its day may not be. */
function HolidayName({ holiday }: { holiday: Holiday }) {
  return (
    <>
      {isGone(holiday) ? <s>{holiday.name}</s> : holiday.name}
      {aside(holiday)}
    </>
  );
}

function DayHolidays({
  date,
  today,
  holidays,
  search,
  className,
  children,
}: {
  date: string;
  today: boolean;
  holidays: readonly Holiday[];
  search: string;
  className: string;
  children: ReactNode;
}) {
  const inFull = formatDateInFull(date);
  const label = `${inFull}${today ? ", today" : ""}: ${holidays.map((holiday) => holiday.name + aside(holiday)).join(", ")}`;
  const names = (
    <TooltipContent>
      <p>{inFull}</p>
      <ul>
        {holidays.map((holiday) => (
          <li key={holiday.id}>
            <HolidayName holiday={holiday} />
          </li>
        ))}
      </ul>
    </TooltipContent>
  );

  if (holidays.length === 1) {
    return (
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger asChild>
            <Link
              to={holidayLink(holidays[0], search)}
              aria-label={label}
              className={cn(className, "hover:opacity-80")}
            >
              {children}
            </Link>
          </TooltipTrigger>
          {names}
        </Tooltip>
      </TooltipProvider>
    );
  }

  return (
    <TooltipProvider>
      <Popover>
        <Tooltip>
          <TooltipTrigger asChild>
            <PopoverTrigger
              aria-label={label}
              className={cn(className, "cursor-pointer hover:opacity-80")}
            >
              {children}
            </PopoverTrigger>
          </TooltipTrigger>
          {names}
        </Tooltip>
        <PopoverContent className="w-auto gap-0 p-1">
          <ul>
            {holidays.map((holiday) => (
              <li key={holiday.id}>
                <Link
                  to={holidayLink(holiday, search)}
                  className="block rounded-sm px-2 py-1.5 hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
                >
                  <HolidayName holiday={holiday} />
                </Link>
              </li>
            ))}
          </ul>
        </PopoverContent>
      </Popover>
    </TooltipProvider>
  );
}

/**
 * Told apart by shape as well as colour: a Holiday the whole Country keeps has an edge all
 * round, and one only some Regions keep has just the line along the top, in a Category
 * colour. One that's gone has no fill and a dashed edge, and is struck through as its row
 * is.
 */
const dayLooks = {
  // Each in place of `day-holiday`'s own line.
  wholeCountry: "day-holiday border border-foreground shadow-none!",
  someRegions: "day-holiday shadow-[inset_0_2px_0_var(--category-5)]!",
  gone: "border border-dashed border-muted-foreground text-muted-foreground line-through",
  nonWorking: "day-non-working",
};

function CalendarKey({ showsGone }: { showsGone: boolean }) {
  return (
    <ul
      aria-label="Key"
      className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground"
    >
      {(
        [
          [dayLooks.wholeCountry, "Holiday in the whole Country"],
          [dayLooks.someRegions, "Holiday in some Regions"],
          ...(showsGone
            ? ([[dayLooks.gone, "Removed or Dropped"]] as const)
            : []),
          [dayLooks.nonWorking, "Non-working day"],
        ] as const
      ).map(([look, label]) => (
        <li key={label} className="flex items-center gap-1.5">
          <span
            aria-hidden
            className={cn(
              "flex h-4 w-5 items-center justify-center rounded-sm text-2xs",
              look,
            )}
          >
            {look === dayLooks.gone && "1"}
          </span>
          {label}
        </li>
      ))}
      <li className="flex items-center gap-1.5">
        <span aria-hidden className="text-2xs day-today text-foreground">
          1
        </span>
        Today
      </li>
    </ul>
  );
}
