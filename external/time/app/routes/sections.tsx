import { sectionsAt } from "@poc/chrome/components/app-header";
import { Outlet, useLocation } from "react-router";

import type { SectionsOutlet } from "../components/time-header";

import { hasApprovals } from "../lib/approval-access.server";
import {
  entitlementsSearchFor,
  entitlementsSearchOf,
  keepTeamSearch,
} from "../lib/search";
import { sectionPaths } from "../lib/sections";
import { myTimesheetOf, sectionsOf } from "../lib/sections.server";

import type { Route } from "./+types/sections";

const sections = [
  {
    label: "My time off",
    path: sectionPaths.myTime,
    has: "myTime",
  },
  {
    label: "My timesheet",
    path: sectionPaths.myTimesheet,
    has: "myTimesheet",
  },
  { label: "Team", path: sectionPaths.team, keep: keepTeamSearch, has: "team" },
  {
    label: "Approvals",
    path: sectionPaths.approvals,
    has: "approvals",
  },
  {
    label: "Policies",
    path: sectionPaths.policies,
    has: "policies",
  },
  {
    label: "Entitlements",
    path: sectionPaths.entitlements,
    keep: (search: string) =>
      entitlementsSearchFor(entitlementsSearchOf(search)),
    has: "policies",
  },
] as const;

export async function loader({ context }: Route.LoaderArgs) {
  const [{ myTime, team, policies }, myTimesheet, approvals] =
    await Promise.all([
      sectionsOf(context),
      myTimesheetOf(context),
      hasApprovals(context),
    ]);
  return {
    myTime: myTime !== undefined,
    myTimesheet: myTimesheet !== undefined,
    team,
    approvals,
    policies,
  };
}

export default function Sections({ loaderData }: Route.ComponentProps) {
  const { pathname, search } = useLocation();
  const { sections: shown } = sectionsAt(
    sections.filter(({ has }) => loaderData[has]),
    { pathname, search },
  );
  return (
    <div className="flex min-h-svh flex-col">
      <Outlet context={{ sections: shown } satisfies SectionsOutlet} />
    </div>
  );
}
