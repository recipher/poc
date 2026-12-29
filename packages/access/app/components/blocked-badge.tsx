import { Badge } from "@poc/ui/components/badge";

export function BlockedBadge(
  props: Omit<React.ComponentProps<typeof Badge>, "variant" | "children">,
) {
  return (
    <Badge variant="destructive" {...props}>
      Blocked
    </Badge>
  );
}
