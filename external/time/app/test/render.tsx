import { userContext } from "@poc/auth/react-router.server";
import { fgaContext } from "@poc/fga/react-router.server";
import type { Asker } from "@poc/fga";
import { administratorGrants, fakeAsker, type Grants } from "@poc/fga/testing";
import { render, screen } from "@testing-library/react";
import { createRoutesStub, RouterContextProvider } from "react-router";

import {
  entitlementsDataContext,
  type EntitlementsData,
} from "../data/entitlements.server";
import { policiesDataContext } from "../data/policies.server";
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
import { todayContext } from "../lib/today.server";
import Home, { loader as homeLoader } from "../routes/home";
import MyTime, {
  action as myTimeAction,
  loader as myTimeLoader,
} from "../routes/my-time";
import MyWorkingPattern, {
  loader as myWorkingPatternLoader,
} from "../routes/my-working-pattern";
import MyTimesheet, {
  action as myTimesheetAction,
  loader as myTimesheetLoader,
} from "../routes/my-timesheet";
import NotFound, { loader as notFoundLoader } from "../routes/not-found";
import { loader as entitlementsRedirectLoader } from "../routes/entitlements-redirect";
import DefaultPolicy, {
  action as defaultPolicyAction,
  loader as defaultPolicyLoader,
} from "../routes/policies-default";
import Entitlements, {
  action as entitlementsAction,
  loader as entitlementsLoader,
} from "../routes/entitlements";
import PoliciesIndex from "../routes/policies-index";
import PoliciesList, {
  loader as policiesListLoader,
} from "../routes/policies-list";
import PoliciesNoRegion, {
  loader as policiesNoRegionLoader,
} from "../routes/policies-no-region";
import Policy, {
  action as policyAction,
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
import Team, { loader as teamLoader } from "../routes/team";
import TeamIndex from "../routes/team-index";
import TeamWorker, { loader as teamWorkerLoader } from "../routes/team-worker";
import TeamWorkerTimeOff, {
  action as teamWorkerTimeOffAction,
  loader as teamWorkerTimeOffLoader,
} from "../routes/team-worker-time-off";
import TeamWorkerTimesheet, {
  action as teamWorkerTimesheetAction,
  loader as teamWorkerTimesheetLoader,
} from "../routes/team-worker-timesheet";
import TeamWorkerWorkingPattern, {
  action as teamWorkerWorkingPatternAction,
  loader as teamWorkerWorkingPatternLoader,
} from "../routes/team-worker-working-pattern";
import { loader as workerRedirectLoader } from "../routes/worker-redirect";
import { loader as workersRedirectLoader } from "../routes/workers-redirect";
import { TestRoot, TestRootError } from "./test-root";

/** What `renderAt` and `contextOf` take besides Time's data. */
export interface RenderOptions {
  email?: string;
  today?: string;
  policies?: PoliciesData;
  timeOff?: TimeOffData;
  timesheet?: TimesheetData;
  entitlements?: EntitlementsData;
  workingPatterns?: WorkingPatternsData;
  grants?: Grants;
  unavailable?: boolean;
  asker?: Asker;
  shellOrigin?: string;
}

/**
 * Timesheets for a test that gives none: every Worker's is Off with nothing
 * recorded, so none is shown, and nothing may be saved.
 */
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

/**
 * The router context Time's root middleware leaves a request, with `data`,
 * as `renderAt` says of its options: for calling a loader or action
 * directly.
 */
export function contextOf(
  data: TimeData,
  {
    grants = administratorGrants(),
    unavailable = false,
    asker = fakeAsker(grants, { unavailable }),
    email = "someone@example.com",
    policies,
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

/**
 * Renders Time's pages at `url`, as `app/routes.ts` lays them out, with
 * `data` in the router context as the root middleware leaves it. `grants`
 * are what FGA grants the User, who is past the App gate: an
 * Administrator's unless given, signed in with `email`. With `unavailable`, FGA doesn't answer.
 * `asker`, if given, answers in their place, to watch what's asked.
 * `shellOrigin`, if given, is the Shell's origin, as the root loader gives
 * it when framed; without it, the page is as in Isolation. `policies` are
 * Time's Types and Policies, as the User writes them: none unless given.
 * `timeOff` is Time off, as the User writes it: none unless given.
 * `timesheet` is Timesheets, as the User saves them: every one Off and
 * empty unless given.
 * `entitlements` is the Entitlements Section's, as the User adjusts them: none
 * unless given. `workingPatterns` is Working patterns, as the User
 * changes them: none unless given. `today`
 * is the day the request is on.
 */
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
                action: myTimeAction,
              },
              {
                path: "my-timesheet",
                Component: MyTimesheet,
                loader: myTimesheetLoader,
                action: myTimesheetAction,
              },
              {
                path: "team",
                Component: Team,
                loader: teamLoader,
                children: [
                  { index: true, Component: TeamIndex },
                  {
                    path: ":workerId",
                    Component: TeamWorker,
                    loader: teamWorkerLoader,
                    children: [
                      {
                        path: "time-off/:year?",
                        Component: TeamWorkerTimeOff,
                        loader: teamWorkerTimeOffLoader,
                        action: teamWorkerTimeOffAction,
                      },
                      {
                        path: "timesheet",
                        Component: TeamWorkerTimesheet,
                        loader: teamWorkerTimesheetLoader,
                        action: teamWorkerTimesheetAction,
                      },
                      {
                        path: "working-pattern",
                        Component: TeamWorkerWorkingPattern,
                        loader: teamWorkerWorkingPatternLoader,
                        action: teamWorkerWorkingPatternAction,
                      },
                      {
                        path: ":year?",
                        Component: TeamWorkerTimeOff,
                        loader: teamWorkerTimeOffLoader,
                        action: teamWorkerTimeOffAction,
                      },
                    ],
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
                    action: defaultPolicyAction,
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
                    action: policyAction,
                  },
                  {
                    path: ":country/regions/:region/:accountId?",
                    Component: Policy,
                    loader: policyLoader,
                    action: policyAction,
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
                action: entitlementsAction,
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

/** The address the page is at. */
export const location = () => screen.getByTestId("location").textContent;
