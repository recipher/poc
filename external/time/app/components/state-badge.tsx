import { Badge } from "@poc/ui/components/badge";

import { stateNames, type TimeOffState } from "../lib/time-off";

/** The states with a colour of their own: the rest show as an outline. */
const colours: Partial<Record<TimeOffState, string>> = {
  approved:
    "border-transparent bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-200",
  declined:
    "border-transparent bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200",
};

/** Time off's state: green once Approved, red when Declined. */
export function StateBadge({ state }: { state: TimeOffState }) {
  return (
    <Badge variant="outline" className={colours[state]}>
      {stateNames[state]}
    </Badge>
  );
}
