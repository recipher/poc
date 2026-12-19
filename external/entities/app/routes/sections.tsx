import { PlusIcon } from "@heroicons/react/16/solid";
import { AppHeader } from "@poc/chrome/components/app-header";
import { Button } from "@poc/ui/components/button";
import { Link, Outlet, useLocation } from "react-router";

import { isAdministrator } from "../lib/fga.server";
import { keepMilestoneSetSearch } from "../lib/milestone-set-search";
import { keepPayrollProviderSearch } from "../lib/payroll-provider-search";
import { keepScheduleSearch } from "../lib/schedule-search";
import { keepListSearch } from "../lib/search";

import type { Route } from "./+types/sections";

/** No query: a section with no list keeps none. */
const noSearch = () => "";

/**
 * The Sections, in the App header's order: each at its path, its link
 * keeping its own list's query, `keep`, from a page in that section, and
 * its `add`, the App header's action while it's current, which only an
 * Administrator may take.
 */
const sections: {
  label: string;
  path: string;
  keep: (search: string) => string;
  /** Only an Administrator sees it: our internal records. */
  administrator?: true;
  add?: { label: string; path: string };
}[] = [
  {
    label: "Legal Entities",
    path: "/entities",
    keep: keepListSearch,
    add: { label: "Add legal entity", path: "/entities/new" },
  },
  {
    label: "Payroll Providers",
    path: "/providers",
    keep: keepPayrollProviderSearch,
    administrator: true,
    add: { label: "Add payroll provider", path: "/providers/new" },
  },
  {
    label: "Milestones",
    path: "/milestones",
    keep: keepMilestoneSetSearch,
    administrator: true,
    add: { label: "Add milestone set", path: "/milestones/new" },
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
 * Entities' App header, "Legal Entities", above the section's own pages
 * (ADR 0096). Its Sections' current link keeps its list's query, and the
 * others' have none, as each section keeps only its own. Settings has no
 * list, so keeps none. Payroll Providers, Milestones and Settings are an
 * Administrator's alone (ADR 0062). Its action is the current section's
 * Add, an Administrator's alone, keeping the list's query as the section's
 * link does; Schedules and Settings have none.
 */
export default function Sections({ loaderData }: Route.ComponentProps) {
  const { pathname, search } = useLocation();
  const shown = sections.filter(
    (section) => loaderData.administrator || !section.administrator,
  );
  const current = shown.find(({ path }) => isIn(pathname, path));
  const add = loaderData.administrator && current?.add;
  return (
    <div className="flex min-h-svh flex-col">
      <AppHeader
        label="Legal Entities"
        sections={shown.map(({ label, path, keep }) => ({
          label,
          href: path + (isIn(pathname, path) ? keep(search) : ""),
          current: isIn(pathname, path),
        }))}
        renderLink={({ href, ...props }) => <Link to={href} {...props} />}
        action={
          add && (
            <Button size="sm" asChild>
              <Link to={{ pathname: add.path, search: current.keep(search) }}>
                <PlusIcon aria-hidden className="size-4" />
                {add.label}
              </Link>
            </Button>
          )
        }
      />
      <Outlet />
    </div>
  );
}
