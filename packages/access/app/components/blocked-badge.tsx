import { Badge } from "@poc/ui/components/badge";

/**
 * Marks a User as blocked: they can't sign in. One look for it wherever
 * Access shows a blocked User, in the list and on their page.
 */
export function BlockedBadge(
  props: Omit<React.ComponentProps<typeof Badge>, "variant" | "children">,
) {
  return (
    <Badge variant="destructive" {...props}>
      Blocked
    </Badge>
  );
}
