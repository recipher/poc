import { appSlugs } from "@poc/chrome/apps";
import type { RouterContextProvider } from "react-router";

import { dashboardDataContext } from "../data/dashboard.server.ts";
import { auth } from "./auth.server.ts";

/**
 * What an Administrator's Home shows, of the whole business: its Copies' (ADR
 * 0108), as they stand today in UTC, and the Apps under Maintenance (ADR
 * 0048), in the navigation's order.
 */
export async function loadAdministratorHome(
  context: Readonly<RouterContextProvider>,
) {
  const today = new Date().toISOString().slice(0, 10);
  const [pulse, shut] = await Promise.all([
    context.get(dashboardDataContext).getAdministratorPulse(today),
    auth.maintenance.apps(),
  ]);
  return { pulse, maintenance: appSlugs.filter((slug) => slug in shut) };
}

export type AdministratorHomeData = Awaited<
  ReturnType<typeof loadAdministratorHome>
>;
