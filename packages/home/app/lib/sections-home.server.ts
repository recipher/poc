import { getUser } from "@poc/auth/react-router.server";
import type { RouterContextProvider } from "react-router";

import { dashboardDataContext } from "../data/dashboard.server.ts";
import type { Sections } from "../data/sections.server.ts";
import { shutApps } from "./maintenance.server.ts";
import { todayUtc } from "./today.server.ts";

/**
 * What Home shows anyone but an Administrator: their `sections`, what those
 * Accounts' records in the Copies say (ADR 0108), as they stand today in
 * UTC, and the Apps under Maintenance.
 */
export async function loadSectionsHome(
  context: Readonly<RouterContextProvider>,
  sections: Sections,
) {
  const { accounts } = sections;
  const today = todayUtc();
  const [pulse, maintenance] = await Promise.all([
    accounts === null || accounts === "unavailable"
      ? null
      : context
          .get(dashboardDataContext)
          .getAccountsPulse(accounts.hats, today),
    shutApps(),
  ]);
  return { name: getUser(context).name, sections, pulse, maintenance };
}

export type SectionsHomeData = Awaited<ReturnType<typeof loadSectionsHome>>;
