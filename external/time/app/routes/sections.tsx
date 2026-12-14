import { cn } from "@poc/ui/lib/utils";
import { NavLink, Outlet, useLocation } from "react-router";

import { keepTeamSearch } from "../lib/search";
import { sectionPaths } from "../lib/sections";
import { myTimesheetOf, sectionsOf } from "../lib/sections.server";

import type { Route } from "./+types/sections";

/** No query: a section with no list keeps none. */
const noSearch = () => "";

/**
 * The sections, in the strip's order: each at its path, its link keeping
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
 * Time's sections, in a strip across the top at every width, above the
 * section's own pages, as Entities' are: only those the User has, and no
 * strip at all for a User with one. The current section's link keeps its
 * own query, and the others' have none.
 */
export default function Sections({ loaderData }: Route.ComponentProps) {
  const { pathname, search } = useLocation();
  const shown = sections.filter(({ has }) => loaderData[has]);
  return (
    <div className="flex min-h-svh flex-col">
      {shown.length > 1 && (
        <nav aria-label="Sections" className="border-b px-6 pt-4">
          <ul className="flex gap-6 text-sm">
            {shown.map(({ label, path, keep }) => (
              <li key={label}>
                <NavLink
                  to={{
                    pathname: path,
                    search: isIn(pathname, path) ? keep(search) : "",
                  }}
                  className={({ isActive }) =>
                    cn(
                      "-mb-px block border-b-2 border-transparent pb-2 font-medium hover:text-foreground",
                      isActive ? "border-foreground" : "text-muted-foreground",
                    )
                  }
                >
                  {label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      )}
      <Outlet />
    </div>
  );
}
