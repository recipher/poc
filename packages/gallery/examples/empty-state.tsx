import { UsersIcon } from "@heroicons/react/20/solid";
import { EmptyState } from "@poc/ui/patterns/empty-state";

export function NothingThere() {
  return <EmptyState icon={UsersIcon}>No Workers yet</EmptyState>;
}
