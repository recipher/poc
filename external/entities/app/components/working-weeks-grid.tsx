import { TrashIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { CountryWithFlag } from "@poc/ui/components/country-with-flag";
import { countryName, type Country } from "@poc/ui/lib/countries";
import { cn } from "@poc/ui/lib/utils";
import { Form } from "react-router";

import {
  isoWeekdays,
  isoWeekdayShortNames,
  type WorkingWeek,
} from "../lib/working-weeks";

/**
 * The Working weeks grid: a row for each Country listed, by name with its
 * flag, in the order given, and a column for each day, Monday to Sunday,
 * each Working day filled. Each row ends with its Remove button.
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
            {isoWeekdays.map((day) => {
              const working = days.includes(day);
              return (
                <td key={day} className="px-1 py-2">
                  <span
                    className={cn(
                      "mx-auto block size-8 rounded-md border",
                      working && "border-primary bg-primary",
                    )}
                  >
                    {working && <span className="sr-only">Working day</span>}
                  </span>
                </td>
              );
            })}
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
