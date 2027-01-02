import { userContext } from "@poc/auth/react-router.server";
import { fgaContext } from "@poc/fga/react-router.server";
import type { TrackEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import type { Asker } from "@poc/fga";
import { administratorGrants, fakeAsker, type Grants } from "@poc/fga/testing";
import { withServer } from "@poc/ui/react-router.testing";
import { fireEvent, render, screen } from "@testing-library/react";
import type { Kysely } from "kysely";
import { createRoutesStub, RouterContextProvider } from "react-router";

import type { DB } from "../../db/types.ts";
import {
  createTrackData,
  type TrackData,
  trackDataContext,
} from "../data/track.server";

import Home, { loader as homeLoader } from "../routes/home";
import NotFound, { loader as notFoundLoader } from "../routes/not-found";
import PayGroup, {
  ErrorBoundary as PayGroupError,
  loader as payGroupLoader,
} from "../routes/pay-group";
import PayGroups, { loader as payGroupsLoader } from "../routes/pay-groups";
import PayGroupsIndex from "../routes/pay-groups-index";
import PayRun, {
  ErrorBoundary as PayRunError,
  loader as payRunLoader,
} from "../routes/pay-run";
import PayRunChanges, {
  loader as payRunChangesLoader,
} from "../routes/pay-run-changes";
import PayRunMilestones, {
  action as payRunMilestonesAction,
  clientAction as payRunMilestonesClientAction,
  loader as payRunMilestonesLoader,
} from "../routes/pay-run-milestones";
import PayRunVersion, {
  ErrorBoundary as PayRunVersionError,
  loader as payRunVersionLoader,
} from "../routes/pay-run-version";
import PayRunVersions, {
  loader as payRunVersionsLoader,
} from "../routes/pay-run-versions";
import PayRunNotes, {
  action as payRunNotesAction,
  clientAction as payRunNotesClientAction,
  loader as payRunNotesLoader,
} from "../routes/pay-run-notes";
import PayRuns, {
  loader as payRunsLoader,
  shouldRevalidate as payRunsShouldRevalidate,
} from "../routes/pay-runs";
import PayRunsIndex from "../routes/pay-runs-index";
import ScheduledPayRun, {
  ErrorBoundary as ScheduledPayRunError,
  loader as scheduledPayRunLoader,
} from "../routes/scheduled-pay-run";
import Sections from "../routes/sections";
import { groupCountsOf } from "../lib/pay-run-progress";
import { todayUtc } from "../lib/pay-runs";
import { TestRoot, TestRootError } from "./test-root";

export interface RenderOptions {
  email?: string;
  grants?: Grants;
  unavailable?: boolean;
  asker?: Asker;
  db?: Kysely<DB>;
  shellOrigin?: string;
  /** What the server does to an action in place of running it, such as fail. */
  onAction?: () => unknown;
}

const noPayRuns: TrackData = {
  listPayRuns: async () => [],
  readPayRunsProgress: async () => ({
    held: false,
    today: todayUtc(),
    payRuns: [],
    counts: groupCountsOf([]),
    groupCounts: groupCountsOf([]),
    accountPartyCount: 0,
    later: 0,
    nextPay: null,
    page: 1,
    pages: 1,
    size: 10,
    total: 0,
    accounts: [],
    operationsTeams: [],
  }),
  listPayGroups: async () => ({
    held: false,
    payGroups: [],
    accounts: [],
    legalEntities: [],
  }),
  readPayGroup: async () => undefined,
  listPayRunFilterOptions: async () => ({
    held: false,
    accounts: [],
    legalEntities: [],
    operationsTeams: [],
    payrollProviders: [],
  }),
  readPayRun: async () => undefined,
  findScheduledPayRun: async () => undefined,
  readPayRunHistory: async () => undefined,
  listPayRunNotes: async () => undefined,
  listPayRunVersions: async () => undefined,
  readPayRunVersion: async () => undefined,
  addPayRunNote: async () => ({ ok: false, failure: "notFound" }),
  moveMilestone: async () => ({ ok: false, failure: "notFound" }),
};

export function contextOf({
  grants = administratorGrants(),
  unavailable = false,
  asker = fakeAsker(grants, { unavailable }),
  email = "someone@example.com",
  db,
}: RenderOptions = {}) {
  const context = new RouterContextProvider();
  const user = { id: "auth0|user", name: "A User", email };
  context.set(fgaContext, asker);
  context.set(userContext, user);
  context.set(
    trackDataContext,
    db
      ? createTrackData(db, {
          user,
          asker,
          publisher: memoryPublisher<TrackEvent>(),
        })
      : noPayRuns,
  );
  return context;
}

export function renderAt(url: string, options: RenderOptions = {}) {
  const context = contextOf(options);
  const server = (action: unknown) =>
    options.onAction ?? (action as () => unknown);
  const Stub = createRoutesStub(
    [
      {
        HydrateFallback: () => null,
        id: "root",
        loader: () => ({ shellOrigin: options.shellOrigin }),
        Component: TestRoot,
        ErrorBoundary: TestRootError,
        children: [
          { index: true, Component: Home, loader: homeLoader },
          {
            Component: Sections,
            children: [
              {
                path: "pay-runs",
                Component: PayRuns,
                loader: payRunsLoader,
                shouldRevalidate: payRunsShouldRevalidate,
                children: [
                  { index: true, Component: PayRunsIndex },
                  {
                    path: ":payRunId",
                    Component: PayRun,
                    loader: payRunLoader,
                    ErrorBoundary: PayRunError,
                    children: [
                      {
                        index: true,
                        Component: PayRunMilestones,
                        loader: payRunMilestonesLoader,
                        action: withServer(
                          payRunMilestonesClientAction,
                          server(payRunMilestonesAction),
                        ),
                      },
                      {
                        path: "changes",
                        Component: PayRunChanges,
                        loader: payRunChangesLoader,
                      },
                      {
                        path: "notes",
                        Component: PayRunNotes,
                        loader: payRunNotesLoader,
                        action: withServer(
                          payRunNotesClientAction,
                          server(payRunNotesAction),
                        ),
                      },
                      {
                        path: "versions",
                        Component: PayRunVersions,
                        loader: payRunVersionsLoader,
                      },
                      {
                        path: "versions/:number",
                        Component: PayRunVersion,
                        loader: payRunVersionLoader,
                        ErrorBoundary: PayRunVersionError,
                      },
                    ],
                  },
                ],
              },
              {
                path: "schedules/:scheduleId",
                Component: ScheduledPayRun,
                loader: scheduledPayRunLoader,
                ErrorBoundary: ScheduledPayRunError,
              },
              {
                path: "pay-groups",
                Component: PayGroups,
                loader: payGroupsLoader,
                children: [
                  { index: true, Component: PayGroupsIndex },
                  {
                    path: ":payGroupId",
                    Component: PayGroup,
                    loader: payGroupLoader,
                    ErrorBoundary: PayGroupError,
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
  render(<Stub initialEntries={[url]} />);
}

/** As the browser's own button does. */
export const goBack = () => fireEvent.click(screen.getByTestId("back"));

export const location = () => screen.getByTestId("location").textContent;
