import { Badge } from "@poc/ui/components/badge";

import { type PayRunStatus, payRunStatusLabels } from "../lib/pay-runs";

const statusLooks = {
  "not-started": { variant: "outline" },
  "in-progress": { variant: "secondary" },
  blocked: { tone: "critical" },
  completed: { variant: "default" },
  cancelled: { variant: "outline" },
} as const satisfies Record<PayRunStatus, React.ComponentProps<typeof Badge>>;

export function PayRunStatusBadge({
  status,
  ...props
}: { status: PayRunStatus } & React.ComponentProps<"span">) {
  return (
    <Badge {...statusLooks[status]} {...props}>
      {payRunStatusLabels[status]}
    </Badge>
  );
}

export function OverdueBadge(props: React.ComponentProps<"span">) {
  return (
    <Badge tone="critical" {...props}>
      Overdue
    </Badge>
  );
}
