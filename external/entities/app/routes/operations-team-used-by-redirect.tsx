import { redirect } from "react-router";

import { requireAdministrator } from "../lib/fga.server";
import { operationsTeamPageOf } from "../lib/operations-team-search";

import type { Route } from "./+types/operations-team-used-by-redirect";

/**
 * The Used by tab's old address, sent on to the Operations team's page,
 * whose own address it's at now, keeping the list's search. An
 * Administrator's alone, as the page is.
 */
export async function loader({ url, params, context }: Route.LoaderArgs) {
  await requireAdministrator(context);
  throw redirect(operationsTeamPageOf(url, params.id));
}

/**
 * Never drawn, as the loader always redirects, but it makes this a page,
 * not a resource route, so a non-Administrator's refusal shows the root's
 * error boundary, as `home` does.
 */
export default function OperationsTeamUsedByRedirect() {
  return null;
}
