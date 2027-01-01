import { type ReactNode, useId } from "react";

import { cn } from "cn";
import { DatePicker } from "./date-picker";
import { FormField } from "./form-field";

/** ISO `YYYY-MM-DD`, or "" for none. */
export interface DateRangeValue {
  first: string;
  last: string;
}

interface RangeEnd {
  name: string;
  label: string;
  id?: string;
  hint?: string;
  error?: string;
  placeholder?: string;
}

interface DateRangeProps {
  first: RangeEnd;
  last: RangeEnd;
  value: DateRangeValue;
  onValueChange: (value: DateRangeValue) => void;
  min?: string;
  max?: string;
  required?: boolean;
  size?: "default" | "sm";
  between?: ReactNode;
}

/**
 * Chooses a first and a last date, in two `DatePicker`s that limit each other, side
 * by side, or one above the other on a phone. Each submits under its own `name`, and
 * neither can be outside `min` and `max`, which can both be chosen.
 *
 *     <DateRange
 *       first={{ ...checks.field("firstDay"), label: "First day" }}
 *       last={{ ...checks.field("lastDay"), label: "Last day" }}
 *       value={{ first, last }}
 *       onValueChange={setRange}
 *       required
 *     />
 *
 * It draws each date's `FormField` itself, so it goes straight in the form.
 *
 * - A `required` range never lacks an end for long: a first date after the last, or
 *   given before it, moves the last to the same day.
 * - Any other may be open at either end, so the first can't be after the last, and
 *   each offers Clear.
 *
 * `size="sm"` is for a list's filters, in a filter of kind `other`. It has no room for
 * labels, hints or errors: each `label` is read out instead, so make it whole, "Pay
 * date from", and show the short word as the `placeholder`.
 *
 * `between` is a narrow field that sets one end from the other, such as how many
 * weeks it lasts. For one date use a `DatePicker`.
 */
export function DateRange({
  first,
  last,
  value,
  onValueChange,
  min,
  max,
  required,
  size = "default",
  between,
}: DateRangeProps) {
  const generatedId = useId();
  const end = (
    of: "first" | "last",
    {
      name,
      label,
      placeholder,
      id = `${generatedId}-${of}`,
      ...help
    }: RangeEnd,
    limits: { min?: string | undefined; max?: string | undefined },
    choose: (date: string) => void,
  ) => {
    const picker = {
      name,
      placeholder,
      value: value[of],
      onValueChange: choose,
      required,
      ...limits,
    };
    return size === "sm" ? (
      <DatePicker
        {...picker}
        id={id}
        aria-label={label}
        className="h-8 min-w-0"
      />
    ) : (
      <FormField {...help} name={name} id={id} label={label}>
        {(control) => <DatePicker {...picker} {...control} />}
      </FormField>
    );
  };
  return (
    <div
      data-slot="date-range"
      className={cn(
        "grid grid-cols-1",
        size === "sm" ? "gap-2" : "gap-3",
        between
          ? "sm:grid-cols-[minmax(0,1fr)_5rem_minmax(0,1fr)]"
          : "sm:grid-cols-2",
      )}
    >
      {end(
        "first",
        first,
        { min, max: required ? max : value.last || max },
        (date) =>
          onValueChange({
            first: date,
            last: required && date > value.last ? date : value.last,
          }),
      )}
      {between}
      {end("last", last, { min: value.first || min, max }, (date) =>
        onValueChange({ ...value, last: date }),
      )}
    </div>
  );
}
