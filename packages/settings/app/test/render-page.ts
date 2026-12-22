import {
  endSessionContext,
  sidContext,
  signedInAtContext,
} from "@poc/auth/react-router.server";
import type { VisibleApps } from "@poc/chrome/apps";
import { fgaContext } from "@poc/fga/react-router.server";
import { type FakeAsker, fakeAsker } from "@poc/fga/testing";
import type { NotificationsSettings } from "@poc/notifications";
import { render } from "@testing-library/react";
import { createElement } from "react";
import { createRoutesStub, RouterContextProvider } from "react-router";

import {
  createSettingsData,
  type SettingsDeps,
  settingsDataContext,
} from "../data/settings.server";
import { authenticationClient } from "../lib/authentication.server";
import ConfirmEmail, {
  action as confirmEmailAction,
  loader as confirmEmailLoader,
} from "../routes/confirm-email";
import Connections, {
  action as connectionsAction,
  loader as connectionsLoader,
} from "../routes/connections";
import Info, {
  action as infoAction,
  loader as infoLoader,
} from "../routes/info";
import Notifications from "../routes/notifications";
import Password, {
  action as passwordAction,
  loader as passwordLoader,
} from "../routes/password";
import Settings from "../routes/settings";
import { loader as indexLoader } from "../routes/settings-index";
import { db } from "./db";
import { TestRoot } from "./test-root";

/** A User for the page tests. */
export const ada = {
  id: "auth0|ada",
  name: "Ada Lovelace",
  email: "ada@example.com",
};

/** The Auth0 tenant the pages reach, for `fakeAuth0Tenant`. */
export const tenantDomain = "tenant.auth0.test";

/** Settings' sign-in client, as the pages ask Auth0. */
export const settingsClientId = "settings-client";

/**
 * What the page tests build Settings' data from by default: ada, signed in
 * as herself, on the test file's database, asking `tenantDomain`, now.
 */
export function testDeps(deps: Partial<SettingsDeps> = {}): SettingsDeps {
  return {
    user: ada,
    db,
    authentication: authenticationClient({
      domain: tenantDomain,
      clientId: settingsClientId,
    }),
    now: () => new Date(),
    impersonating: false,
    ...deps,
  };
}

/**
 * A request's context, as the auth middleware leaves it, with when the User
 * signed in (unknown by default) and what ends their Session (nothing, by
 * default), and then the root middleware, for `deps`, asking FGA through
 * `fga` (a `fakeAsker` granting nothing, by default).
 */
export function requestContext(
  deps: Partial<SettingsDeps> = {},
  {
    signedInAt,
    endSession = async () => {},
    sid = null,
    fga = fakeAsker(),
  }: {
    signedInAt?: Date;
    endSession?: () => Promise<void>;
    sid?: string | null;
    fga?: FakeAsker;
  } = {},
) {
  const context = new RouterContextProvider();
  context.set(fgaContext, fga);
  context.set(signedInAtContext, signedInAt);
  context.set(sidContext, sid);
  context.set(endSessionContext, endSession);
  context.set(settingsDataContext, createSettingsData(testDeps(deps)));
  return context;
}

/**
 * What the root loader gives the pages beside the User: the gated Apps
 * they see, `visibleApps` (Worker and Account by default, as an Account
 * Owner sees), the settings that open their Notifications (none by
 * default, as on a stage without Novu), whether the stage sends email
 * (true by default), the Shell's origin (none by default, as in
 * Isolation), and Auth0's sign-out (none by default). And what the auth
 * middleware does: when the User signed in (unknown by default), and what
 * ends their Session (nothing, by default).
 */
export type RootData = {
  visibleApps?: VisibleApps;
  notifications?: NotificationsSettings;
  sendsEmail?: boolean;
  shellOrigin?: string;
  signOutUrl?: string;
  signedInAt?: Date;
  endSession?: () => Promise<void>;
  /** The Session's `sid`: none by default. */
  sid?: string;
};

/**
 * A route that only redirects. React Router renders a route before its
 * loader runs, and warns of an empty page at one without a Component.
 */
const redirects = () => null;

/**
 * Settings' pages at `url`, as `app/routes.ts` lays them out, under
 * `TestRoot`, with the data factory built from `testDeps(deps)` in the
 * router context, and the root loader's data from `root`.
 * `screen.getByTestId("at")` holds the page's path. Add a route here as
 * `routes.ts` gains one.
 */
export function renderPage(
  url: string,
  deps: Partial<SettingsDeps> = {},
  {
    visibleApps = ["worker", "account"],
    notifications,
    sendsEmail = true,
    shellOrigin,
    signOutUrl,
    signedInAt,
    endSession,
    sid,
  }: RootData = {},
) {
  const user = deps.user ?? ada;
  const Stub = createRoutesStub(
    [
      {
        HydrateFallback: () => null,
        id: "root",
        loader: () => ({
          user,
          visibleApps,
          notifications,
          sendsEmail,
          shellOrigin,
          signOutUrl,
        }),
        Component: TestRoot,
        children: [
          {
            Component: Settings,
            children: [
              { index: true, loader: indexLoader, Component: redirects },
              {
                path: "info",
                Component: Info,
                loader: infoLoader,
                action: infoAction,
              },
              {
                path: "info/confirm-email",
                Component: ConfirmEmail,
                loader: confirmEmailLoader,
                action: confirmEmailAction,
              },
              {
                path: "password",
                Component: Password,
                loader: passwordLoader,
                action: passwordAction,
              },
              { path: "notifications", Component: Notifications },
              {
                path: "connections",
                Component: Connections,
                loader: connectionsLoader,
                action: connectionsAction,
              },
            ],
          },
        ],
      },
    ] as Parameters<typeof createRoutesStub>[0],
    requestContext({ ...deps, user }, { signedInAt, endSession, sid }),
  );
  return render(createElement(Stub, { initialEntries: [url] }));
}
