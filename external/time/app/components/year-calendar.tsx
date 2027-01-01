import { formatDate, formatDateInFull, formatMonth } from "@poc/ui/lib/date";
import { cn } from "@poc/ui/lib/utils";

import {
  addDays,
  dayNumber,
  isoFrom,
  isoWeekdayOf,
  partsOf,
} from "../lib/days";
import type { LeaveYearBounds } from "../lib/leave-year";
import {
  type EmployedDays,
  heldOn,
  stateNames,
  type TimeOffState,
} from "../lib/time-off";
import { lengthInWords } from "../lib/policies";
import { categoryColour } from "../lib/type-colours";
import { countsEveryDay, type Unit } from "../lib/unit-facts";
import {
  dayLengthOf,
  dayOf,
  type Day,
  type WorkingCalendar,
} from "../lib/working-days";

export interface CalendarTimeOff {
  id: string;
  typeName: string;
  state: TimeOffState;
  firstDay: string;
  lastDay: string | null;
  startsAfternoon: boolean;
  endsMorning: boolean;
  colour: number;
  unit?: Unit;
  counted?: readonly string[];
}

export interface PickedDays {
  firstDay: string;
  lastDay?: string;
}

interface CalendarTimeOffProps {
  timeOff?: readonly CalendarTimeOff[];
  picked?: PickedDays;
  onPickDay?: (date: string, held?: string) => void;
  employed?: EmployedDays;
}

function outsideWords(employed: EmployedDays | undefined, date: string) {
  if (!employed) return undefined;
  if (date < employed.startDate) return "before the Start date";
  if (employed.leavingDate !== null && date > employed.leavingDate) {
    return "after the Leaving date";
  }
  return undefined;
}

function heldWords({
  morning,
  afternoon,
}: ReturnType<typeof heldOn<CalendarTimeOff>>) {
  const named = (piece: CalendarTimeOff) =>
    `${piece.typeName} (${stateNames[piece.state]})`;
  if (morning && morning === afternoon) return `, ${named(morning)}`;
  return [
    morning && `, ${named(morning)} in the morning`,
    afternoon && `, ${named(afternoon)} in the afternoon`,
  ]
    .filter(Boolean)
    .join("");
}

/**
 * One piece of Time off's strip along the bottom of a day's cell, in its
 * Type's Category colour, pale with a dashed edge while Requested: the whole
 * of it, or a Half day's half, with a gap between two halves.
 */
function HeldPart({
  piece,
  part,
}: {
  piece: CalendarTimeOff;
  part: "day" | "morning" | "afternoon";
}) {
  const colour = categoryColour(piece.colour);
  return (
    <span
      aria-hidden
      data-part={part}
      className={cn(
        "absolute bottom-0 h-2",
        part === "day" && "inset-x-0",
        part === "morning" && "left-0 w-1/2 border-r border-background",
        part === "afternoon" && "right-0 w-1/2 border-l border-background",
      )}
    >
      <span
        className={cn(
          "block size-full",
          piece.state === "requested"
            ? cn(colour.pale, "border border-dashed")
            : colour.solid,
        )}
      />
    </span>
  );
}

/** How each kind of day is drawn, in the calendar and its key. */
const dayClass: Record<Day["kind"], string> = {
  working: "",
  weekend: "day-non-working",
  holiday: "day-holiday",
  closure: "day-closure",
};

/** The weekdays' initials, Monday first, as each month heads its columns. */
const initials = ["M", "T", "W", "T", "F", "S", "S"];

/**
 * A Worker's Leave year as small months, `bounds.start`'s month to
 * `bounds.end`'s, each day marked as `calendar`, their Working days, has
 * it, with the theme's `day-` classes: a Worked Holiday is as any Working
 * day. Hovering a day names it and what it is, a Working day with its
 * length. The months reflow with the room they have, four across down to
 * one. Time's own, for My time off and a Worker's page in Team alike.
 * Standing Time off is a strip under the date, in its Type's Category
 * colour. Given `onPickDay`, each day is a button that picks it, or opens
 * the Time off holding it whole; given `employed`, a day before the Start
 * date or after the Leaving date can't be picked, and is struck out.
 */
