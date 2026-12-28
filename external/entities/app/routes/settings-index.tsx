import { redirect } from "react-router";

import { requireAdministrator } from "../lib/fga.server";

import type { Route } from "./+types/settings-index";

/** Settings opens on its Working weeks tab, for an Administrator alone. */
export async function loader({ context }: Route.LoaderArgs) {
  await requireAdministrator(context);
  throw redirect("/settings/working-weeks");
}

/**
 * Never drawn, as the loader always redirects, but it makes this a page,
 * not a resource route, so a non-Administrator's refusal shows the root's
 * error boundary, as `home` does.
 */
export default function SettingsIndex() {
  return null;
}
