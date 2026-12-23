import { userContext } from "@poc/auth/react-router.server";
import { fgaContext } from "@poc/fga/react-router.server";
import type { TrackEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import type { Asker } from "@poc/fga";
import { administratorGrants, fakeAsker, type Grants } from "@poc/fga/testing";
import { render, screen } from "@testing-library/react";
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
  loader as payRunNotesLoader,
} from "../routes/pay-run-notes";
import PayRuns, { loader as payRunsLoader } from "../routes/pay-runs";
import PayRunsIndex from "../routes/pay-runs-index";
import ScheduledPayRun, {
  ErrorBoundary as ScheduledPayRunError,
  loader as scheduledPayRunLoader,
} from "../routes/scheduled-pay-run";
import Sections from "../routes/sections";
import { TestRoot, TestRootError } from "./test-root";

/** What `renderAt` and `contextOf` take. */
export interface RenderOptions {
  email?: string;
  grants?: Grants;
  unavailable?: boolean;
  asker?: Asker;
  /**
   * The database Track's data reads, a test's `testDb`: without it, Track
   * holds no Pay run.
   */
  db?: Kysely<DB>;
  /**
   * The Shell's origin, as the root loader gives it when framed: without
   * it, the page is as in Isolation, its links to other Apps disabled.
   */
  shellOrigin?: string;
}

/** Track's data holding no Pay run, for a test that gives no database. */
const noPayRuns: TrackData = {
  listPayRuns: async () => [],
  listPayGroups: async () => ({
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

/**
 * The router context Track's root middleware leaves a request, as
 * `renderAt` says of its options: for calling a loader or action directly.
 */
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

/**
 * Renders Track's pages at `url`, as `app/routes.ts` lays them out, with
 * the router context as the root middleware leaves it. `grants` are what
 * FGA grants the User, who is past the App gate: an Administrator's unless
 * given, signed in with `email`. With `unavailable`, FGA doesn't answer.
 * Track's data reads `db`, if given, and otherwise holds no Pay run.
 * `asker`, if given, answers in their place, to watch what's asked.
 */
export function renderAt(url: string, options: RenderOptions = {}) {
  const context = contextOf(options);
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
                        action: payRunMilestonesAction,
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
                        action: payRunNotesAction,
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

/** The address the page is at. */
export const location = () => screen.getByTestId("location").textContent;
