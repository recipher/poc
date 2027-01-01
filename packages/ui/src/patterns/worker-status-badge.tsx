import * as React from "react";

import { Badge } from "../components/badge";
import type { Tone } from "../lib/tone";

const tones: Partial<Record<string, Tone>> = {
  Active: "neutral",
  "On leave": "progress",
  Inactive: "neutral",
};

/**
 * A Worker's status, the same in every App. One it doesn't know, from a newer
 * Worker App, is `neutral` and shown as it came. That a Worker is Archived isn't a
 * status: put an `ArchivedBadge` beside it.
 */
function WorkerStatusBadge({
  status,
  ...props
}: Omit<React.ComponentProps<typeof Badge>, "variant" | "tone" | "children"> & {
  status: string;
}) {
  return (
    <Badge tone={tones[status] ?? "neutral"} {...props}>
      {status}
    </Badge>
  );
}

export { WorkerStatusBadge };
