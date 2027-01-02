import { userContext } from "@poc/auth/react-router.server";
import { fgaContext } from "@poc/fga/react-router.server";
import type { Asker, UserLister } from "@poc/fga";
import { administratorGrants, fakeAsker, type Grants } from "@poc/fga/testing";
import { withServer } from "@poc/ui/react-router.testing";
import { render, screen } from "@testing-library/react";
import { createRoutesStub, RouterContextProvider } from "react-router";

import {
  entitlementsDataContext,
  type EntitlementsData,
} from "../data/entitlements.server";
import { policiesDataContext } from "../data/policies.server";
import {
  type ApprovalsData,
  approvalsDataContext,
} from "../data/approvals.server";
import type { PoliciesData } from "../data/policies-data";
import { timeOffDataContext, type TimeOffData } from "../data/time-off.server";
import {
  timesheetDataContext,
  type TimesheetData,
} from "../data/timesheet.server";
import { timeDataContext, type TimeData } from "../data/workers.server";
import {
  workingPatternsDataContext,
  type WorkingPatternsData,
} from "../data/working-patterns.server";
import { userListerContext } from "../lib/approval-access.server";
import { todayContext } from "../lib/today.server";
import Home, { loader as homeLoader } from "../routes/home";
import MyTime, {
  action as myTimeAction,
  clientAction as myTimeClientAction,
  loader as myTimeLoader,
} from "../routes/my-time";
import MyWorkingPattern, {
  loader as myWorkingPatternLoader,
} from "../routes/my-working-pattern";
import MyTimesheet, {
  action as myTimesheetAction,
  clientAction as myTimesheetClientAction,
  loader as myTimesheetLoader,
} from "../routes/my-timesheet";
import NotFound, { loader as notFoundLoader } from "../routes/not-found";
import { loader as entitlementsRedirectLoader } from "../routes/entitlements-redirect";
import DefaultPolicy, {
  action as defaultPolicyAction,
  clientAction as defaultPolicyClientAction,
  loader as defaultPolicyLoader,
} from "../routes/policies-default";
import Entitlements, {
  action as entitlementsAction,
  clientAction as entitlementsClientAction,
  loader as entitlementsLoader,
} from "../routes/entitlements";
import YearlyAdditionHistory, {
  ErrorBoundary as YearlyAdditionHistoryError,
  loader as yearlyAdditionHistoryLoader,
} from "../routes/yearly-addition-history";
import Approvals, { loader as approvalsLoader } from "../routes/approvals";
import ApprovalsAccount, {
  action as approvalsAccountAction,
  clientAction as approvalsAccountClientAction,
  ErrorBoundary as ApprovalsAccountError,
  loader as approvalsAccountLoader,
} from "../routes/approvals-account";
import ApprovalsIndex, {
  loader as approvalsIndexLoader,
} from "../routes/approvals-index";
import PoliciesIndex from "../routes/policies-index";
import PoliciesList, {
  loader as policiesListLoader,
} from "../routes/policies-list";
import PoliciesNoRegion, {
  loader as policiesNoRegionLoader,
} from "../routes/policies-no-region";
import Policy, {
  action as policyAction,
  clientAction as policyClientAction,
  ErrorBoundary as PolicyError,
  loader as policyLoader,
} from "../routes/policy";
import Sections, { loader as sectionsLoader } from "../routes/sections";
import Template, { loader as templateLoader } from "../routes/template";
import PolicySetup, {
  loader as policySetupLoader,
  shouldRevalidate as policySetupShouldRevalidate,
} from "../routes/policy-setup";
import Templates, {
  loader as templatesLoader,
  shouldRevalidate as templatesShouldRevalidate,
} from "../routes/templates";
import Team, {
  action as teamAction,
  clientAction as teamClientAction,
  loader as teamLoader,
} from "../routes/team";
import TeamIndex from "../routes/team-index";
import TeamWorker, {
  ErrorBoundary as TeamWorkerError,
  loader as teamWorkerLoader,
} from "../routes/team-worker";
import TeamWorkerTimeOff, {
  action as teamWorkerTimeOffAction,
  clientAction as teamWorkerTimeOffClientAction,
  loader as teamWorkerTimeOffLoader,
} from "../routes/team-worker-time-off";
import TeamWorkerTimesheet, {
  action as teamWorkerTimesheetAction,
  clientAction as teamWorkerTimesheetClientAction,
  loader as teamWorkerTimesheetLoader,
} from "../routes/team-worker-timesheet";
import TeamWorkerWorkingPattern, {
  action as teamWorkerWorkingPatternAction,
  clientAction as teamWorkerWorkingPatternClientAction,
  loader as teamWorkerWorkingPatternLoader,
} from "../routes/team-worker-working-pattern";
import { loader as workerRedirectLoader } from "../routes/worker-redirect";
import { loader as workersRedirectLoader } from "../routes/workers-redirect";
import { TestRoot, TestRootError } from "./test-root";

