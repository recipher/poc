import { DocumentPlusIcon, PlusIcon } from "@heroicons/react/16/solid";
import {
  AppHeader,
  type SectionEntry,
  sectionsAt,
} from "@poc/chrome/components/app-header";
import { Button } from "@poc/ui/components/button";
import { Link, Outlet, useLocation, useMatches } from "react-router";

import { isAdministrator } from "../lib/fga.server";
import { keepMilestoneSetSearch } from "../lib/milestone-set-search";
import { keepPayrollProviderSearch } from "../lib/payroll-provider-search";
import {
  type GenerateOnHandle,
  generateSearchFor,
  keepScheduleSearch,
} from "../lib/schedule-search";
import { keepListSearch } from "../lib/search";

import type { Route } from "./+types/sections";

/**
 * The App header's action: `label`, with `Icon`, linking to `href` of the
 * list's kept search, `kept`, and the Pay group the page names, if any,
 * `payGroupId`.
 */
interface SectionAction {
  label: string;
  Icon: typeof PlusIcon;
  href(kept: string, payGroupId: string | undefined): string;
}

/** An Add action, to the form at `path`, keeping the list's search. */
const add = (label: string, path: string): SectionAction => ({
  label,
  Icon: PlusIcon,
  href: (kept) => `${path}${kept}`,
});

/**
 * The Sections, in the App header's order: each at its path, its link
 * keeping its own list's query, `keep`, from a page in that Section, and
 * its `action`, the App header's while it's current, which only an
 * Administrator may take.
 */
const sections: (SectionEntry & {
  /** Only an Administrator sees it: our internal records. */
  administrator?: true;
  action?: SectionAction;
})[] = [
  {
    label: "Legal Entities",
    path: "/entities",
    keep: keepListSearch,
    action: add("Add legal entity", "/entities/new"),
  },
  {
    label: "Payroll Providers",
    path: "/providers",
    keep: keepPayrollProviderSearch,
    administrator: true,
    action: add("Add payroll provider", "/providers/new"),
  },
  {
    label: "Milestones",
    path: "/milestones",
    keep: keepMilestoneSetSearch,
    administrator: true,
    action: add("Add milestone set", "/milestones/new"),
  },
  {
    label: "Schedules",
    path: "/schedules",
    keep: keepScheduleSearch,
    // On the Pay group's page, or its tabs, the form opens on it.
    action: {
      label: "Generate schedules",
      Icon: DocumentPlusIcon,
      href: (kept, payGroupId) =>
        payGroupId
          ? `/schedules/generate${generateSearchFor(payGroupId, kept)}`
          : `/schedules/generate${kept}`,
    },
  },
  { label: "Settings", path: "/settings", administrator: true },
];

/** Whether the User is an Administrator, who sees every Section. */
export async function loader({ context }: Route.LoaderArgs) {
  return { administrator: await isAdministrator(context) };
}

/**
 * Entities' App header, "Legal Entities", above the Section's own pages
 * (ADR 0096). Its Sections' current link keeps its list's query, and the
 * others' have none, as each Section keeps only its own. Settings has no
 * list, so keeps none. Payroll Providers, Milestones and Settings are an
 * Administrator's alone (ADR 0062). Its action is the current Section's,
 * an Administrator's alone, shown while its form is open too, keeping the
 * list's query as the Section's link does: Add, or for Schedules Generate
 * schedules, opening the form on the Pay group whose page names it through
 * its route's `GenerateOnHandle`, or on none. Settings has none.
 */
export default function Sections({ loaderData }: Route.ComponentProps) {
  const { pathname, search } = useLocation();
  const matches = useMatches();
  const shown = sections.filter(
    (section) => loaderData.administrator || !section.administrator,
  );
  const { sections: header, current } = sectionsAt(shown, { pathname, search });
  const action = loaderData.administrator && current?.action;
  const payGroupId = matches
    .map((match) =>
      (match.handle as GenerateOnHandle | undefined)?.generateOn?.(
        match.loaderData,
      ),
    )
    .find(Boolean);
  return (
    <div className="flex min-h-svh flex-col">
      <AppHeader
        label="Legal Entities"
        sections={header}
        renderLink={({ href, ...props }) => <Link to={href} {...props} />}
        action={
          action && (
            <Button size="sm" asChild>
              <Link to={action.href(current.keep?.(search) ?? "", payGroupId)}>
                <action.Icon aria-hidden className="size-4" />
                {action.label}
              </Link>
            </Button>
          )
        }
      />
      <Outlet />
    </div>
  );
}
