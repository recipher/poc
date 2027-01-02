import { formatDate } from "@poc/ui/lib/date";
import { cn } from "@poc/ui/lib/utils";

import { dayCostText, type SpanDay } from "../lib/day-lengths";
import { hoursText } from "../lib/policies";
import { categoryColour } from "../lib/type-colours";
import type { Unit } from "../lib/unit-facts";

const columnLabel = (day: SpanDay, unit: Unit) =>
  day.notCounted
    ? `${formatDate(day.date, { weekday: true, year: false })}: not counted, ${day.notCounted}`
    : `${formatDate(day.date, { weekday: true, year: false })}: ${dayCostText(day, unit)}${day.half ? ` (${day.half})` : ""} of ${hoursText(day.length)}`;

/**
 * Time off's days as columns, one a day, each as tall as the day's length
 * against the longest, the part taken filled in its Type's colour (a Half
 * day's half, the morning above the afternoon), with what it costs in
 * `unit` above and its weekday and date beneath. A day not counted is an
 * empty column. Time's own, for the request form and Team's request card.
 */
export function DayColumns({
  days,
  unit,
  colour,
}: {
  days: readonly SpanDay[];
  unit: Unit;
  /** The Type's Category colour (`categoryColour`). */
  colour: number;
}) {
  if (days.length === 0) return null;
  const longest = Math.max(1, ...days.map(({ length }) => length));
  const solid = categoryColour(colour).solid;
  return (
    <div className="overflow-x-auto">
      <ul aria-label="Each day" className="flex items-end gap-1 pb-1">
        {days.map((day) => {
          const [weekday, ...date] = formatDate(day.date, {
            weekday: true,
            year: false,
          }).split(" ");
          return (
            <li
              key={day.date}
              aria-label={columnLabel(day, unit)}
              className="flex w-11 shrink-0 flex-col items-center gap-1"
            >
              <span className="text-2xs text-muted-foreground tabular-nums">
                {day.notCounted ? "–" : dayCostText(day, unit)}
              </span>
              <span className="relative flex h-16 w-full flex-col justify-end rounded-sm bg-muted/40">
                {day.length > 0 && (
                  <span
                    aria-hidden
                    data-part="length"
                    style={{ height: `${(day.length / longest) * 100}%` }}
                    className={cn(
                      "flex w-full flex-col overflow-hidden rounded-sm",
                      day.notCounted ? "bg-muted" : !day.half && solid,
                    )}
                  >
                    {day.half && (
                      <>
                        <span
                          data-part={
                            day.half === "morning" ? "morning" : undefined
                          }
                          className={cn(
                            "flex-1",
                            day.half === "morning" ? solid : "bg-muted",
                          )}
                        />
                        <span
                          data-part={
                            day.half === "afternoon" ? "afternoon" : undefined
                          }
                          className={cn(
                            "flex-1",
                            day.half === "afternoon" ? solid : "bg-muted",
                          )}
                        />
                      </>
                    )}
                  </span>
                )}
              </span>
              <span aria-hidden className="text-2xs leading-tight">
                {weekday}
              </span>
              <span
                aria-hidden
                className="text-2xs leading-tight text-muted-foreground"
              >
                {date.join(" ")}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
