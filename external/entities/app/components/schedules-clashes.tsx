import { ExclamationTriangleIcon } from "@heroicons/react/16/solid";
import { useId } from "react";

import type { Clash, ClashingSchedule } from "../lib/schedules/clashes";
import { dayLabel } from "../lib/schedules/pay-periods";
import type { TabEntry } from "../lib/schedules/timeline-entries";

/** An entry as clashes are found among them. */
export type ClashingEntry = ClashingSchedule & { entry: TabEntry };

/**
 * The days with dates from more than one Cycle shown, "n days have dates
 * from more than one cycle", each naming its Schedules, by Cycle and
 * period, and Milestones. Nothing is refused for them.
 */
export function Clashes({
  clashes,
}: {
  clashes: readonly Clash<ClashingEntry>[];
}) {
  const heading = useId();
  return (
    <section
      aria-labelledby={heading}
      className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950"
    >
      <h3 id={heading} className="flex items-center gap-2 font-medium">
        <ExclamationTriangleIcon
          aria-hidden
          className="size-4 text-amber-600"
        />
        {clashes.length === 1
          ? "1 day has dates from more than one cycle"
          : `${clashes.length} days have dates from more than one cycle`}
      </h3>
      <ul className="mt-1 ml-6 list-disc text-xs">
        {clashes.map(({ day, dates }) => (
          <li key={day}>
            {dayLabel(day)} {day.slice(0, 4)}:{" "}
            {dates
              .map(
                ({ schedule: { entry }, milestone }) =>
                  `${entry.cycle.name} ${entry.label} ${milestone}`,
              )
              .join(", ")}
          </li>
        ))}
      </ul>
    </section>
  );
}
