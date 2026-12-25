import { appSlugs } from "@poc/chrome/apps";
import type { RouterContextProvider } from "react-router";

import { dashboardDataContext } from "../data/dashboard.server.ts";
import { askApp } from "./ask-app.server.ts";
import type { DraftSchedules } from "./attention.ts";
import { auth } from "./auth.server.ts";

/**
 * What an Administrator's Home shows, of the whole business: its Copies' (ADR
 * 0108), as they stand today in UTC, and the Apps under Maintenance (ADR
 * 0048), in the navigation's order. And Entities' count of the Draft Schedules, still a
 * promise, so that the page doesn't wait for it.
 */
export async function loadAdministratorHome(
  context: Readonly<RouterContextProvider>,
) {
  // First, so that it's under way while the Copies are read.
  const draftSchedules = askApp(context, "entities", readDraftSchedules);
  const today = new Date().toISOString().slice(0, 10);
  const [pulse, shut] = await Promise.all([
    context.get(dashboardDataContext).getAdministratorPulse(today),
    auth.maintenance.apps(),
  ]);
  return {
    pulse,
    maintenance: appSlugs.filter((slug) => slug in shut),
    draftSchedules,
  };
}

/** What Entities' `GET /home` answers, or undefined if this isn't it. */
function readDraftSchedules(body: unknown): DraftSchedules | undefined {
  const { drafts, outOfDate } =
    (
      body as {
        draftSchedules?: Partial<Record<keyof DraftSchedules, unknown>>;
      }
    ).draftSchedules ?? {};
  return isCount(drafts) && isCount(outOfDate)
    ? { drafts, outOfDate }
    : undefined;
}

const isCount = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) >= 0;

export type AdministratorHomeData = Awaited<
  ReturnType<typeof loadAdministratorHome>
>;
