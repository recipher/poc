import { getUser } from "@poc/auth/react-router.server";
import type { Asker } from "@poc/fga";
import type { RouterContextProvider } from "react-router";

import { dashboardDataContext } from "../data/dashboard.server.ts";
import type { Hats } from "../data/sections.server.ts";
import { shutApps } from "./maintenance.server.ts";

/**
 * What Home shows anyone but an Administrator, who wears `hats`: their
 * sections, narrowed to the Account `accountId` if it's one of theirs, what
 * those Accounts' records in the Copies say (ADR 0108), as they stand today
 * in UTC, and the Apps under Maintenance.
 */
export async function loadSectionsHome(
  context: Readonly<RouterContextProvider>,
  asker: Asker,
  hats: Hats,
  accountId: string | null,
) {
  const data = context.get(dashboardDataContext);
  const today = new Date().toISOString().slice(0, 10);
  const [{ sections, pulse }, maintenance] = await Promise.all([
    data.getSections(asker, hats, accountId).then(async (sections) => ({
      sections,
      pulse:
        sections.accounts === null || sections.accounts === "unavailable"
          ? null
          : await data.getAccountsPulse(sections.accounts.hats, today),
    })),
    shutApps(),
  ]);
  return { name: getUser(context).name, sections, pulse, maintenance };
}

export type SectionsHomeData = Awaited<ReturnType<typeof loadSectionsHome>>;
