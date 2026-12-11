import { TrashIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { CountryWithFlag } from "@poc/ui/components/country-with-flag";
import { countryName, type Country } from "@poc/ui/lib/countries";
import { cn } from "@poc/ui/lib/utils";
import { Form, useFetcher } from "react-router";

import {
  isoWeekdayNames,
  isoWeekdays,
  isoWeekdayShortNames,
  type IsoWeekday,
  type WorkingWeek,
} from "../lib/working-weeks";

/**
 * The Working weeks grid: a row for each Country listed, by name with its
 * flag, in the order given, and a column for each day, Monday to Sunday,
 * each a toggle, filled for a Working day, that saves at once. Each row
 * ends with its Remove button.
 */
export function WorkingWeeksGrid({
  workingWeeks,
}: {
  workingWeeks: WorkingWeek[];
}) {
  return (
    <table aria-label="Working weeks" className="w-fit text-sm">
      <thead>
        <tr className="border-b">
          <th scope="col" className="py-2 pr-6 text-left font-medium">
            Country
          </th>
          {isoWeekdays.map((day) => (
            <th
              key={day}
              scope="col"
              className="w-12 px-1 py-2 text-center font-medium"
            >
              {isoWeekdayShortNames[day]}
            </th>
          ))}
          {/* Remove's column, unnamed, as its buttons name themselves. */}
          <td />
        </tr>
      </thead>
      <tbody>
        {workingWeeks.map(({ country, days }) => (
          <tr key={country} className="border-b last:border-0">
            <th scope="row" className="py-2 pr-6 text-left font-normal">
              <CountryWithFlag country={country} />
            </th>
            {isoWeekdays.map((day) => (
              <td key={day} className="px-1 py-2">
                <DayToggle
                  country={country}
                  day={day}
                  working={days.includes(day)}
                />
              </td>
            ))}
            <td className="py-2 pl-2">
              <RemoveWorkingWeek country={country} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * A row's Remove: an icon-only button, labelled "Remove Saudi Arabia",
 * which submits `intent=remove` with the Country's code, and its name for
 * the toast, asking nothing first: Add brings it back.
 */
function RemoveWorkingWeek({ country }: { country: Country }) {
  const name = countryName(country);
  return (
    <Form method="post">
      <input type="hidden" name="intent" value="remove" />
      <input type="hidden" name="country" value={country} />
      <input type="hidden" name="countryName" value={name} />
      <Button
        type="submit"
        variant="ghost"
        size="icon-sm"
        aria-label={`Remove ${name}`}
      >
        <TrashIcon aria-hidden className="size-4" />
      </Button>
    </Form>
  );
}

/**
 * A day of a Country's Working week, as a toggle, pressed and filled for a
 * Working day, labelled like "Saudi Arabia, Tuesday". A click saves at
 * once, setting the day to what the Administrator saw it become, never
 * flipping it, so a stale page undoes nothing. It shows that state while
 * it saves, then whatever was saved.
 */
function DayToggle({
  country,
  day,
  working,
}: {
  country: Country;
  day: IsoWeekday;
  working: boolean;
}) {
  const fetcher = useFetcher();
  const pressed = fetcher.formData
    ? fetcher.formData.get("working") === "true"
    : working;
  const name = countryName(country);
  return (
    <fetcher.Form method="post">
      <input type="hidden" name="intent" value="set-day" />
      <input type="hidden" name="country" value={country} />
      <input type="hidden" name="day" value={day} />
      <input type="hidden" name="working" value={String(!pressed)} />
      {/* For the toast. */}
      <input type="hidden" name="countryName" value={name} />
      <input type="hidden" name="dayName" value={isoWeekdayNames[day]} />
      <button
        type="submit"
        aria-pressed={pressed}
        aria-label={`${name}, ${isoWeekdayNames[day]}`}
        className={cn(
          "mx-auto block size-8 rounded-md border outline-none hover:border-primary focus-visible:ring-3 focus-visible:ring-ring/50",
          pressed && "border-primary bg-primary",
        )}
      />
    </fetcher.Form>
  );
}
