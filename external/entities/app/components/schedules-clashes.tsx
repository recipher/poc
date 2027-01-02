import { Alert, AlertDescription, AlertTitle } from "@poc/ui/components/alert";
import { formatDate } from "@poc/ui/lib/date";
import { useId } from "react";

import { cycleNameOf } from "../lib/schedules/calendar";
import type { Clash, ClashingSchedule } from "../lib/schedules/clashes";
import type { TabEntry } from "../lib/schedules/timeline-entries";

export type ClashingEntry = ClashingSchedule & { entry: TabEntry };

export function Clashes({
  clashes,
}: {
  clashes: readonly Clash<ClashingEntry>[];
}) {
  const heading = useId();
  return (
    <Alert role="note" tone="warning" aria-labelledby={heading}>
      <AlertTitle id={heading}>
        {clashes.length === 1
          ? "1 day has dates from more than one Cycle"
          : `${clashes.length} days have dates from more than one Cycle`}
      </AlertTitle>
      <AlertDescription>
        <ul className="ml-4 list-disc text-xs">
          {clashes.map(({ day, dates }) => (
            <li key={day}>
              {formatDate(day, { weekday: true })}:{" "}
              {dates
                .map(
                  ({ schedule: { entry }, milestone }) =>
                    `${cycleNameOf(entry.cycle)} ${entry.label} ${milestone}`,
                )
                .join(", ")}
            </li>
          ))}
        </ul>
      </AlertDescription>
    </Alert>
  );
}
