import { CountryWithFlag } from "@poc/ui/components/country-with-flag";
import { cn } from "@poc/ui/lib/utils";

import {
  isoWeekdays,
  isoWeekdayShortNames,
  type WorkingWeek,
} from "../lib/working-weeks";

/**
 * The Working weeks grid: a row for each Country listed, by name with its
 * flag, in the order given, and a column for each day, Monday to Sunday,
 * each Working day filled.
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
          </tr>
        ))}
      </tbody>
    </table>
  );
}
