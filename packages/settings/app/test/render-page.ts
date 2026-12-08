import { signedInAtContext } from "@poc/auth/react-router.server";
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
  roles: [],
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
 * signed in (unknown by default), and then the root middleware, for `deps`.
 */
export function requestContext(
  deps: Partial<SettingsDeps> = {},
  { signedInAt }: { signedInAt?: Date } = {},
) {
  const context = new RouterContextProvider();
  context.set(signedInAtContext, signedInAt);
  context.set(settingsDataContext, createSettingsData(testDeps(deps)));
  return context;
}

/**
 * What the root loader gives the pages beside the User: their `roles`
 * (none by default), the settings that open their Notifications (none by
 * default, as on a stage without Novu), and the Shell's origin (none by
 * default, as in Isolation). And what the auth middleware does: when the
 * User signed in (unknown by default).
 */
export type RootData = {
  roles?: string[];
  notifications?: NotificationsSettings;
  shellOrigin?: string;
  signedInAt?: Date;
};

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
  { roles = [], notifications, shellOrigin, signedInAt }: RootData = {},
) {
  const user = deps.user ?? ada;
  const Stub = createRoutesStub(
    [
      {
        id: "root",
        loader: () => ({
          user: { ...user, roles },
          notifications,
          shellOrigin,
        }),
        Component: TestRoot,
        children: [
          {
            Component: Settings,
            children: [
              { index: true, loader: indexLoader },
              {
                path: "info",
                Component: Info,
                loader: infoLoader,
                action: infoAction,
              },
              {
                path: "password",
                Component: Password,
                loader: passwordLoader,
                action: passwordAction,
              },
              { path: "notifications", Component: Notifications },
            ],
          },
        ],
      },
    ] as Parameters<typeof createRoutesStub>[0],
    requestContext({ ...deps, user }, { signedInAt }),
  );
  return render(createElement(Stub, { initialEntries: [url] }));
}
