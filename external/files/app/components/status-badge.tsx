import { Badge } from "@poc/ui/components/badge";

import { type ShownStatus, shownStatuses } from "../lib/everything";

const variants = {
  checking: "outline",
  available: "default",
  collected: "secondary",
  reported: "destructive",
  refused: "destructive",
  recalled: "secondary",
  expired: "secondary",
  erased: "secondary",
  misdelivery: "destructive",
  needs_team: "outline",
  open: "default",
  overdue: "destructive",
  answered: "outline",
  completed: "secondary",
  cancelled: "secondary",
} as const satisfies Record<ShownStatus, string>;

/** One thing said of where a Transfer or File request stands. */
export const StatusBadge = ({ shown }: { shown: ShownStatus }) => (
  <Badge variant={variants[shown]}>{shownStatuses[shown]}</Badge>
);

/** Everything said of where one stands, side by side. */
export const StatusBadges = ({ shown }: { shown: readonly ShownStatus[] }) => (
  <span className="inline-flex flex-wrap gap-1">
    {shown.map((each) => (
      <StatusBadge key={each} shown={each} />
    ))}
  </span>
);
