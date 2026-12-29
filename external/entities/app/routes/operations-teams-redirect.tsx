import { redirect } from "react-router";

import { requireAdministrator } from "../lib/fga.server";
import {
  operationsTeamPageOf,
  operationsTeamsPath,
} from "../lib/operations-team-search";

import type { Route } from "./+types/operations-teams-redirect";

/**
 * An Operations team page's old address, under `/settings/operations-teams`,
 * which sent Notifications still hold: the same page under `/teams`, its tab
 * and its search kept. Its Used by tab is the page's own address now, so
 * that goes to the page, keeping only the list's search. An Administrator's
 * alone, as the page is.
 */
export async function loader({ url, params, context }: Route.LoaderArgs) {
  await requireAdministrator(context);
  const page = params["*"];
  const usedBy = /^([^/]+)\/used-by\/?$/.exec(page ?? "");
  if (usedBy) throw redirect(operationsTeamPageOf(url, usedBy[1]!));
  throw redirect(
    `${operationsTeamsPath}${page ? `/${page}` : ""}${url.search}`,
  );
}

/**
 * Never drawn, as the loader always redirects, but it makes this a page,
 * not a resource route, so a non-Administrator's refusal shows the root's
 * error boundary, as `home` does.
 */
export default function OperationsTeamsRedirect() {
  return null;
}
