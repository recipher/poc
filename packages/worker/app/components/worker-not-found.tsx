import { UsersIcon } from "@heroicons/react/20/solid";
import { RecordNotFound } from "@poc/ui/patterns/empty-state";
import { isRouteErrorResponse } from "react-router";

import { workerNoun } from "../lib/noun";
import { PaneOrPage } from "./pane-or-page";

/**
 * A Worker's page for a 404, whichever of its loaders and actions gave it. Any
 * other error goes on to the root's error boundary.
 */
export function WorkerNotFound({ error }: { error: unknown }) {
  if (!isRouteErrorResponse(error) || error.status !== 404) throw error;
  return (
    <PaneOrPage>
      <RecordNotFound icon={UsersIcon} noun={workerNoun} />
    </PaneOrPage>
  );
}
