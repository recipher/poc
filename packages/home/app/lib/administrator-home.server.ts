import type { RouterContextProvider } from "react-router";

import { dashboardDataContext } from "../data/dashboard.server.ts";
import { shutApps } from "./maintenance.server.ts";
import { todayUtc } from "./today.server.ts";

/**
 * What an Administrator's Home shows, of the whole business: its Copies' (ADR
 * 0108), as they stand today in UTC, and the Apps under Maintenance.
 */
export async function loadAdministratorHome(
  context: Readonly<RouterContextProvider>,
) {
  const today = todayUtc();
  const [pulse, maintenance] = await Promise.all([
    context.get(dashboardDataContext).getAdministratorPulse(today),
    shutApps(),
  ]);
  return { pulse, maintenance };
}

export type AdministratorHomeData = Awaited<
  ReturnType<typeof loadAdministratorHome>
>;
