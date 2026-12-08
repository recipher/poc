import type { NotificationsSettings } from "@poc/notifications";
import { render } from "@testing-library/react";
import { createElement } from "react";
import { createRoutesStub, RouterContextProvider } from "react-router";

import {
  createSettingsData,
  type SettingsDeps,
  settingsDataContext,
} from "../data/settings.server";
import Info, {
  action as infoAction,
  loader as infoLoader,
} from "../routes/info";
import Notifications from "../routes/notifications";
import Password from "../routes/password";
import Settings from "../routes/settings";
import { loader as indexLoader } from "../routes/settings-index";
import { TestRoot } from "./test-root";

/** A User for the page tests. */
export const ada = {
  id: "auth0|ada",
  name: "Ada Lovelace",
  email: "ada@example.com",
  roles: [],
};

/** A request's context, as the root middleware leaves it for `deps`. */
export function requestContext(deps: SettingsDeps) {
  const context = new RouterContextProvider();
  context.set(settingsDataContext, createSettingsData(deps));
  return context;
}

/**
 * What the root loader gives the pages beside the User: their `roles`
 * (none by default), and the settings that open their Notifications (none
 * by default, as on a stage without Novu).
 */
export type RootData = {
  roles?: string[];
  notifications?: NotificationsSettings;
};

/**
 * Settings' pages at `url`, as `app/routes.ts` lays them out, under
 * `TestRoot`, with the data factory built from `deps` (ada by default) in
 * the router context, and the root loader's data from `root`.
 * `screen.getByTestId("at")` holds the page's path. Add a route here as
 * `routes.ts` gains one.
 */
export function renderPage(
  url: string,
  deps: Partial<SettingsDeps> = {},
  { roles = [], notifications }: RootData = {},
) {
  const user = deps.user ?? ada;
  const Stub = createRoutesStub(
    [
      {
        id: "root",
        loader: () => ({ user: { ...user, roles }, notifications }),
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
              { path: "password", Component: Password },
              { path: "notifications", Component: Notifications },
            ],
          },
        ],
      },
    ] as Parameters<typeof createRoutesStub>[0],
    requestContext({ ...deps, user }),
  );
  return render(createElement(Stub, { initialEntries: [url] }));
}
