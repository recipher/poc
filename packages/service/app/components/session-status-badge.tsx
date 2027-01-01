import { Badge } from "@poc/ui/components/badge";

import type { SessionStatus } from "../data/session-status";
import { statusLabels } from "../lib/trail";

/** `neutral` whichever it is: a live Session is an ordinary standing state. */
export function SessionStatusBadge({ status }: { status: SessionStatus }) {
  return <Badge tone="neutral">{statusLabels[status]}</Badge>;
}
