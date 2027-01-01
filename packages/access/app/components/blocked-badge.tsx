import { Badge } from "@poc/ui/components/badge";

export function BlockedBadge(
  props: Omit<
    React.ComponentProps<typeof Badge>,
    "variant" | "tone" | "children"
  >,
) {
  return (
    <Badge tone="neutral" {...props}>
      Blocked
    </Badge>
  );
}
