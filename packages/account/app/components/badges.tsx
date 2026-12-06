import { Badge } from "@poc/ui/components/badge";

import type { AccountStatus, Plan } from "../../db/values.ts";

const planVariants = {
  Free: "outline",
  Team: "secondary",
  Enterprise: "default",
} as const;

export function PlanBadge({ plan }: { plan: Plan }) {
  return <Badge variant={planVariants[plan]}>{plan}</Badge>;
}

const statusVariants = {
  Active: "secondary",
  Trial: "outline",
  Churned: "destructive",
} as const;

export function StatusBadge({ status }: { status: AccountStatus }) {
  return <Badge variant={statusVariants[status]}>{status}</Badge>;
}

/** As Worker's own badge shows its statuses. */
const workerStatusVariants: Record<
  string,
  "secondary" | "outline" | "destructive"
> = {
  Active: "secondary",
  "On leave": "outline",
  Inactive: "destructive",
};

/**
 * A Worker's status as Worker's list shows it. Worker decides the statuses,
 * so one Account doesn't know yet shows as an outline.
 */
export function WorkerStatusBadge({ status }: { status: string }) {
  return (
    <Badge variant={workerStatusVariants[status] ?? "outline"}>{status}</Badge>
  );
}
