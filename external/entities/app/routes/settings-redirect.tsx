import { redirect } from "react-router";

import { requireAdministrator } from "../lib/fga.server";
import { operationsTeamsPath } from "../lib/operations-team-search";

import type { Route } from "./+types/settings-redirect";

/**
 * Settings' old address, or its Working weeks or Changes tab's, sent on to
 * the Operations teams, which it once held: Holidays keeps the Working weeks
 * now (ADR 0122). An Administrator's alone, as they are.
 */
export async function loader({ context }: Route.LoaderArgs) {
  await requireAdministrator(context);
  throw redirect(operationsTeamsPath);
}

/**
 * Never drawn, as the loader always redirects, but it makes this a page,
 * not a resource route, so a non-Administrator's refusal shows the root's
 * error boundary, as `home` does.
 */
export default function SettingsRedirect() {
  return null;
}
