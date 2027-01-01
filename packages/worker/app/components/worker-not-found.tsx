import { UsersIcon } from "@heroicons/react/20/solid";
import { RecordNotFound } from "@poc/ui/patterns/empty-state";
import { useOneRecord } from "@poc/ui/react-router";
import { isRouteErrorResponse } from "react-router";

import { useBesideList } from "../lib/beside-list";
import { workerNoun } from "../lib/noun";
import { BackToWorkers } from "./back-to-workers";

/**
 * A Worker's page for a 404, whichever of its loaders and actions gave it. Any
 * other error goes on to the root's error boundary.
 */
export function WorkerNotFound({ error }: { error: unknown }) {
  const besideList = useBesideList();
  const oneWorker = useOneRecord();
  if (!isRouteErrorResponse(error) || error.status !== 404) throw error;
  const message = (
    <RecordNotFound
      icon={UsersIcon}
      noun={workerNoun}
      besideList={besideList}
    />
  );
  // The page of a User who sees one Worker draws its own `<main>`.
  if (oneWorker) return <main className="p-6">{message}</main>;
  return (
    <>
      {besideList && <BackToWorkers />}
      {message}
    </>
  );
}
