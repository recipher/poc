import { Badge } from "@poc/ui/components/badge";

import { type PayRunStatus, payRunStatusLabels } from "../lib/pay-runs";

/** Which look each Pay run status's badge has: Blocked stands out. */
const statusVariants = {
  "not-started": "outline",
  "in-progress": "secondary",
  blocked: "destructive",
  completed: "default",
  cancelled: "outline",
} as const satisfies Record<PayRunStatus, string>;

/** A Pay run's status, as a badge. */
export function PayRunStatusBadge({
  status,
  ...props
}: { status: PayRunStatus } & React.ComponentProps<"span">) {
  return (
    <Badge variant={statusVariants[status]} {...props}>
      {payRunStatusLabels[status]}
    </Badge>
  );
}

/** The Overdue badge, of a Pay run or a Milestone. */
export function OverdueBadge(props: React.ComponentProps<"span">) {
  return (
    <Badge variant="destructive" {...props}>
      Overdue
    </Badge>
  );
}
