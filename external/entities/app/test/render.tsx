import { withFga } from "@poc/fga/react-router.testing";
import type { Grants } from "@poc/fga/testing";
import { render, screen } from "@testing-library/react";
import {
  createRoutesStub,
  isRouteErrorResponse,
  RouterContextProvider,
} from "react-router";
import { vi } from "vitest";

import {
  entitiesDataContext,
  type EntitiesData,
} from "../data/legal-entities.server";
import { payGroupPageRoute } from "../lib/schedule-search";
import { loader as homeLoader } from "../routes/home";
import LegalEntities, {
  loader as legalEntitiesLoader,
  meta,
} from "../routes/legal-entities";
import LegalEntitiesIndex from "../routes/legal-entities-index";
import LegalEntity, {
  action as legalEntityAction,
  clientAction as legalEntityClientAction,
  ErrorBoundary as LegalEntityError,
  loader as legalEntityLoader,
} from "../routes/legal-entity";
import LegalEntityChanges, {
  loader as changesLoader,
} from "../routes/legal-entity-changes";
import LegalEntityEdit, {
  action as editAction,
  clientAction as editClientAction,
  ErrorBoundary as EditError,
  loader as editLoader,
} from "../routes/legal-entity-edit";
import LegalEntityHolidays, {
  action as holidaysAction,
  clientAction as holidaysClientAction,
  loader as holidaysLoader,
} from "../routes/legal-entity-holidays";
import LegalEntityPayGroups, {
  action as payGroupsAction,
  clientAction as payGroupsClientAction,
  loader as payGroupsLoader,
} from "../routes/legal-entity-pay-groups";
import LegalEntitySupplementaryCycles, {
  action as supplementaryCyclesAction,
  clientAction as supplementaryCyclesClientAction,
  loader as supplementaryCyclesLoader,
} from "../routes/legal-entity-supplementary-cycles";
import SupplementaryCycleNew, {
  action as supplementaryCycleNewAction,
  clientAction as supplementaryCycleNewClientAction,
  ErrorBoundary as SupplementaryCycleNewError,
  loader as supplementaryCycleNewLoader,
} from "../routes/supplementary-cycle-new";
import SupplementaryCycleEdit, {
  action as supplementaryCycleEditAction,
  clientAction as supplementaryCycleEditClientAction,
  ErrorBoundary as SupplementaryCycleEditError,
  loader as supplementaryCycleEditLoader,
} from "../routes/supplementary-cycle-edit";
import LegalEntityWorkers, {
  loader as workersLoader,
} from "../routes/legal-entity-workers";
import LegalEntityNew, {
  action as newAction,
  clientAction as newClientAction,
  loader as newLoader,
} from "../routes/legal-entity-new";
import MilestoneSet, {
  action as milestoneSetAction,
  clientAction as milestoneSetClientAction,
  ErrorBoundary as MilestoneSetError,
  loader as milestoneSetLoader,
} from "../routes/milestone-set";
import MilestoneSetChanges, {
  loader as milestoneSetChangesLoader,
} from "../routes/milestone-set-changes";
import MilestoneSetEdit, {
  action as milestoneSetEditAction,
  clientAction as milestoneSetEditClientAction,
  ErrorBoundary as MilestoneSetEditError,
  loader as milestoneSetEditLoader,
} from "../routes/milestone-set-edit";
import MilestoneSetVersion, {
  action as milestoneSetVersionAction,
  clientAction as milestoneSetVersionClientAction,
  ErrorBoundary as MilestoneSetVersionError,
  loader as milestoneSetVersionLoader,
} from "../routes/milestone-set-version";
import MilestoneSetVersions, {
  loader as milestoneSetVersionsLoader,
} from "../routes/milestone-set-versions";
import MilestoneSetNew, {
  action as milestoneSetNewAction,
  clientAction as milestoneSetNewClientAction,
  loader as milestoneSetNewLoader,
} from "../routes/milestone-set-new";
import MilestoneSetUsedBy, {
  loader as milestoneSetUsedByLoader,
} from "../routes/milestone-set-used-by";
import MilestoneSets, {
  loader as milestoneSetsLoader,
} from "../routes/milestone-sets";
import MilestoneSetsIndex from "../routes/milestone-sets-index";
import NotFound, { loader as notFoundLoader } from "../routes/not-found";
import PayGroupEdit, {
  action as payGroupEditAction,
  clientAction as payGroupEditClientAction,
  ErrorBoundary as PayGroupEditError,
  loader as payGroupEditLoader,
} from "../routes/pay-group-edit";
import PayGroupNew, {
  action as payGroupNewAction,
  clientAction as payGroupNewClientAction,
  ErrorBoundary as PayGroupNewError,
  loader as payGroupNewLoader,
} from "../routes/pay-group-new";
import PayrollProvider, {
  action as payrollProviderAction,
  clientAction as payrollProviderClientAction,
  ErrorBoundary as PayrollProviderError,
  loader as payrollProviderLoader,
} from "../routes/payroll-provider";
import PayrollProviderEdit, {
  action as payrollProviderEditAction,
  clientAction as payrollProviderEditClientAction,
  ErrorBoundary as PayrollProviderEditError,
  loader as payrollProviderEditLoader,
} from "../routes/payroll-provider-edit";
import PayrollProviderChanges, {
  loader as payrollProviderChangesLoader,
} from "../routes/payroll-provider-changes";
import PayrollProviderHolidays, {
  action as payrollProviderHolidaysAction,
  clientAction as payrollProviderHolidaysClientAction,
  loader as payrollProviderHolidaysLoader,
} from "../routes/payroll-provider-holidays";
import PayrollProviderMembers, {
  action as payrollProviderMembersAction,
  clientAction as payrollProviderMembersClientAction,
  loader as payrollProviderMembersLoader,
} from "../routes/payroll-provider-members";
import PayrollProviderOverseasBasis, {
  action as payrollProviderOverseasBasisAction,
  clientAction as payrollProviderOverseasBasisClientAction,
  loader as payrollProviderOverseasBasisLoader,
} from "../routes/payroll-provider-overseas-basis";
import PayrollProviderNew, {
  action as payrollProviderNewAction,
  clientAction as payrollProviderNewClientAction,
  loader as payrollProviderNewLoader,
} from "../routes/payroll-provider-new";
import PayrollProviderUsedBy, {
  loader as payrollProviderUsedByLoader,
} from "../routes/payroll-provider-used-by";
import PayrollProviders, {
  loader as payrollProvidersLoader,
} from "../routes/payroll-providers";
import PayrollProvidersIndex from "../routes/payroll-providers-index";
import Schedules, { loader as schedulesLoader } from "../routes/schedules";
import SchedulesGenerate, {
  action as schedulesGenerateAction,
  clientAction as schedulesGenerateClientAction,
  ErrorBoundary as SchedulesGenerateError,
  loader as schedulesGenerateLoader,
} from "../routes/schedules-generate";
import { loader as schedulesGenerateRedirectLoader } from "../routes/schedules-generate-redirect";
import SchedulesIndex from "../routes/schedules-index";
import {
  action as schedulesOffCycleAction,
  clientAction as schedulesOffCycleClientAction,
  loader as schedulesOffCycleLoader,
} from "../routes/schedules-off-cycle";
import SchedulesPayGroup, {
  ErrorBoundary as SchedulesPayGroupError,
  loader as schedulesPayGroupLoader,
} from "../routes/schedules-pay-group";
import SchedulesPayGroupChanges, {
  loader as schedulesPayGroupChangesLoader,
} from "../routes/schedules-pay-group-changes";
import SchedulesPayGroupGenerations, {
  loader as schedulesPayGroupGenerationsLoader,
} from "../routes/schedules-pay-group-generations";
import SchedulesPayGroupSchedules, {
  action as schedulesPayGroupSchedulesAction,
  clientAction as schedulesPayGroupSchedulesClientAction,
  loader as schedulesPayGroupSchedulesLoader,
} from "../routes/schedules-pay-group-schedules";
import Sections, { loader as sectionsLoader } from "../routes/sections";
import Settings, { meta as settingsMeta } from "../routes/settings";
import SettingsChanges, {
  loader as settingsChangesLoader,
} from "../routes/settings-changes";
import SettingsIndex, {
  loader as settingsIndexLoader,
} from "../routes/settings-index";
import OperationsTeams, {
  loader as operationsTeamsLoader,
} from "../routes/operations-teams";
import OperationsTeamsIndex from "../routes/operations-teams-index";
import OperationsTeamsRedirect, {
  loader as operationsTeamsRedirectLoader,
} from "../routes/operations-teams-redirect";
import OperationsTeam, {
  action as operationsTeamAction,
  clientAction as operationsTeamClientAction,
  ErrorBoundary as OperationsTeamError,
  loader as operationsTeamLoader,
} from "../routes/operations-team";
import OperationsTeamUsedBy, {
  loader as operationsTeamUsedByLoader,
} from "../routes/operations-team-used-by";
import OperationsTeamChanges, {
  loader as operationsTeamChangesLoader,
} from "../routes/operations-team-changes";
import OperationsTeamEdit, {
  action as operationsTeamEditAction,
  clientAction as operationsTeamEditClientAction,
  ErrorBoundary as OperationsTeamEditError,
  loader as operationsTeamEditLoader,
} from "../routes/operations-team-edit";
import OperationsTeamUsedByRedirect, {
  loader as operationsTeamUsedByRedirectLoader,
} from "../routes/operations-team-used-by-redirect";
import OperationsTeamMembers, {
  action as operationsTeamMembersAction,
  clientAction as operationsTeamMembersClientAction,
  loader as operationsTeamMembersLoader,
} from "../routes/operations-team-members";
import OperationsTeamNew, {
  action as operationsTeamNewAction,
  clientAction as operationsTeamNewClientAction,
  loader as operationsTeamNewLoader,
} from "../routes/operations-team-new";
import SettingsWorkingWeeks, {
  action as settingsWorkingWeeksAction,
  clientAction as settingsWorkingWeeksClientAction,
  loader as settingsWorkingWeeksLoader,
} from "../routes/settings-working-weeks";
import { overTheNetwork, withServer } from "./server-action";
import { TestRoot, TestRootError } from "./test-root";

