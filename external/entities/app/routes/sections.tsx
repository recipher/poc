import { cn } from "@poc/ui/lib/utils";
import { NavLink, Outlet } from "react-router";

import { useListSearch } from "../lib/search";

/** The sections still to come: greyed, unclickable, with no routes. */
const later = ["Milestones", "Schedules", "Settings"];

/**
 * Entities' sections, in a strip across the top at every width, above the
 * section's own pages. Only Legal Entities is live, and its link keeps the
 * list's query.
 */
export default function Sections() {
  const search = useListSearch();
  return (
    <div className="flex min-h-svh flex-col">
      <nav aria-label="Sections" className="border-b px-6 pt-4">
        <ul className="flex gap-6 text-sm">
          <li>
            <NavLink
              to={{ pathname: "/entities", search }}
              className={({ isActive }) =>
                cn(
                  "-mb-px block border-b-2 border-transparent pb-2 font-medium hover:text-foreground",
                  isActive ? "border-foreground" : "text-muted-foreground",
                )
              }
            >
              Legal Entities
            </NavLink>
          </li>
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
