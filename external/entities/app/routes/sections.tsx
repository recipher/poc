import { cn } from "@poc/ui/lib/utils";
import { NavLink, Outlet, useLocation } from "react-router";

import { keepMilestoneSetSearch } from "../lib/milestone-set-search";
import { keepPayrollProviderSearch } from "../lib/payroll-provider-search";
import { keepListSearch } from "../lib/search";

/** No query: a section with no list keeps none. */
const noSearch = () => "";

/**
 * The sections, in the strip's order: each live one at its path, its link
 * keeping its own list's query, `keep`, from a page in that section. One
 * with no path is greyed and unclickable, and has no routes.
 */
const sections: {
  label: string;
  path?: string;
  keep?: (search: string) => string;
}[] = [
  { label: "Legal Entities", path: "/entities", keep: keepListSearch },
  {
    label: "Payroll Providers",
    path: "/providers",
    keep: keepPayrollProviderSearch,
  },
  { label: "Milestones", path: "/milestones", keep: keepMilestoneSetSearch },
  { label: "Schedules", path: "/schedules", keep: noSearch },
  { label: "Settings", path: "/settings", keep: noSearch },
];

/** Whether `pathname` is in the section at `path`. */
const isIn = (pathname: string, path: string) =>
  pathname === path || pathname.startsWith(`${path}/`);

/**
 * Entities' sections, in a strip across the top at every width, above the
 * section's own pages. All but Schedules are live: the current section's
 * link keeps its list's query, and the others' have none, as each section
 * keeps only its own. Settings has no list, so keeps none.
 */
export default function Sections() {
  const { pathname, search } = useLocation();
  return (
    <div className="flex min-h-svh flex-col">
      <nav aria-label="Sections" className="border-b px-6 pt-4">
        <ul className="flex gap-6 text-sm">
          {sections.map(({ label, path, keep = noSearch }) => (
            <li key={label}>
              {path ? (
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
              ) : (
                <span
                  aria-disabled="true"
                  className="block cursor-default pb-2 text-muted-foreground opacity-50"
                >
                  {label}
                </span>
              )}
            </li>
          ))}
        </ul>
      </nav>
      <Outlet />
    </div>
  );
}
