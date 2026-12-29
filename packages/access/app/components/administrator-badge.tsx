import { Badge } from "@poc/ui/components/badge";

export function AdministratorBadge(
  props: Omit<React.ComponentProps<typeof Badge>, "variant" | "children">,
) {
  return (
    <Badge variant="secondary" {...props}>
      Administrator
    </Badge>
  );
}