export function YearCalendar({
  bounds,
  today,
  calendar,
  ...timeOff
}: {
  bounds: LeaveYearBounds;
  today: string;
  calendar: WorkingCalendar;
} & CalendarTimeOffProps) {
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
            {...timeOff}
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

/**
 * What a day is, in words, as hovering it and its label say, with a Working
 * day's length: a day of the Working week that the Worker's Working pattern
 * doesn't work is "Not a Working day", not a weekend.
 */
function dayWords(day: Day, calendar: WorkingCalendar, date: string) {
  switch (day.kind) {
    case "working": {
      const words = `Working day, ${lengthInWords(dayLengthOf(calendar, date))}`;
      if (day.floatingHoliday) {
        return `${words}: ${day.floatingHoliday} is a Floating Holiday`;
      }
      return day.workedHoliday
        ? `${words}: ${day.workedHoliday} is a Worked Holiday`
        : words;
    }
    case "weekend":
      return calendar.workingWeek.includes(isoWeekdayOf(date))
        ? "Not a Working day"
        : "Weekend";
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
  timeOff = [],
  picked,
  onPickDay,
  employed,
}: {
  first: string;
  bounds: LeaveYearBounds;
  today: string;
  calendar: WorkingCalendar;
} & CalendarTimeOffProps) {
  const { year, month } = partsOf(first);
  const last = isoFrom(year, month + 1, 0);
  const heading = formatMonth(first);
  // A Working pattern coming into force this month, if one does.
  const starts = calendar.patterns?.find(
    ({ from }) => from >= first && from <= last,
  );
  return (
    <section aria-label={heading} className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-sm font-medium whitespace-nowrap">{heading}</h2>
        {starts && (
          <span className="text-right text-xs text-balance text-muted-foreground">
            Working pattern changes {formatDate(starts.from, { year: false })}
          </span>
        )}
      </div>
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
          const held = heldOn(timeOff, date, today);
          const outside = outsideWords(employed, date);
          const label = `${formatDateInFull(date)}: ${dayWords(day, calendar, date)}${heldWords(held)}${outside ? `, ${outside}` : ""}${date === today ? ", today" : ""}`;
          const heldWhole = held.morning && held.afternoon;
          const isPicked =
            picked !== undefined &&
            date >= picked.firstDay &&
            date <= (picked.lastDay ?? picked.firstDay);
          const current = date === today ? ("date" as const) : undefined;
          // Time off is drawn only on the days it counts: Working days, and,
          // where every day counts, any other day too.
          const drawn = (piece: CalendarTimeOff | undefined) =>
            piece &&
            (piece.counted?.includes(date) ??
              (day.kind === "working" || countsEveryDay(piece.unit)))
              ? piece
              : undefined;
          const morning = drawn(held.morning);
          const afternoon = drawn(held.afternoon);
          const content = (
            <>
              {isPicked && (
                <span aria-hidden className="absolute inset-0 bg-primary/20" />
              )}
              {morning && morning === afternoon ? (
                <HeldPart piece={morning} part="day" />
              ) : (
                <>
                  {morning && <HeldPart piece={morning} part="morning" />}
                  {afternoon && <HeldPart piece={afternoon} part="afternoon" />}
                </>
              )}
              <span
                className={cn(
                  "relative",
                  // Clear of the strip.
                  (morning || afternoon) && "-mt-2",
                  outside && "text-muted-foreground/40",
                  date === today && "day-today",
                )}
              >
                {partsOf(date).day}
              </span>
            </>
          );
          return (
            <li
              key={date}
              style={style}
              aria-label={onPickDay ? undefined : label}
              aria-current={onPickDay ? undefined : current}
              title={label}
              className={cn(
                "relative flex h-8 items-center justify-center rounded-sm",
                !onPickDay && "overflow-hidden",
                dayClass[day.kind],
                outside && "line-through decoration-muted-foreground/40",
              )}
            >
              {onPickDay ? (
                <button
                  type="button"
                  aria-label={label}
                  aria-current={current}
                  aria-pressed={isPicked}
                  disabled={outside !== undefined && !heldWhole}
                  onClick={() =>
                    onPickDay(date, heldWhole ? held.morning?.id : undefined)
                  }
                  className="relative flex size-full items-center justify-center overflow-hidden rounded-sm focus-visible:z-10 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:cursor-not-allowed"
                >
                  {content}
                </button>
              ) : (
                content
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/**
 * What the calendar's marks mean: each of `types`, by name beside its
 * colour, and how Requested Time off and a Half day look, then the days.
 */
export function CalendarKey({
  types = [],
}: {
  types?: readonly { id: string; name: string; colour: number }[];
}) {
  return (
    <section aria-label="Key">
      <ul className="flex flex-col gap-1.5 text-xs text-muted-foreground">
        {types.map((type) => (
          <KeyLine
            key={type.id}
            swatch={categoryColour(type.colour).solid}
            text={type.name}
          />
        ))}
        {types.length > 0 && (
          <>
            <KeyLine
              swatch={cn(
                "border border-dashed",
                categoryColour(types[0]!.colour).pale,
              )}
              text="Requested: waiting for a decision"
            />
            <li>
              Half day: the left half for the morning, the right for the
              afternoon
            </li>
          </>
        )}
        <KeyLine
          swatch={dayClass.weekend}
          text="Weekend, or a day the Working pattern doesn’t work"
        />
        <KeyLine swatch={dayClass.holiday} text="Holiday" />
        <KeyLine
          swatch={cn("ring-1 ring-border", dayClass.closure)}
          text="Closure"
        />
        <li className="flex items-center gap-2">
          <span
            aria-hidden
            className="w-4 shrink-0 text-center day-today text-foreground"
          >
            7
          </span>
          Today
        </li>
        <li>
          Hover a day to see what it is, and how long a Working day is. A Worked
          Holiday is a Working day.
        </li>
      </ul>
    </section>
  );
}

/** A line of the key: a small cell drawn as `swatch`, and what it means. */
function KeyLine({ swatch, text }: { swatch: string; text: string }) {
  return (
    <li className="flex items-center gap-2">
      <span aria-hidden className={cn("h-3 w-4 shrink-0 rounded-sm", swatch)} />
      {text}
    </li>
  );
}
