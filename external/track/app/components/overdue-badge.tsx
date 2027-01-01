import { Badge } from "@poc/ui/components/badge";

/** Beside a Pay run's status, or a Milestone's Planned date. */
export function OverdueBadge(props: React.ComponentProps<"span">) {
  return (
    <Badge tone="critical" {...props}>
      Overdue
    </Badge>
  );
}
