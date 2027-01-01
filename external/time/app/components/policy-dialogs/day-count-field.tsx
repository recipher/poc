import { FormField } from "@poc/ui/components/form-field";
import { RadioGroup, RadioGroupItem } from "@poc/ui/components/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { type IsoWeekday, isoWeekdays } from "@poc/ui/lib/working-weeks";

import {
  type DayCount,
  dayCountChoices,
  restDayName,
  usualRestDay,
} from "../../lib/day-counts";
import type { FieldOf } from "./dialog-parts";

const names = {
  every: ["Every day", "Weekends and Holidays cost a day too"],
  exceptHolidays: ["Every day except Holidays", "Weekends cost a day"],
  exceptHolidaysAndRestDay: [
    "Every day except Holidays and the weekly rest day",
    "Any other day off costs a day",
  ],
} as const satisfies Record<DayCount["days"], readonly [string, string]>;

export function DayCountField({
  dayCount: chosen,
  onDayCount: setChosen,
  field,
}: {
  dayCount: DayCount;
  onDayCount: (dayCount: DayCount) => void;
  field: FieldOf;
}) {
  return (
    <>
      <FormField {...field("dayCount")} group label="Which days count">
        {(control) => (
          <RadioGroup
            {...control}
            name="dayCount"
            required
            value={chosen.days}
            onValueChange={(next) => {
              const days = next as DayCount["days"];
              setChosen(
                days === "exceptHolidaysAndRestDay"
                  ? { days, restDay: usualRestDay }
                  : { days },
              );
            }}
          >
            {dayCountChoices.map((days) => {
              const [name, hint] = names[days];
              return (
                <RadioGroupItem key={days} value={days} hint={hint}>
                  {name}
                </RadioGroupItem>
              );
            })}
          </RadioGroup>
        )}
      </FormField>
      {chosen.days === "exceptHolidaysAndRestDay" && (
        <FormField {...field("restDay")} label="Weekly rest day">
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
                <SelectTrigger {...control}>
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
    </>
  );
}
