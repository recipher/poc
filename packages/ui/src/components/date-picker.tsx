import * as React from "react";
import { CalendarIcon } from "@heroicons/react/16/solid";
import { cn } from "cn";

import { formatDate, isDate } from "../lib/date";
import { Button } from "./button";
import { Calendar } from "./calendar";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";

type DatePickerProps = {
  /** The form field it submits the chosen date as, `YYYY-MM-DD`, or "". */
  name: string;
  /** The date it starts with, uncontrolled. One that isn't a real date chooses none. */
  defaultValue?: string;
  /** The chosen date, controlled, with `onValueChange`. */
  value?: string;
  onValueChange?: (value: string) => void;
  /** The first and last days it offers, `YYYY-MM-DD`. */
  min?: string;
  max?: string;
  /** Whether a date must be chosen: if not, it offers to clear one. */
  required?: boolean;
  placeholder?: string;
  id?: string;
  className?: string;
} & Pick<
  React.ComponentProps<"button">,
  "aria-label" | "aria-invalid" | "aria-describedby"
>;

/** `YYYY-MM-DD` as midnight that day, local time, as the calendar takes it. */
function toDay(iso: string | undefined) {
  if (!iso || !isDate(iso)) return undefined;
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(year!, month! - 1, day);
}

/** A day the calendar chose as `YYYY-MM-DD`. */
function toIso(day: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
}

/** How many years past this one the year list runs, with no `max`. */
const yearsAhead = 10;

/**
 * Picks a day from a calendar, with month and year lists to get to one far
 * off, and submits it as `YYYY-MM-DD` ("" for none). It shows the day as
 * `formatDate` does. Days outside `min` and `max` can't be chosen.
 */
function DatePicker({
  name,
  defaultValue,
  value: controlled,
  onValueChange,
  min,
  max,
  required,
  placeholder = "Pick a date",
  className,
  ...trigger
}: DatePickerProps) {
  const [open, setOpen] = React.useState(false);
  // Only ever a real date or "", so it never submits what it doesn't show.
  const [uncontrolled, setUncontrolled] = React.useState(() =>
    defaultValue && isDate(defaultValue) ? defaultValue : "",
  );
  const value = controlled ?? uncontrolled;
  const chosen = toDay(value);

  // The calendar stops the click that chooses a day, so the form never
  // hears of it: once the new date has rendered into the hidden input, an
  // `input` event from it tells the form, as typing would.
  const hidden = React.useRef<HTMLInputElement>(null);
  const announce = React.useRef(false);
  React.useEffect(() => {
    if (!announce.current) return;
    announce.current = false;
    hidden.current?.dispatchEvent(new Event("input", { bubbles: true }));
  }, [value]);

  const choose = (next: string) => {
    announce.current = next !== value;
    setUncontrolled(next);
    onValueChange?.(next);
    setOpen(false);
  };

  const first = toDay(min);
  const last = toDay(max);
  const today = new Date();
  const disabled = [
    ...(first ? [{ before: first }] : []),
    ...(last ? [{ after: last }] : []),
  ];

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <input ref={hidden} type="hidden" name={name} value={value} />
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          className={cn("justify-between font-normal", className)}
          {...trigger}
        >
          <span className={cn("truncate", !chosen && "text-muted-foreground")}>
            {chosen ? formatDate(value) : placeholder}
          </span>
          <CalendarIcon aria-hidden className="size-4 text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto gap-0 p-0">
        <Calendar
          mode="single"
          captionLayout="dropdown"
          weekStartsOn={1}
          selected={chosen}
          defaultMonth={
            chosen ??
            (last && last < today
              ? last
              : first && first > today
                ? first
                : today)
          }
          startMonth={first}
          endMonth={last ?? new Date(today.getFullYear() + yearsAhead, 11, 31)}
          disabled={disabled}
          // The chosen day, clicked again, keeps it: Clear is what clears.
          onSelect={(day) => (day ? choose(toIso(day)) : setOpen(false))}
        />
        {!required && chosen && (
          <div className="border-t p-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="w-full"
              onClick={() => choose("")}
            >
              Clear
            </Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

export { DatePicker };
