import * as React from "react";

import { Badge } from "./badge";

const variants: Partial<
  Record<string, "secondary" | "outline" | "destructive">
> = {
  Active: "secondary",
  "On leave": "outline",
  Inactive: "destructive",
};

/**
 * A Worker's status: one look for it wherever an App shows a Worker, in
 * Worker or from a Copy. Worker decides the statuses, so one this doesn't
 * know yet shows as an outline.
 */
function WorkerStatusBadge({
  status,
  ...props
}: Omit<React.ComponentProps<typeof Badge>, "variant" | "children"> & {
  status: string;
}) {
  return (
    <Badge variant={variants[status] ?? "outline"} {...props}>
      {status}
    </Badge>
  );
}

export { WorkerStatusBadge };
