import { BuildingOfficeIcon } from "@heroicons/react/20/solid";
import { BackLink } from "@poc/ui/patterns/back-link";
import { RecordNotFound } from "@poc/ui/patterns/empty-state";
import { useOneRecord } from "@poc/ui/react-router";
import { isRouteErrorResponse, Link } from "react-router";

import { accountNoun } from "../lib/noun";
import { useListSearch } from "../lib/search";

/**
 * An Account's page for a 404, whichever of its loaders and actions gave it,
 * with a way back for a User who sees one Account, and so has no list. Any other
 * error goes on to the root's error boundary.
 */
export function AccountNotFound({ error }: { error: unknown }) {
  const search = useListSearch();
  const oneAccount = useOneRecord();
  if (!isRouteErrorResponse(error) || error.status !== 404) throw error;
  const notFound = (
    <RecordNotFound icon={BuildingOfficeIcon} noun={accountNoun} />
  );
  return oneAccount ? (
    <main className="flex flex-col gap-4 p-6">
      <BackLink
        place={accountNoun.many}
        renderLink={(props) => (
          <Link to={{ pathname: "/", search }} {...props} />
        )}
      />
      {notFound}
    </main>
  ) : (
    notFound
  );
}
