import {
  BuildingOffice2Icon,
  DocumentTextIcon,
  UsersIcon,
} from "@heroicons/react/20/solid";
import { RecordNotFound } from "@poc/ui/patterns/empty-state";
import { isRouteErrorResponse } from "react-router";

import { accountNoun, policyNoun, workerNoun } from "../lib/nouns";

/** Passes on any error but a 404, to the root's error boundary. */
function onlyNotFound(error: unknown) {
  if (!isRouteErrorResponse(error) || error.status !== 404) throw error;
}

export function WorkerNotFound({ error }: { error: unknown }) {
  onlyNotFound(error);
  return <RecordNotFound icon={UsersIcon} noun={workerNoun} />;
}

export function AccountNotFound({ error }: { error: unknown }) {
  onlyNotFound(error);
  return <RecordNotFound icon={BuildingOffice2Icon} noun={accountNoun} />;
}

export function PolicyNotFound({ error }: { error: unknown }) {
  onlyNotFound(error);
  return <RecordNotFound icon={DocumentTextIcon} noun={policyNoun} />;
}
