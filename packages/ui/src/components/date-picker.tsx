import * as React from "react";
import { CalendarIcon } from "@heroicons/react/16/solid";
import { cn } from "cn";

import { formatDate, isDate, isoDay } from "../lib/date";
import { Button } from "./button";
import { Calendar } from "./calendar";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";

type DatePickerProps = {
  name: string;
  defaultValue?: string;
  value?: string;
  onValueChange?: (value: string) => void;
  min?: string;
  max?: string;
  required?: boolean;
  placeholder?: string;
  id?: string;
  className?: string;
} & Pick<
  React.ComponentProps<"button">,
  "aria-label" | "aria-invalid" | "aria-describedby"
>;

// Local midnight, as the calendar expects.
function toDay(iso: string | undefined) {
  if (!iso || !isDate(iso)) return undefined;
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(year!, month! - 1, day);
}

const yearsAhead = 10;

/**
 * Chooses a date, a calendar day with no zone, and submits it as ISO `YYYY-MM-DD`,
 * or "" for none. Put it in a `FormField`. `min` and `max` are ISO dates too, and
 * both can be chosen. Unless it's `required`, it offers Clear.
 *
 * Pass `defaultValue` to let it keep the choice, or `value` and `onValueChange`
 * to keep it yourself. For a time of day use a `TimePicker`, and for days always
 * in view a `Calendar`.
 */
function DatePicker({
  name,
  defaultValue,
  value: controlled,
  onValueChange,
  min,
  max,
  required,
  placeholder = "Choose a date",
  className,
  id: ownId,
  "aria-label": label,
  "aria-describedby": describedBy,
  ...trigger
}: DatePickerProps) {
  const generatedId = React.useId();
  const id = ownId ?? generatedId;
  const valueId = `${id}-value`;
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
          id={id}
          aria-label={label}
          // A label replaces a button's text, so the date joins the name or,
          // under a `<label>`, the description.
          aria-labelledby={label ? `${id} ${valueId}` : undefined}
          aria-describedby={
            label
              ? describedBy
              : [valueId, describedBy].filter(Boolean).join(" ")
          }
          {...trigger}
        >
          <span
            id={valueId}
            className={cn("truncate", !chosen && "text-muted-foreground")}
          >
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
          onSelect={(day) => (day ? choose(isoDay(day)) : setOpen(false))}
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
