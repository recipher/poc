import {
  ClipboardDocumentCheckIcon,
  UserGroupIcon,
} from "@heroicons/react/20/solid";
import { BackLink } from "@poc/ui/patterns/back-link";
import { RecordNotFound } from "@poc/ui/patterns/empty-state";
import { isRouteErrorResponse, Link } from "react-router";

import { payGroupNoun, payRunNoun } from "../lib/nouns";
import { searchForList } from "../lib/pay-run-views";

/** Passes on any error but a 404, to the root's error boundary. */
function onlyNotFound(error: unknown) {
  if (!isRouteErrorResponse(error) || error.status !== 404) throw error;
}

export function PayRunNotFound({ error }: { error: unknown }) {
  onlyNotFound(error);
  return <RecordNotFound icon={ClipboardDocumentCheckIcon} noun={payRunNoun} />;
}

export function PayGroupNotFound({ error }: { error: unknown }) {
  onlyNotFound(error);
  return <RecordNotFound icon={UserGroupIcon} noun={payGroupNoun} />;
}

/** A full page, as a Schedule's address has no list beside it. */
export function ScheduledPayRunNotFound({ error }: { error: unknown }) {
  onlyNotFound(error);
  return (
    <main className="flex flex-1 flex-col p-6">
      <BackLink
        place={payRunNoun.many}
        renderLink={(props) => (
          <Link
            to={{ pathname: "/pay-runs", search: searchForList("") }}
            {...props}
          />
        )}
      />
      <RecordNotFound icon={ClipboardDocumentCheckIcon} noun={payRunNoun} />
    </main>
  );
}
