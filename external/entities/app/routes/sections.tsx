import { cn } from "@poc/ui/lib/utils";
import { NavLink, Outlet, useLocation } from "react-router";

import { isAdministrator } from "../lib/administrator.server";
import { keepMilestoneSetSearch } from "../lib/milestone-set-search";
import { keepPayrollProviderSearch } from "../lib/payroll-provider-search";
import { keepScheduleSearch } from "../lib/schedule-search";
import { keepListSearch } from "../lib/search";

import type { Route } from "./+types/sections";

/** No query: a section with no list keeps none. */
const noSearch = () => "";

/**
 * The sections, in the strip's order: each at its path, its link keeping
 * its own list's query, `keep`, from a page in that section.
 */
const sections: {
  label: string;
  path: string;
  keep: (search: string) => string;
  /** Only an Administrator sees it: our internal records. */
  administrator?: true;
}[] = [
  { label: "Legal Entities", path: "/entities", keep: keepListSearch },
  {
    label: "Payroll Providers",
    path: "/providers",
    keep: keepPayrollProviderSearch,
    administrator: true,
  },
  {
    label: "Milestones",
    path: "/milestones",
    keep: keepMilestoneSetSearch,
    administrator: true,
  },
  { label: "Schedules", path: "/schedules", keep: keepScheduleSearch },
  { label: "Settings", path: "/settings", keep: noSearch, administrator: true },
];

/** Whether the User is an Administrator, who sees every section. */
export async function loader({ context }: Route.LoaderArgs) {
  return { administrator: await isAdministrator(context) };
}

/** Whether `pathname` is in the section at `path`. */
const isIn = (pathname: string, path: string) =>
  pathname === path || pathname.startsWith(`${path}/`);

/**
 * Entities' sections, in a strip across the top at every width, above the
 * section's own pages. The current section's link keeps its list's query,
 * and the others' have none, as each section keeps only its own. Settings
 * has no list, so keeps none. Payroll Providers, Milestones and Settings
 * are an Administrator's alone (ADR 0062).
 */
export default function Sections({ loaderData }: Route.ComponentProps) {
  const { pathname, search } = useLocation();
  const shown = sections.filter(
    (section) => loaderData.administrator || !section.administrator,
  );
  return (
    <div className="flex min-h-svh flex-col">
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
      <Outlet />
    </div>
  );
}
