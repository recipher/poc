import { Badge } from "@poc/ui/components/badge";
import { cn } from "@poc/ui/lib/utils";

import {
  milestoneRoleNames,
  milestonesWithGaps,
  partiesInWords,
  type Milestone,
} from "../lib/milestone-sets";

export function MilestoneList({ milestones }: { milestones: Milestone[] }) {
  return (
    <ol
      aria-label="Milestones"
      className="flex flex-col divide-y rounded-md border"
    >
      {milestonesWithGaps(milestones).map((milestone) => (
        <li
          key={milestone.name}
          className={cn(
            "flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-3",
            milestone.side === "pay-date" && "bg-muted",
          )}
        >
          <span className="flex flex-wrap items-baseline gap-2">
            <span className="font-medium">{milestone.name}</span>
            {milestone.role && (
              <Badge variant="secondary">
                {milestoneRoleNames[milestone.role]}
              </Badge>
            )}
            <span className="text-sm text-muted-foreground">
              {partiesInWords(milestone)}
            </span>
          </span>
          {milestone.gap && <span className="text-sm">{milestone.gap}</span>}
        </li>
      ))}
    </ol>
  );
}
