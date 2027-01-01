import * as React from "react";

import { Badge } from "../components/badge";

const variants: Partial<
  Record<string, "secondary" | "outline" | "destructive">
> = {
  Active: "secondary",
  "On leave": "outline",
  Inactive: "destructive",
};

/** Unknown statuses from newer Worker deploys fall back to an outline badge. */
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
