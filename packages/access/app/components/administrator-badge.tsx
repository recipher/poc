import { Badge } from "@poc/ui/components/badge";

/**
 * Marks a User as an Administrator: they see and do everything. Beside
 * Blocked in their page's header.
 */
export function AdministratorBadge(
  props: Omit<React.ComponentProps<typeof Badge>, "variant" | "children">,
) {
  return (
    <Badge variant="secondary" {...props}>
      Administrator
    </Badge>
  );
}
