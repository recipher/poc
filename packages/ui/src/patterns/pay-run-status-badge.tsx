import * as React from "react";

import { Badge } from "../components/badge";
import type { Tone } from "../lib/tone";

const statuses: Partial<Record<string, { label: string; tone: Tone }>> = {
  "not-started": { label: "Not started", tone: "neutral" },
  "in-progress": { label: "In progress", tone: "progress" },
  blocked: { label: "Blocked", tone: "critical" },
  completed: { label: "Completed", tone: "success" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};

/**
 * A Pay run status, the same in every App, from the value Track's Events
 * carry. One it doesn't know, from a newer Track, is `neutral` and shown as it
 * came. Overdue isn't a status: it has a badge beside this one.
 */
function PayRunStatusBadge({
  status,
  ...props
}: Omit<React.ComponentProps<typeof Badge>, "variant" | "tone" | "children"> & {
  status: string;
}) {
  const { label, tone } = statuses[status] ?? {
    label: status,
    tone: "neutral",
  };
  return (
    <Badge tone={tone} {...props}>
      {label}
    </Badge>
  );
}

export { PayRunStatusBadge };
