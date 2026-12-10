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
import { cn } from "@poc/ui/lib/utils";
import {
  createContext,
  use,
  useMemo,
  type ComponentProps,
  type ReactNode,
} from "react";
import { Link } from "react-router";

import type { Holiday } from "../data/holidays.server";
import { holidayPath } from "../lib/country";

/**
 * A calendar of `year`, January to December, marking each day one of
 * `holidays` falls on (never its Observed date). A day whose Holidays are
 * all Removed or Dropped is muted. Hovering a marked day names its
 * Holidays. A day with one Holiday links to it, and a day with several opens
 * a popover of links to them, each keeping `search`, the lists' search, as
 * the list's rows do. The day of `highlighted` gets a ring on top of its
 * marking, and hovering or focusing a marked day calls `onHighlight` with
 * its date, and with nothing after.
 */
export function YearCalendar({
  year,
  holidays,
  search,
  highlighted,
  onHighlight,
}: {
  year: number;
  /** The Holidays listed beside it, already narrowed as the list is. */
  holidays: readonly Holiday[];
  /** The lists' search, which every link keeps. */
  search: string;
  /** The date highlighted, from the list or the calendar, if any. */
  highlighted: string | undefined;
  /** Called with a marked day's date while it's hovered or focused, and nothing after. */
  onHighlight: (date: string | undefined) => void;
}) {
  const days = useMemo(() => {
    const byDate = new Map<string, Holiday[]>();
    for (const holiday of holidays) {
      byDate.set(holiday.date, [...(byDate.get(holiday.date) ?? []), holiday]);
    }
    return byDate;
  }, [holidays]);
  const modifiers = useMemo(() => {
    const marked: Date[] = [];
    const muted: Date[] = [];
    for (const [date, on] of days) {
      marked.push(localDate(date));
      if (on.every(({ removed, dropped }) => removed || dropped)) {
        muted.push(localDate(date));
      }
    }
    return { marked, muted };
  }, [days]);
  const context = useMemo(
    () => ({ days, search, highlighted, onHighlight }),
    [days, search, highlighted, onHighlight],
  );

  return (
    <CalendarContext value={context}>
      <Calendar
        month={new Date(year, 0, 1)}
        numberOfMonths={12}
        disableNavigation
        hideNavigation
        showOutsideDays={false}
        weekStartsOn={1}
        modifiers={modifiers}
        className="w-full p-0"
        classNames={{
          months: "grid gap-6 @lg:grid-cols-2 @3xl:grid-cols-3",
          month: "flex w-56 flex-col gap-4",
        }}
        components={{ Day: CalendarDay }}
      />
    </CalendarContext>
  );
}

/** What the calendar's days need of it: its Holidays by date, and the search. */
const CalendarContext = createContext<{
  days: ReadonlyMap<string, readonly Holiday[]>;
  search: string;
  highlighted: string | undefined;
  onHighlight: (date: string | undefined) => void;
}>({
  days: new Map(),
  search: "",
  highlighted: undefined,
  onHighlight: () => undefined,
});

/** `2026-12-25` as midnight that day where the browser is, as the calendar's days are. */
function localDate(iso: string) {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(year, month - 1, day);
}

type DayProps = ComponentProps<
  NonNullable<NonNullable<ComponentProps<typeof Calendar>["components"]>["Day"]>
>;

/**
 * A day of the calendar: marked if a Holiday falls on it, muted if they're
 * all Removed or Dropped, naming its Holidays when hovered, and a link to
 * its Holiday if it has one or a popover of links if several. The cell
 * itself, whatever's inside it, carries the highlight (a ring on top of its
 * marking) and reports a marked day's hover and focus.
 */
function CalendarDay({
  day,
  modifiers,
  children,
  className,
  ...props
}: DayProps) {
  const { days, search, highlighted, onHighlight } = use(CalendarContext);
  // A day outside its month is hidden, but still rendered, so not marked.
  const marked = Boolean(modifiers.marked) && !day.outside;
  const muted = marked && Boolean(modifiers.muted);
  const holidays = marked ? (days.get(day.isoDate) ?? []) : [];
  const lit = marked && day.isoDate === highlighted;
  const classes = cn(
    "flex size-full items-center justify-center rounded-(--cell-radius) text-sm",
    marked &&
      (muted
        ? "bg-muted text-muted-foreground line-through"
        : "bg-primary font-medium text-primary-foreground"),
  );

  return (
    <td
      {...props}
      className={cn(className, lit && "z-10 ring-2 ring-ring")}
      data-marked={marked || undefined}
      data-muted={muted || undefined}
      data-highlighted={lit || undefined}
      {...(marked && {
        onPointerEnter: () => onHighlight(day.isoDate),
        onPointerLeave: () => onHighlight(undefined),
        onFocus: () => onHighlight(day.isoDate),
        onBlur: () => onHighlight(undefined),
      })}
    >
      {holidays.length > 0 ? (
        <DayHolidays holidays={holidays} search={search} className={classes}>
          {children}
        </DayHolidays>
      ) : (
        <span className={classes}>{children}</span>
      )}
    </td>
  );
}

/**
 * A marked day, in a tooltip naming its Holidays: a link to its Holiday if
 * it has one, or a popover of links to them if it has several (common across
 * Regions), each keeping `search`.
 */
function DayHolidays({
  holidays,
  search,
  className,
  children,
}: {
  holidays: readonly Holiday[];
  search: string;
  className: string;
  children: ReactNode;
}) {
  const names = (
    <TooltipContent>
      <ul>
        {holidays.map(({ id, name }) => (
          <li key={id}>{name}</li>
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
              to={{ pathname: holidayPath(holidays[0]), search }}
              aria-label={holidays[0].name}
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
              aria-label={holidays.map(({ name }) => name).join(", ")}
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
                  to={{ pathname: holidayPath(holiday), search }}
                  className="block rounded-sm px-2 py-1.5 hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
                >
                  {holiday.name}
                </Link>
              </li>
            ))}
          </ul>
        </PopoverContent>
      </Popover>
    </TooltipProvider>
  );
}
