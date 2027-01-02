import type { VisibleApps } from "@poc/chrome/apps";
import { Toasts } from "@poc/chrome/components/toasts";
import type { NotificationsSettings } from "@poc/notifications";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";

import { InboxSetup } from "../app/components/inbox-setup";

export const settings: NotificationsSettings = {
  subscriberId: "bob@example.com",
  subscriberHash: "hash",
  applicationIdentifier: "novu-app",
  apiUrl: "http://localhost:3000",
  socketUrl: "http://localhost:3002",
};

export const shellOrigin = "https://platform.example";

export function testQueryClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
}

/**
 * Renders `ui` as the root layout gives a page to a signed-in User: with
 * Novu's `settings` (none on a stage without Novu), the Shell's origin
 * (none in Isolation) and the gated Apps the User sees, `visibleApps`
 * (Worker and Account by default, as an Account Owner sees).
 */
export function renderPage(
  ui: React.ReactNode,
  setup: {
    settings?: NotificationsSettings;
    shellOrigin?: string;
    visibleApps?: VisibleApps;
  } = { settings, shellOrigin },
) {
  render(
    <InboxSetup
      settings={setup.settings}
      shellOrigin={setup.shellOrigin}
      visibleApps={setup.visibleApps ?? ["worker", "account"]}
    >
      <QueryClientProvider client={testQueryClient()}>{ui}</QueryClientProvider>
      <Toasts />
    </InboxSetup>,
  );
}
