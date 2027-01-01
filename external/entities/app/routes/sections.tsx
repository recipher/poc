import { DocumentPlusIcon, PlusIcon } from "@heroicons/react/16/solid";
import {
  AppHeader,
  type SectionEntry,
} from "@poc/chrome/components/app-header";
import { useSections } from "@poc/chrome/use-sections";
import { Button } from "@poc/ui/components/button";
import { WhileLoading } from "@poc/ui/patterns/while-loading";
import {
  Link,
  Outlet,
  type To,
  useLocation,
  useRouteLoaderData,
} from "react-router";

import { isAdministrator } from "../lib/fga.server";
import { mayGenerate } from "../lib/legal-entity-access.server";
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

interface SectionAction {
  label: string;
  Icon: typeof PlusIcon;
  to(kept: string): To;
}

const add = (label: string, path: string): SectionAction => ({
  label,
  Icon: PlusIcon,
  to: (kept) => `${path}${kept}`,
});

const sectionsFor = (
  generateOn: string | undefined,
): (SectionEntry & {
  administrator?: true;
  action?: SectionAction;
  /** Whose the action is: an Administrator's, if left out. */
  actionFor?: "managers";
})[] => [
  {
    label: "Legal Entities",
    path: legalEntitiesPath,
    keep: keepListSearch,
    action: add("Add Legal Entity", `${legalEntitiesPath}/new`),
  },
  {
    label: "Payroll Providers",
    path: payrollProvidersPath,
    keep: keepPayrollProviderSearch,
    administrator: true,
    action: add("Add Payroll provider", `${payrollProvidersPath}/new`),
  },
  {
    label: "Milestones",
    path: milestoneSetsPath,
    keep: keepMilestoneSetSearch,
    administrator: true,
    action: add("Add Milestone set", `${milestoneSetsPath}/new`),
  },
  {
    label: "Schedules",
    path: schedulesPath,
    keep: keepScheduleSearch,
    action: {
      label: "Generate Schedules",
      Icon: DocumentPlusIcon,
      to: (kept) => generateFormAt(kept, { payGroupId: generateOn }),
    },
    actionFor: "managers",
  },
  {
    label: "Operations Teams",
    path: operationsTeamsPath,
    keep: keepOperationsTeamSearch,
    administrator: true,
    action: add("Add Operations team", `${operationsTeamsPath}/new`),
  },
];

export async function loader({ context }: Route.LoaderArgs) {
  const [administrator, generates] = await Promise.all([
    isAdministrator(context),
    mayGenerate(context),
  ]);
  return { administrator, generates };
}

export default function Sections({ loaderData }: Route.ComponentProps) {
  const { search } = useLocation();
  const payGroupPage =
    useRouteLoaderData<typeof payGroupPageLoader>(payGroupPageRoute);
  const shown = sectionsFor(
    payGroupPage?.generatable ? payGroupPage.payGroup.id : undefined,
  ).filter((section) => loaderData.administrator || !section.administrator);
  const { sections: header, current, loading } = useSections(shown);
  const action =
    (loaderData.administrator ||
      (loaderData.generates && current?.actionFor === "managers")) &&
    current?.action;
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
      <WhileLoading
        loading={loading !== undefined}
        label={loading}
        className="flex flex-1 flex-col"
      >
        <Outlet />
      </WhileLoading>
    </div>
  );
}
