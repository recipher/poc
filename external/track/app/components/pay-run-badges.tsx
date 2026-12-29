import { Badge } from "@poc/ui/components/badge";

import { type PayRunStatus, payRunStatusLabels } from "../lib/pay-runs";

const statusVariants = {
  "not-started": "outline",
  "in-progress": "secondary",
  blocked: "destructive",
  completed: "default",
  cancelled: "outline",
} as const satisfies Record<PayRunStatus, string>;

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

export function OverdueBadge(props: React.ComponentProps<"span">) {
  return (
    <Badge variant="destructive" {...props}>
      Overdue
    </Badge>
  );
}
