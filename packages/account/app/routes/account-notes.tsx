import { InformationCircleIcon } from "@heroicons/react/24/outline";
import { Alert, AlertTitle } from "@poc/ui/components/alert";

/**
 * The Account's Notes tab, at the Account's address plus `/notes`. Its
 * section keeps `id="notes"`, so `#notes` opens it. It has no heading of
 * its own: the tab already says Notes. Its Alert is a `note`, not an
 * `alert`: an empty tab is nothing to interrupt a screen reader for.
 */
export default function AccountNotes() {
  return (
    <section id="notes">
      <Alert role="note" className="border-0 bg-transparent px-0">
        <InformationCircleIcon aria-hidden className="size-4" />
        <AlertTitle>No notes yet.</AlertTitle>
      </Alert>
    </section>
  );
}
