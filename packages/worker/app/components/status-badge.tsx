import { Badge } from "@poc/ui/components/badge";

import type { WorkerStatus } from "../../db/values.ts";

const variants = {
  Active: "secondary",
  "On leave": "outline",
  Inactive: "destructive",
} as const;

export function StatusBadge({ status }: { status: WorkerStatus }) {
  return <Badge variant={variants[status]}>{status}</Badge>;
}
