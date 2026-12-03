import { Badge } from "@poc/ui/components/badge";

import type { WorkerStatus } from "../data/workers";

const variants = {
  Active: "secondary",
  "On leave": "outline",
  Inactive: "destructive",
} as const;

export function StatusBadge({ status }: { status: WorkerStatus }) {
  return <Badge variant={variants[status]}>{status}</Badge>;
}
