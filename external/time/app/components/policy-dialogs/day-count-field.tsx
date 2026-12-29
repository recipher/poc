import { FormField } from "@poc/ui/components/form-field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { type IsoWeekday, isoWeekdays } from "@poc/ui/lib/working-weeks";
import { useId, useState } from "react";

import {
  type DayCount,
  dayCountChoices,
  everyDayCounts,
  restDayName,
  usualRestDay,
} from "../../lib/day-counts";
import { tickClass } from "../../lib/dialog-form";
import { dayCountSetting } from "../../lib/type-settings/day-count";
import type { Fields } from "../../lib/type-settings/setting";

/** Each Day count as the dialog offers it, with a hint. */
const names = {
  every: ["Every day", "Weekends and Holidays cost a day too"],
  exceptHolidays: ["Every day except Holidays", "Weekends cost a day"],
  exceptHolidaysAndRestDay: [
    "Every day except Holidays and the weekly rest day",
    "Any other day off costs a day",
  ],
} as const satisfies Record<DayCount["days"], readonly [string, string]>;

/**
 * Which days a Type in calendar days counts, as the Type dialog asks it
 * (ADR 0119), and which weekday is the rest day where that's left out.
 */
export function DayCountField({
  initial,
  values,
  errors,
}: {
  /** What it starts as, every day where nothing is. */
  initial: DayCount | undefined;
  /** The form's fields as last sent, if refused. */
  values: Fields | undefined;
  errors: Partial<Record<string, string>>;
}) {
  const id = useId();
  const [chosen, setChosen] = useState<DayCount>(
    (values
      ? dayCountSetting.form.read(
          values,
          { unit: "calendarDays", newId: () => "" },
          () => undefined,
        ).dayCount
      : initial) ?? everyDayCounts,
  );
  return (
    <fieldset aria-labelledby={`${id}-days`} className="flex flex-col gap-1.5">
      <legend id={`${id}-days`} className="mb-1.5 text-sm font-medium">
        Which days count
      </legend>
      {dayCountChoices.map((days) => {
        const [name, hint] = names[days];
        return (
          <label key={days} className="flex items-center gap-2">
            <input
              type="radio"
              name="dayCount"
              value={days}
              className={tickClass}
              checked={chosen.days === days}
              onChange={() =>
                setChosen(
                  days === "exceptHolidaysAndRestDay"
                    ? { days, restDay: usualRestDay }
                    : { days },
                )
              }
            />
            {/* One flex item, so the name and its hint wrap as text. */}
            <span>
              {name}{" "}
              <span className="text-xs text-muted-foreground">{hint}</span>
            </span>
          </label>
        );
      })}
      {errors.dayCount && (
        <p className="text-xs font-medium text-destructive">
          {errors.dayCount}
        </p>
      )}
      {chosen.days === "exceptHolidaysAndRestDay" && (
        <FormField
          name="restDay"
          id={`${id}-rest-day`}
          label="Weekly rest day"
          error={errors.restDay}
        >
          {(control) => (
            <>
              <input type="hidden" name="restDay" value={chosen.restDay} />
              <Select
                value={String(chosen.restDay)}
                onValueChange={(restDay) =>
                  setChosen({
                    days: chosen.days,
                    restDay: Number(restDay) as IsoWeekday,
                  })
                }
              >
                <SelectTrigger
                  id={control.id}
                  aria-describedby={control["aria-describedby"]}
                  aria-invalid={control["aria-invalid"]}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {isoWeekdays.map((weekday) => (
                    <SelectItem key={weekday} value={String(weekday)}>
                      {restDayName(weekday)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </>
          )}
        </FormField>
      )}
    </fieldset>
  );
}