/**
 * A route that only redirects. React Router renders a route before its
 * loader runs, and warns of an empty page at one without a Component.
 */
const redirects = () => null;

/**
 * Renders Entities' pages at `url`, as `app/routes.ts` lays them out, with
 * `data` in the router context as the root middleware leaves it. `server`,
 * if given, answers the forms' server actions in place of the real ones.
 * `shellOrigin`, if given, is the Shell's origin, as the root loader gives
 * it when framed; without it, the page is as in Isolation. `grants` are
 * what FGA grants the User, who is past the App gate: an Administrator's
 * unless given.
 */
export function renderAt(
  url: string,
  data: EntitiesData,
  {
    server,
    shellOrigin,
    grants,
  }: { server?: () => never; shellOrigin?: string; grants?: Grants } = {},
) {
  const context = new RouterContextProvider();
  context.set(entitiesDataContext, data);
  withFga(context, grants);
  const Stub = createRoutesStub(
    [
      {
        HydrateFallback: () => null,
        id: "root",
        loader: () => ({ shellOrigin }),
        Component: TestRoot,
        ErrorBoundary: TestRootError,
        children: [
          { index: true, loader: homeLoader, Component: redirects },
          {
            Component: Sections,
            loader: sectionsLoader,
            children: [
              {
                path: "/entities",
                Component: LegalEntities,
                loader: legalEntitiesLoader,
                meta,
                children: [
                  { index: true, Component: LegalEntitiesIndex },
                  {
                    path: "new",
                    Component: LegalEntityNew,
                    loader: newLoader,
                    action: withServer(newClientAction, server ?? newAction),
                  },
                  {
                    path: ":id",
                    Component: LegalEntity,
                    ErrorBoundary: LegalEntityError,
                    // Slow, so a form sees its redirect load here.
                    loader: overTheNetwork(legalEntityLoader),
                    action: withServer(
                      legalEntityClientAction,
                      server ?? legalEntityAction,
                    ),
                    children: [
                      {
                        index: true,
                        Component: LegalEntityPayGroups,
                        loader: payGroupsLoader,
                        action: withServer(
                          payGroupsClientAction,
                          server ?? payGroupsAction,
                        ),
                      },
                      {
                        path: "supplementary-cycles",
                        Component: LegalEntitySupplementaryCycles,
                        loader: supplementaryCyclesLoader,
                        action: withServer(
                          supplementaryCyclesClientAction,
                          server ?? supplementaryCyclesAction,
                        ),
                      },
                      {
                        path: "workers",
                        Component: LegalEntityWorkers,
                        loader: workersLoader,
                      },
                      {
                        path: "holidays/:year?",
                        Component: LegalEntityHolidays,
                        loader: holidaysLoader,
                        action: withServer(
                          holidaysClientAction,
                          server ?? holidaysAction,
                        ),
                      },
                      {
                        path: "changes",
                        Component: LegalEntityChanges,
                        loader: changesLoader,
                      },
                    ],
                  },
                  {
                    path: ":id/edit",
                    Component: LegalEntityEdit,
                    ErrorBoundary: EditError,
                    loader: editLoader,
                    action: withServer(editClientAction, server ?? editAction),
                  },
                  {
                    path: ":id/pay-groups/new",
                    Component: PayGroupNew,
                    ErrorBoundary: PayGroupNewError,
                    loader: payGroupNewLoader,
                    action: withServer(
                      payGroupNewClientAction,
                      server ?? payGroupNewAction,
                    ),
                  },
                  {
                    path: ":id/pay-groups/:payGroupId/edit",
                    Component: PayGroupEdit,
                    ErrorBoundary: PayGroupEditError,
                    loader: payGroupEditLoader,
                    action: withServer(
                      payGroupEditClientAction,
                      server ?? payGroupEditAction,
                    ),
                  },
                  {
                    path: ":id/pay-groups/:payGroupId/supplementary-cycles/new",
                    Component: SupplementaryCycleNew,
                    ErrorBoundary: SupplementaryCycleNewError,
                    loader: supplementaryCycleNewLoader,
                    action: withServer(
                      supplementaryCycleNewClientAction,
                      server ?? supplementaryCycleNewAction,
                    ),
                  },
                  {
                    path: ":id/pay-groups/:payGroupId/supplementary-cycles/:cycleId/edit",
                    Component: SupplementaryCycleEdit,
                    ErrorBoundary: SupplementaryCycleEditError,
                    loader: supplementaryCycleEditLoader,
                    action: withServer(
                      supplementaryCycleEditClientAction,
                      server ?? supplementaryCycleEditAction,
                    ),
                  },
                ],
              },
              {
                path: "/providers",
                Component: PayrollProviders,
                loader: payrollProvidersLoader,
                children: [
                  { index: true, Component: PayrollProvidersIndex },
                  {
                    path: "new",
                    Component: PayrollProviderNew,
                    loader: payrollProviderNewLoader,
                    action: withServer(
                      payrollProviderNewClientAction,
                      server ?? payrollProviderNewAction,
                    ),
                  },
                  {
                    path: ":id",
                    Component: PayrollProvider,
                    ErrorBoundary: PayrollProviderError,
                    loader: overTheNetwork(payrollProviderLoader),
                    action: withServer(
                      payrollProviderClientAction,
                      server ?? payrollProviderAction,
                    ),
                    children: [
                      {
                        index: true,
                        Component: PayrollProviderUsedBy,
                        loader: payrollProviderUsedByLoader,
                      },
                      {
                        path: "members",
                        Component: PayrollProviderMembers,
                        loader: payrollProviderMembersLoader,
                        action: withServer(
                          payrollProviderMembersClientAction,
                          server ?? payrollProviderMembersAction,
                        ),
                      },
                      {
                        path: "overseas-basis",
                        Component: PayrollProviderOverseasBasis,
                        loader: payrollProviderOverseasBasisLoader,
                        action: withServer(
                          payrollProviderOverseasBasisClientAction,
                          server ?? payrollProviderOverseasBasisAction,
                        ),
                      },
                      {
                        path: "holidays/:year?",
                        Component: PayrollProviderHolidays,
                        loader: payrollProviderHolidaysLoader,
                        action: withServer(
                          payrollProviderHolidaysClientAction,
                          server ?? payrollProviderHolidaysAction,
                        ),
                      },
                      {
                        path: "changes",
                        Component: PayrollProviderChanges,
                        loader: payrollProviderChangesLoader,
                      },
                    ],
                  },
                  {
                    path: ":id/edit",
                    Component: PayrollProviderEdit,
                    ErrorBoundary: PayrollProviderEditError,
                    loader: payrollProviderEditLoader,
                    action: withServer(
                      payrollProviderEditClientAction,
                      server ?? payrollProviderEditAction,
                    ),
                  },
                ],
              },
              {
                path: "/milestones",
                Component: MilestoneSets,
                loader: milestoneSetsLoader,
                children: [
                  { index: true, Component: MilestoneSetsIndex },
                  {
                    path: "new",
                    Component: MilestoneSetNew,
                    loader: milestoneSetNewLoader,
                    action: withServer(
                      milestoneSetNewClientAction,
                      server ?? milestoneSetNewAction,
                    ),
                  },
                  {
                    path: ":id",
                    Component: MilestoneSet,
                    ErrorBoundary: MilestoneSetError,
                    // Slow, so a form sees its redirect load here.
                    loader: overTheNetwork(milestoneSetLoader),
                    action: withServer(
                      milestoneSetClientAction,
                      server ?? milestoneSetAction,
                    ),
                    children: [
                      {
                        index: true,
                        Component: MilestoneSetUsedBy,
                        loader: milestoneSetUsedByLoader,
                      },
                      {
                        path: "versions",
                        Component: MilestoneSetVersions,
                        loader: milestoneSetVersionsLoader,
                      },
                      {
                        path: "changes",
                        Component: MilestoneSetChanges,
                        loader: milestoneSetChangesLoader,
                      },
                    ],
                  },
                  {
                    path: ":id/versions/:version",
                    Component: MilestoneSetVersion,
                    ErrorBoundary: MilestoneSetVersionError,
                    // Slow, so a form sees its redirect load here.
                    loader: overTheNetwork(milestoneSetVersionLoader),
                    action: withServer(
                      milestoneSetVersionClientAction,
                      server ?? milestoneSetVersionAction,
                    ),
                  },
                  {
                    path: ":id/edit",
                    Component: MilestoneSetEdit,
                    ErrorBoundary: MilestoneSetEditError,
                    loader: milestoneSetEditLoader,
                    action: withServer(
                      milestoneSetEditClientAction,
                      server ?? milestoneSetEditAction,
                    ),
                  },
                ],
              },
              {
                path: "/schedules",
                Component: Schedules,
                loader: schedulesLoader,
                children: [
                  { index: true, Component: SchedulesIndex },
                  {
                    path: "generate",
                    Component: SchedulesGenerate,
                    ErrorBoundary: SchedulesGenerateError,
                    loader: schedulesGenerateLoader,
                    action: withServer(
                      schedulesGenerateClientAction,
                      server ?? schedulesGenerateAction,
                    ),
                  },
                  {
                    path: ":payGroupId",
                    Component: SchedulesPayGroup,
                    ErrorBoundary: SchedulesPayGroupError,
                    // Its id in the app, where the App header finds it.
                    id: payGroupPageRoute,
                    loader: schedulesPayGroupLoader,
                    children: [
                      {
                        index: true,
                        Component: SchedulesPayGroupSchedules,
                        loader: schedulesPayGroupSchedulesLoader,
                        action: withServer(
                          schedulesPayGroupSchedulesClientAction,
                          server ?? schedulesPayGroupSchedulesAction,
                        ),
                      },
                      {
                        path: "generations/:generationId?",
                        Component: SchedulesPayGroupGenerations,
                        loader: schedulesPayGroupGenerationsLoader,
                      },
                      {
                        path: "changes",
                        Component: SchedulesPayGroupChanges,
                        loader: schedulesPayGroupChangesLoader,
                      },
                    ],
                  },
                  {
                    path: ":payGroupId/generate",
                    loader: schedulesGenerateRedirectLoader,
                    Component: redirects,
                  },
                  {
                    path: ":payGroupId/off-cycle",
                    loader: schedulesOffCycleLoader,
                    action: withServer(
                      schedulesOffCycleClientAction,
                      server ?? schedulesOffCycleAction,
                    ),
                  },
                ],
              },
              {
                path: "/settings",
                Component: Settings,
                meta: settingsMeta,
                children: [
                  {
                    index: true,
                    Component: SettingsIndex,
                    loader: settingsIndexLoader,
                  },
                  {
                    path: "working-weeks",
                    Component: SettingsWorkingWeeks,
                    loader: settingsWorkingWeeksLoader,
                    action: withServer(
                      settingsWorkingWeeksClientAction,
                      server ?? settingsWorkingWeeksAction,
                    ),
                  },
                  {
                    path: "changes",
                    Component: SettingsChanges,
                    loader: settingsChangesLoader,
                  },
                ],
              },
              {
                path: "/settings/operations-teams/*",
                Component: OperationsTeamsRedirect,
                loader: operationsTeamsRedirectLoader,
              },
              {
                path: "/teams",
                Component: OperationsTeams,
                loader: operationsTeamsLoader,
                children: [
                  { index: true, Component: OperationsTeamsIndex },
                  {
                    path: "new",
                    Component: OperationsTeamNew,
                    loader: operationsTeamNewLoader,
                    action: withServer(
                      operationsTeamNewClientAction,
                      server ?? operationsTeamNewAction,
                    ),
                  },
                  {
                    path: ":id",
                    Component: OperationsTeam,
                    ErrorBoundary: OperationsTeamError,
                    loader: overTheNetwork(operationsTeamLoader),
                    action: withServer(
                      operationsTeamClientAction,
                      server ?? operationsTeamAction,
                    ),
                    children: [
                      {
                        index: true,
                        Component: OperationsTeamUsedBy,
                        loader: operationsTeamUsedByLoader,
                      },
                      {
                        path: "members",
                        Component: OperationsTeamMembers,
                        loader: operationsTeamMembersLoader,
                        action: withServer(
                          operationsTeamMembersClientAction,
                          server ?? operationsTeamMembersAction,
                        ),
                      },
                      {
                        path: "changes",
                        Component: OperationsTeamChanges,
                        loader: operationsTeamChangesLoader,
                      },
                    ],
                  },
                  {
                    path: ":id/edit",
                    Component: OperationsTeamEdit,
                    ErrorBoundary: OperationsTeamEditError,
                    loader: operationsTeamEditLoader,
                    action: withServer(
                      operationsTeamEditClientAction,
                      server ?? operationsTeamEditAction,
                    ),
                  },
                  {
                    path: ":id/used-by",
                    Component: OperationsTeamUsedByRedirect,
                    loader: operationsTeamUsedByRedirectLoader,
                  },
                ],
              },
            ],
          },
          { path: "*", Component: NotFound, loader: notFoundLoader },
        ],
      },
    ] as Parameters<typeof createRoutesStub>[0],
    context,
  );
  // A page's error boundary rethrows a response that isn't its own (a 403,
  // say) for the root's to show, and React and React Router log each
  // rethrow. Any other error still fails the test.
  const error = console.error;
  vi.spyOn(console, "error").mockImplementation((...data) => {
    if (!data.some(isRouteErrorResponse)) error(...data);
  });
  render(<Stub initialEntries={[url]} />);
}

/** Where the page is now, path and search. */
export const location = () => screen.getByTestId("location").textContent;

/**
 * Which of the breakpoints `element` shows at, from its classes: below
 * `md` (`sm`), from `md` and from `lg`. jsdom applies no media queries, so
 * this reads the Tailwind classes the layout gives it.
 */
export function shownAt(element: HTMLElement) {
  const classes = element.className.split(/\s+/);
  const shows = (prefix: string, previous: boolean) =>
    classes.some((c) => c === `${prefix}flex` || c === `${prefix}block`)
      ? true
      : classes.includes(`${prefix}hidden`)
        ? false
        : previous;
  const sm = !classes.includes("hidden");
  const md = shows("md:", sm);
  const lg = shows("lg:", md);
  return { sm, md, lg };
}
