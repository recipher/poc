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

export const ada = {
  id: "auth0|ada",
  name: "Ada Lovelace",
  email: "ada@example.com",
};

export const tenantDomain = "tenant.auth0.test";

export const settingsClientId = "settings-client";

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

export type RootData = {
  visibleApps?: VisibleApps;
  decidesRequests?: boolean;
  notifications?: NotificationsSettings;
  sendsEmail?: boolean;
  shellOrigin?: string;
  signOutUrl?: string;
  signedInAt?: Date;
  endSession?: () => Promise<void>;
  sid?: string;
};

/**
 * A route that only redirects. React Router renders a route before its
 * loader runs, and warns of an empty page at one without a Component.
 */
const redirects = () => null;

export function renderPage(
  url: string,
  deps: Partial<SettingsDeps> = {},
  {
    visibleApps = ["worker", "account"],
    decidesRequests = false,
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
          decidesRequests,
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