export interface RenderOptions {
  email?: string;
  today?: string;
  policies?: PoliciesData;
  approvals?: ApprovalsData;
  /** Who holds a role, as Approvals asks: nobody, if not given. */
  userLister?: UserLister;
  timeOff?: TimeOffData;
  timesheet?: TimesheetData;
  entitlements?: EntitlementsData;
  workingPatterns?: WorkingPatternsData;
  grants?: Grants;
  unavailable?: boolean;
  asker?: Asker;
  shellOrigin?: string;
}

const noTimesheets: TimesheetData = {
  access: async () => ({
    shown: false,
    writable: false,
    timesheet: { state: "off" },
  }),
  days: async () => [],
  missingDays: async () => [],
  missingCounts: async () => ({}),
  exportRows: async () => [],
  accountExportRows: async () => undefined,
  saveDay: async () => ({ ok: false, failure: "readOnly" }),
  sameAs: async () => ({ ok: false, failure: "readOnly" }),
  copyLastWeek: async () => ({ ok: false, failure: "readOnly" }),
};

export function contextOf(
  data: TimeData,
  {
    grants = administratorGrants(),
    unavailable = false,
    asker = fakeAsker(grants, { unavailable }),
    email = "someone@example.com",
    policies,
    approvals,
    userLister = { usersOf: async () => [] },
    timeOff,
    timesheet = noTimesheets,
    entitlements,
    workingPatterns,
    today = "2026-06-15",
  }: RenderOptions = {},
) {
  const context = new RouterContextProvider();
  context.set(timeDataContext, data);
  if (policies) context.set(policiesDataContext, policies);
  if (approvals) context.set(approvalsDataContext, approvals);
  context.set(userListerContext, userLister);
  if (timeOff) context.set(timeOffDataContext, timeOff);
  context.set(timesheetDataContext, timesheet);
  if (entitlements) context.set(entitlementsDataContext, entitlements);
  if (workingPatterns) {
    context.set(workingPatternsDataContext, workingPatterns);
  }
  context.set(fgaContext, asker);
  context.set(todayContext, today);
  context.set(userContext, { id: "auth0|user", name: "A User", email });
  return context;
}

/**
 * A route that only redirects. React Router renders a route before its
 * loader runs, and warns of an empty page at one without a Component.
 */
const redirects = () => null;

