import { DocumentPlusIcon, PlusIcon } from "@heroicons/react/16/solid";
import {
  AppHeader,
  type SectionEntry,
  sectionsAt,
} from "@poc/chrome/components/app-header";
import { Button } from "@poc/ui/components/button";
import {
  Link,
  Outlet,
  type To,
  useLocation,
  useRouteLoaderData,
} from "react-router";

import { isAdministrator } from "../lib/fga.server";
import {
  keepMilestoneSetSearch,
  milestoneSetsPath,
} from "../lib/milestone-set-search";
import {
  keepOperationsTeamSearch,
  operationsTeamsPath,
} from "../lib/operations-team-search";
import {
  keepPayrollProviderSearch,
  payrollProvidersPath,
} from "../lib/payroll-provider-search";
import {
  generateFormAt,
  keepScheduleSearch,
  payGroupPageRoute,
  schedulesPath,
} from "../lib/schedule-search";
import { keepListSearch, legalEntitiesPath } from "../lib/search";

import type { Route } from "./+types/sections";
import type { loader as payGroupPageLoader } from "./schedules-pay-group";

/**
 * The App header's action: `label`, with `Icon`, linking to `to` of the
 * list's kept search, `kept`.
 */
interface SectionAction {
  label: string;
  Icon: typeof PlusIcon;
  to(kept: string): To;
}

/** An Add action, to the form at `path`, keeping the list's search. */
const add = (label: string, path: string): SectionAction => ({
  label,
  Icon: PlusIcon,
  to: (kept) => `${path}${kept}`,
});

/**
 * The Sections, in the App header's order: each at its path, its link
 * keeping its own list's query, `keep`, from a page in that Section, and
 * its `action`, the App header's while it's current, which only an
 * Administrator may take. Generate schedules opens the form on
 * `generateOn`, the Pay group whose page (or tab) it's on, if any.
 */
const sectionsFor = (
  generateOn: string | undefined,
): (SectionEntry & {
  /** Only an Administrator sees it: our internal records. */
  administrator?: true;
  action?: SectionAction;
})[] => [
  {
    label: "Legal Entities",
    path: legalEntitiesPath,
    keep: keepListSearch,
    action: add("Add legal entity", `${legalEntitiesPath}/new`),
  },
  {
    label: "Payroll Providers",
    path: payrollProvidersPath,
    keep: keepPayrollProviderSearch,
    administrator: true,
    action: add("Add payroll provider", `${payrollProvidersPath}/new`),
  },
  {
    label: "Milestones",
    path: milestoneSetsPath,
    keep: keepMilestoneSetSearch,
    administrator: true,
    action: add("Add milestone set", `${milestoneSetsPath}/new`),
  },
  {
    label: "Schedules",
    path: schedulesPath,
    keep: keepScheduleSearch,
    action: {
      label: "Generate schedules",
      Icon: DocumentPlusIcon,
      to: (kept) => generateFormAt(kept, { payGroupId: generateOn }),
    },
  },
  {
    label: "Operations Teams",
    path: operationsTeamsPath,
    keep: keepOperationsTeamSearch,
    administrator: true,
    action: add("Add operations team", `${operationsTeamsPath}/new`),
  },
];

/** Whether the User is an Administrator, who sees every Section. */
export async function loader({ context }: Route.LoaderArgs) {
  return { administrator: await isAdministrator(context) };
}

/**
 * Entities' App header, "Legal Entities", above the Section's own pages
 * (ADR 0096). Its Sections' current link keeps its list's query, and the
 * others' have none, as each Section keeps only its own. Payroll Providers,
 * Milestones and Operations Teams are an Administrator's alone (ADR 0062).
 * Its action is the current Section's, an Administrator's alone, shown while
 * its form is open too, keeping the list's query as the Section's link does:
 * Add, or for Schedules Generate schedules, opening the form on the Pay group
 * whose page it's on, unless it or its Legal Entity is Archived, or on none.
 */
export default function Sections({ loaderData }: Route.ComponentProps) {
  const { pathname, search } = useLocation();
  const payGroupPage =
    useRouteLoaderData<typeof payGroupPageLoader>(payGroupPageRoute);
  const shown = sectionsFor(
    payGroupPage?.generatable ? payGroupPage.payGroup.id : undefined,
  ).filter((section) => loaderData.administrator || !section.administrator);
  const { sections: header, current } = sectionsAt(shown, { pathname, search });
  const action = loaderData.administrator && current?.action;
  return (
    <div className="flex min-h-svh flex-col">
      <AppHeader
        label="Legal Entities"
        sections={header}
        renderLink={({ href, ...props }) => <Link to={href} {...props} />}
        action={
          action && (
            <Button size="sm" asChild>
              <Link to={action.to(current.keep?.(search) ?? "")}>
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
