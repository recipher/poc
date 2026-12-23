import { ClipboardDocumentCheckIcon } from "@heroicons/react/20/solid";
import { EmptyState } from "@poc/ui/components/empty-state";

/**
 * What a Section shows while no Pay run has reached Track: the same for
 * every role, so it says nothing of other Accounts.
 */
export function NoPayRuns() {
  return (
    <EmptyState icon={ClipboardDocumentCheckIcon}>
      No pay runs to track yet.
    </EmptyState>
  );
}