export function renderAt(
  url: string,
  data: TimeData,
  options: RenderOptions = {},
) {
  const { shellOrigin } = options;
  const context = contextOf(data, options);
  const Stub = createRoutesStub(
    [
      {
        HydrateFallback: () => null,
        id: "root",
        loader: () => ({ shellOrigin }),
        Component: TestRoot,
        ErrorBoundary: TestRootError,
        children: [
          { index: true, Component: Home, loader: homeLoader },
          {
            Component: Sections,
            loader: sectionsLoader,
            children: [
              {
                path: "my-time-off/working-pattern",
                Component: MyWorkingPattern,
                loader: myWorkingPatternLoader,
              },
              {
                path: "my-time-off/:year?",
                Component: MyTime,
                loader: myTimeLoader,
                action: withServer(myTimeClientAction, myTimeAction),
              },
              {
                path: "my-timesheet",
                Component: MyTimesheet,
                loader: myTimesheetLoader,
                action: withServer(myTimesheetClientAction, myTimesheetAction),
              },
              {
                path: "team",
                Component: Team,
                loader: teamLoader,
                action: withServer(teamClientAction, teamAction),
                children: [
                  { index: true, Component: TeamIndex },
                  {
                    path: ":workerId",
                    Component: TeamWorker,
                    ErrorBoundary: TeamWorkerError,
                    loader: teamWorkerLoader,
                    children: [
                      {
                        path: "time-off/:year?",
                        Component: TeamWorkerTimeOff,
                        loader: teamWorkerTimeOffLoader,
                        action: withServer(
                          teamWorkerTimeOffClientAction,
                          teamWorkerTimeOffAction,
                        ),
                      },
                      {
                        path: "timesheet",
                        Component: TeamWorkerTimesheet,
                        loader: teamWorkerTimesheetLoader,
                        action: withServer(
                          teamWorkerTimesheetClientAction,
                          teamWorkerTimesheetAction,
                        ),
                      },
                      {
                        path: "working-pattern",
                        Component: TeamWorkerWorkingPattern,
                        loader: teamWorkerWorkingPatternLoader,
                        action: withServer(
                          teamWorkerWorkingPatternClientAction,
                          teamWorkerWorkingPatternAction,
                        ),
                      },
                      {
                        path: ":year?",
                        Component: TeamWorkerTimeOff,
                        loader: teamWorkerTimeOffLoader,
                        action: withServer(
                          teamWorkerTimeOffClientAction,
                          teamWorkerTimeOffAction,
                        ),
                      },
                    ],
                  },
                ],
              },
              {
                path: "approvals",
                Component: Approvals,
                loader: approvalsLoader,
                children: [
                  {
                    index: true,
                    Component: ApprovalsIndex,
                    loader: approvalsIndexLoader,
                  },
                  {
                    path: ":accountId",
                    Component: ApprovalsAccount,
                    loader: approvalsAccountLoader,
                    action: withServer(
                      approvalsAccountClientAction,
                      approvalsAccountAction,
                    ),
                    ErrorBoundary: ApprovalsAccountError,
                  },
                ],
              },
              {
                path: "policies",
                Component: PoliciesList,
                loader: policiesListLoader,
                children: [
                  { index: true, Component: PoliciesIndex },
                  {
                    path: "default",
                    Component: DefaultPolicy,
                    loader: defaultPolicyLoader,
                    action: withServer(
                      defaultPolicyClientAction,
                      defaultPolicyAction,
                    ),
                  },
                  {
                    path: "no-region",
                    Component: PoliciesNoRegion,
                    loader: policiesNoRegionLoader,
                  },
                  {
                    path: ":country/:accountId?",
                    Component: Policy,
                    loader: policyLoader,
                    action: withServer(policyClientAction, policyAction),
                    ErrorBoundary: PolicyError,
                  },
                  {
                    path: ":country/regions/:region/:accountId?",
                    Component: Policy,
                    loader: policyLoader,
                    action: withServer(policyClientAction, policyAction),
                    ErrorBoundary: PolicyError,
                  },
                ],
              },
              {
                path: "policies/set-up/:country/:accountId?",
                Component: PolicySetup,
                loader: policySetupLoader,
                shouldRevalidate: policySetupShouldRevalidate,
              },
              {
                path: "policies/set-up/:country/regions/:region/:accountId?",
                Component: PolicySetup,
                loader: policySetupLoader,
                shouldRevalidate: policySetupShouldRevalidate,
              },
              {
                path: "policies/templates",
                Component: Templates,
                loader: templatesLoader,
                shouldRevalidate: templatesShouldRevalidate,
              },
              {
                path: "policies/templates/:country",
                Component: Template,
                loader: templateLoader,
              },
              {
                path: "policies/templates/:country/regions/:region",
                Component: Template,
                loader: templateLoader,
              },
              {
                path: "entitlements",
                Component: Entitlements,
                loader: entitlementsLoader,
                action: withServer(
                  entitlementsClientAction,
                  entitlementsAction,
                ),
              },
              {
                path: "entitlements/yearly-additions/:id",
                Component: YearlyAdditionHistory,
                loader: yearlyAdditionHistoryLoader,
                ErrorBoundary: YearlyAdditionHistoryError,
              },
            ],
          },
          {
            path: "policies/entitlements",
            loader: entitlementsRedirectLoader,
            Component: redirects,
          },
          {
            path: "workers",
            loader: workersRedirectLoader,
            Component: redirects,
          },
          {
            path: "workers/:id",
            loader: workerRedirectLoader,
            Component: redirects,
          },
          { path: "*", Component: NotFound, loader: notFoundLoader },
        ],
      },
    ] as Parameters<typeof createRoutesStub>[0],
    context,
  );
  render(<Stub initialEntries={[url]} />);
}

export const location = () => screen.getByTestId("location").textContent;
