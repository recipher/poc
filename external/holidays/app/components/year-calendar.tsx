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
import { holidayLink } from "../lib/country";
import { localDate } from "../lib/dates";
import { highlightWhileOn, type Highlight } from "../lib/highlight";

export function YearCalendar({
  year,
  holidays,
  search,
  highlight,
}: {
  year: number;
  holidays: readonly Holiday[];
  search: string;
  highlight: Highlight;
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
      const kept = onDate.filter(
        ({ removed, dropped }) => !removed && !dropped,
      );
      if (kept.length === 0) muted.push(localDate(date));
      else if (kept.every(({ regions }) => regions.length > 0)) {
        regional.push(localDate(date));
      }
    }
    return { marked, muted, regional, weekend: { dayOfWeek: [0, 6] } };
  }, [holidaysByDate]);
  const context = useMemo(
    () => ({ holidaysByDate, search, highlight }),
    [holidaysByDate, search, highlight],
  );

  return (
    <div className="@container flex flex-col gap-4">
      <CalendarContext value={context}>
        <Calendar
          month={new Date(year, 0, 1)}
          numberOfMonths={12}
          disableNavigation
          hideNavigation
          showOutsideDays={false}
          weekStartsOn={1}
          modifiers={modifiers}
          className="w-full p-0.5 [--cell-size:--spacing(6)]"
          classNames={{
            root: "w-full",
            months:
              "grid grid-cols-2 gap-x-6 gap-y-5 @xl:grid-cols-3 @4xl:grid-cols-4",
            month: "flex flex-col gap-1",
            month_caption: "flex h-6 items-center",
            weekday: "flex-1 text-[11px] font-normal text-muted-foreground",
            week: "mt-px flex w-full gap-px",
            day: "relative flex-1 p-0 text-center",
            // Not the cell's `bg-muted`, which would look like a muted day's
            // marking: `CalendarDay` marks today with a dot.
            today: "",
          }}
          components={{ Day: CalendarDay }}
        />
      </CalendarContext>
      <CalendarKey />
    </div>
  );
}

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
  const weekend = Boolean(modifiers.weekend) && !day.outside;
  const holidays = marked ? (holidaysByDate.get(day.isoDate) ?? []) : [];
  const highlighted = marked && day.isoDate === highlight.date;
  const classes = cn(
    "relative flex h-6 w-full items-center justify-center rounded-sm text-[11px]",
    weekend && !marked && "bg-muted/60 text-muted-foreground",
    marked &&
      cn(
        "border",
        muted
          ? looks.muted
          : cn("font-semibold", regional ? looks.regional : looks.country),
      ),
    modifiers.today &&
      "font-semibold after:absolute after:bottom-0.5 after:size-1 after:rounded-full after:bg-current",
    highlighted && "ring-2 ring-ring",
  );

  return (
    <td
      {...props}
      // Above the days after it, so their markings don't cover its ring.
      className={cn(className, highlighted && "z-10")}
      data-marked={marked || undefined}
      data-muted={muted || undefined}
      data-regional={regional || undefined}
      data-highlighted={highlighted || undefined}
      {...(marked && highlightWhileOn(day.isoDate, highlight))}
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
              to={holidayLink(holidays[0], search)}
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
                  to={holidayLink(holiday, search)}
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

const looks = {
  country: "border-emerald-500 bg-emerald-50 text-emerald-900",
  regional: "border-violet-500 bg-violet-50 text-violet-900",
  muted:
    "border-dashed border-muted-foreground/50 text-muted-foreground line-through",
};

function CalendarKey() {
  return (
    <p className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
      {(
        [
          [looks.country, "Whole Country"],
          [looks.regional, "Some Regions"],
          [looks.muted, "Removed or Dropped"],
          ["border-transparent bg-muted/60", "Weekend"],
        ] as const
      ).map(([look, label]) => (
        <span key={label} className="flex items-center gap-1">
          <span
            aria-hidden
            className={cn("inline-block h-3 w-4 rounded-sm border", look)}
          />
          {label}
        </span>
      ))}
    </p>
  );
}
