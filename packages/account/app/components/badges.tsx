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
