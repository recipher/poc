import { Badge } from "@poc/ui/components/badge";
import type { Tone } from "@poc/ui/lib/tone";

import { type ShownStatus, shownStatuses } from "../lib/everything";

const tones: Record<ShownStatus, Tone> = {
  checking: "progress",
  available: "progress",
  collected: "success",
  reported: "critical",
  refused: "critical",
  recalled: "neutral",
  expired: "neutral",
  erased: "neutral",
  misdelivery: "critical",
  needs_team: "warning",
  open: "progress",
  overdue: "critical",
  answered: "progress",
  completed: "success",
  cancelled: "neutral",
};

export const StatusBadges = ({ shown }: { shown: readonly ShownStatus[] }) => (
  <span className="inline-flex flex-wrap gap-1">
    {shown.map((each) => (
      <Badge
        key={each}
        // What's overdue no longer waits for anyone once it's answered.
        tone={
          each === "overdue" && shown.includes("answered")
            ? "neutral"
            : tones[each]
        }
      >
        {shownStatuses[each]}
      </Badge>
    ))}
  </span>
);
