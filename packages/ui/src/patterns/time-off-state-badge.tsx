import * as React from "react";

import { Badge } from "../components/badge";
import type { Tone } from "../lib/tone";

const states: Partial<Record<string, { label: string; tone: Tone }>> = {
  requested: { label: "Requested", tone: "progress" },
  approved: { label: "Approved", tone: "success" },
  // Nobody decides it, so it's a standing fact, not a good result.
  recorded: { label: "Recorded", tone: "neutral" },
  declined: { label: "Declined", tone: "critical" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};

/**
 * The state of a piece of time off, the same in every App, from Time's own
 * value. One it doesn't know, from a newer Time, is `neutral` and shown as it
 * came.
 */
function TimeOffStateBadge({
  state,
  ...props
}: Omit<React.ComponentProps<typeof Badge>, "variant" | "tone" | "children"> & {
  state: string;
}) {
  const { label, tone } = states[state] ?? { label: state, tone: "neutral" };
  return (
    <Badge tone={tone} {...props}>
      {label}
    </Badge>
  );
}

export { TimeOffStateBadge };
