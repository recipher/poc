import { cn } from "@poc/ui/lib/utils";
import { NavLink, Outlet, useLocation } from "react-router";

import { keepMilestoneSetSearch } from "../lib/milestone-set-search";
import { keepPayrollProviderSearch } from "../lib/payroll-provider-search";
import { keepListSearch } from "../lib/search";

/**
 * The live sections, in the strip's order: each at its path, its link
 * keeping its own list's query, `keep`, from a page in that section.
 */
const live = [
  { label: "Legal Entities", path: "/entities", keep: keepListSearch },
  {
    label: "Payroll Providers",
    path: "/providers",
    keep: keepPayrollProviderSearch,
  },
  { label: "Milestones", path: "/milestones", keep: keepMilestoneSetSearch },
];

/** The sections still to come: greyed, unclickable, with no routes. */
const later = ["Schedules", "Settings"];

/** Whether `pathname` is in the section at `path`. */
const isIn = (pathname: string, path: string) =>
  pathname === path || pathname.startsWith(`${path}/`);

/**
 * Entities' sections, in a strip across the top at every width, above the
 * section's own pages. Legal Entities, Payroll Providers and Milestones are
 * live: the current section's link keeps its list's query, and the others'
 * have none, as each section keeps only its own.
 */
export default function Sections() {
  const { pathname, search } = useLocation();
  return (
    <div className="flex min-h-svh flex-col">
      <nav aria-label="Sections" className="border-b px-6 pt-4">
        <ul className="flex gap-6 text-sm">
          {live.map((section) => (
            <li key={section.label}>
              <NavLink
                to={{
                  pathname: section.path,
                  search: isIn(pathname, section.path)
                    ? section.keep(search)
                    : "",
                }}
                className={({ isActive }) =>
                  cn(
                    "-mb-px block border-b-2 border-transparent pb-2 font-medium hover:text-foreground",
                    isActive ? "border-foreground" : "text-muted-foreground",
                  )
                }
              >
                {section.label}
              </NavLink>
            </li>
          ))}
          {later.map((section) => (
            <li key={section}>
              <span
                aria-disabled="true"
                className="block cursor-default pb-2 text-muted-foreground opacity-50"
              >
                {section}
              </span>
            </li>
          ))}
        </ul>
      </nav>
      <Outlet />
    </div>
  );
}
