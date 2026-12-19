import type { AppSection } from "@poc/chrome/components/app-header";
import { Outlet, useLocation } from "react-router";

import type { SectionsOutlet } from "../components/time-header";

import { keepTeamSearch } from "../lib/search";
import { sectionPaths } from "../lib/sections";
import { myTimesheetOf, sectionsOf } from "../lib/sections.server";

import type { Route } from "./+types/sections";

/** No query: a section with no list keeps none. */
const noSearch = () => "";

/**
 * The sections, in the App header's order: each at its path, its link keeping
 * its own section's query, `keep`, from a page in that section, and shown
 * to a User who `has` it.
 */
const sections = [
  {
    label: "My time off",
    path: sectionPaths.myTime,
    keep: noSearch,
    has: "myTime",
  },
  {
    label: "My timesheet",
    path: sectionPaths.myTimesheet,
    keep: noSearch,
    has: "myTimesheet",
  },
  { label: "Team", path: sectionPaths.team, keep: keepTeamSearch, has: "team" },
  {
    label: "Policies",
    path: sectionPaths.policies,
    keep: noSearch,
    has: "policies",
  },
] as const;

/** Which sections the User has. */
export async function loader({ context }: Route.LoaderArgs) {
  const [{ myTime, team, policies }, myTimesheet] = await Promise.all([
    sectionsOf(context),
    myTimesheetOf(context),
  ]);
  return {
    myTime: myTime !== undefined,
    myTimesheet: myTimesheet !== undefined,
    team,
    policies,
  };
}

/** Whether `pathname` is in the section at `path`. */
const isIn = (pathname: string, path: string) =>
  pathname === path || pathname.startsWith(`${path}/`);

/**
 * The sections' pages, each opening with `TimeHeader`, which this hands
 * the Sections the User has, as Entities' are.
 */
export default function Sections({ loaderData }: Route.ComponentProps) {
  const { pathname, search } = useLocation();
  const shown: AppSection[] = sections
    .filter(({ has }) => loaderData[has])
    .map(({ label, path, keep }) => {
      const current = isIn(pathname, path);
      return {
        label,
        href: `${path}${current ? keep(search) : ""}`,
        current,
      };
    });
  return (
    <div className="flex min-h-svh flex-col">
      <Outlet context={{ sections: shown } satisfies SectionsOutlet} />
    </div>
  );
}
