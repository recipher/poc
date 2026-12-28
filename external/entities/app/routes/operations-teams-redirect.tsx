import { redirect } from "react-router";

import { requireAdministrator } from "../lib/fga.server";

import type { Route } from "./+types/operations-teams-redirect";

/**
 * An Operations team page's old address, under `/settings/operations-teams`,
 * which sent Notifications still hold: the same page under `/teams`, its tab
 * and its search kept. An Administrator's alone, as the page is.
 */
export async function loader({ url, params, context }: Route.LoaderArgs) {
  await requireAdministrator(context);
  const page = params["*"];
  throw redirect(`/teams${page ? `/${page}` : ""}${url.search}`);
}

/**
 * Never drawn, as the loader always redirects, but it makes this a page,
 * not a resource route, so a non-Administrator's refusal shows the root's
 * error boundary, as `home` does.
 */
export default function OperationsTeamsRedirect() {
  return null;
}
