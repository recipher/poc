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
import {
  type EmployedDays,
  halvesOn,
  stateNames,
  type TimeOffState,
} from "../lib/time-off";
import { typeColour } from "../lib/type-colours";
import { dayOf, type Day, type WorkingCalendar } from "../lib/working-days";

/** Standing Time off as the calendar draws it. */
export interface CalendarTimeOff {
  id: string;
  typeName: string;
  state: TimeOffState;
  firstDay: string;
  /** Its last day, or `null` while it has no end date: drawn to today. */
  lastDay: string | null;
  startsAfternoon: boolean;
  endsMorning: boolean;
  /** Its Type's place in the palette (`colourIndexes`). */
  colour: number;
}

/** The days picked for new Time off: a first, and a last once clicked. */
export interface PickedDays {
  firstDay: string;
  lastDay?: string;
}

/** What the calendar draws and does beyond the Working days. */
interface CalendarTimeOffProps {
  /** Standing Time off, drawn in its Type's colour. */
  timeOff?: readonly CalendarTimeOff[];
  /** The days picked for new Time off, marked. */
  picked?: PickedDays;
  /**
   * Makes each day a button, clicked to pick it, given the id of the Time
   * off holding both its halves, if any, to open instead.
   */
  onPickDay?: (date: string, held?: string) => void;
  /**
   * The Worker's Start date and Leaving date: a day outside them can't be
   * picked, only opened when Time off holds it whole, and says so.
   */
  employed?: EmployedDays;
}

/** Where `date` falls outside `employed`, in words, if it does. */
function outsideWords(employed: EmployedDays | undefined, date: string) {
  if (!employed) return undefined;
  if (date < employed.startDate) return "before the Start date";
  if (employed.leavingDate !== null && date > employed.leavingDate) {
    return "after the Leaving date";
  }
  return undefined;
}

/** The Time off holding each half of `date`, if any. */
function heldOn(
  timeOff: readonly CalendarTimeOff[],
  date: string,
  today: string,
) {
  let morning: CalendarTimeOff | undefined;
  let afternoon: CalendarTimeOff | undefined;
  // Time off with a last day first: Open Absence never takes a half that
  // Leave it runs into holds (ADR 0067).
  const ordered = [
    ...timeOff.filter(({ lastDay }) => lastDay !== null),
    ...timeOff.filter(({ lastDay }) => lastDay === null),
  ];
  for (const piece of ordered) {
    const lastDay =
      piece.lastDay ?? (today < piece.firstDay ? piece.firstDay : today);
    const halves = halvesOn({ ...piece, lastDay }, date);
    if (halves.morning) morning ??= piece;
    if (halves.afternoon) afternoon ??= piece;
  }
  return { morning, afternoon };
}

/** What Time off holds of a day, in words, for its label. */
function heldWords({ morning, afternoon }: ReturnType<typeof heldOn>) {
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
 * What one piece of Time off holds of a day's cell, all of it or half, in
 * its colour. A whole day is one block, so a Requested one's dashed edge
 * goes round the day and never down its middle, through the date.
 */
function HeldPart({
  piece,
  part,
}: {
  piece: CalendarTimeOff;
  part: "day" | "morning" | "afternoon";
}) {
  const colour = typeColour(piece.colour);
  return (
    <span
      aria-hidden
      className={cn(
        "absolute inset-y-0",
        part === "day" && "inset-x-0",
        part === "morning" && "left-0 w-1/2",
        part === "afternoon" && "right-0 w-1/2",
        piece.state === "requested"
          ? cn(colour.pale, "border border-dashed")
          : colour.solid,
      )}
    />
  );
}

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
 * across down to one. Time's own, for My time off and a
 * Worker's page in Team alike. Standing Time off fills its days in its
 * Type's colour, solid when Approved or Recorded and pale with a dashed
 * edge when Requested, a Half day half the cell. Given `onPickDay`, each
 * day is a button that picks it, or opens the Time off holding it whole;
 * given `employed`, a day before the Start date or after the Leaving date
 * can't be picked, and is faint.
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

/** What a day is, in words, as hovering it and its label say. */
function dayWords(day: Day) {
  switch (day.kind) {
    case "working":
      if (day.floatingHoliday) {
        return `Working day: ${day.floatingHoliday} is a Floating Holiday`;
      }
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
          const held = heldOn(timeOff, date, today);
          const outside = outsideWords(employed, date);
          const label = `${dayText(date)}: ${dayWords(day)}${heldWords(held)}${outside ? `, ${outside}` : ""}${date === today ? ", today" : ""}`;
          const heldWhole = held.morning && held.afternoon;
          const isPicked =
            picked !== undefined &&
            date >= picked.firstDay &&
            date <= (picked.lastDay ?? picked.firstDay);
          const current = date === today ? ("date" as const) : undefined;
          const content = (
            <>
              {held.morning && held.morning === held.afternoon ? (
                <HeldPart piece={held.morning} part="day" />
              ) : (
                <>
                  {held.morning && (
                    <HeldPart piece={held.morning} part="morning" />
                  )}
                  {held.afternoon && (
                    <HeldPart piece={held.afternoon} part="afternoon" />
                  )}
                </>
              )}
              <span
                className={cn(
                  "relative",
                  date === today &&
                    "rounded-full px-1.5 py-0.5 font-medium ring-2 ring-primary",
                )}
              >
                {partsOf(date).day}
              </span>
              {day.kind === "holiday" && <HolidayMark />}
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
                "relative flex h-8 items-center justify-center",
                day.kind === "weekend" && "text-muted-foreground/50",
                day.kind === "holiday" && "bg-muted text-muted-foreground",
                day.kind === "closure" && cn(hatched, "text-muted-foreground"),
                isPicked && "bg-primary/20",
                outside && "text-muted-foreground/40 line-through",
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
                  className="flex size-full items-center justify-center rounded-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:cursor-not-allowed"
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

/** The mark in a Holiday's corner. */
function HolidayMark() {
  return (
    <span className="absolute top-0.5 right-0.5 size-1 rounded-full bg-foreground/50" />
  );
}

/**
 * What the calendar's marks mean: each of `types`, in its colour, and how
 * Requested Time off and a Half day look, then the days.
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
          <li key={type.id} className="flex items-center gap-2">
            <span
              className={cn(
                "h-3 w-4 rounded-sm",
                typeColour(type.colour).solid,
              )}
            />
            {type.name}
          </li>
        ))}
        {types.length > 0 && (
          <>
            <li className="flex items-center gap-2">
              <span
                className={cn(
                  "h-3 w-4 rounded-sm border border-dashed",
                  typeColour(types[0]!.colour).pale,
                )}
              />
              Requested: waiting for a decision
            </li>
            <li>Half days fill half a cell.</li>
          </>
        )}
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
