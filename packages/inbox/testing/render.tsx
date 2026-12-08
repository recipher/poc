import type { NotificationsSettings } from "@poc/notifications";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";

import { InboxSetup } from "../app/components/inbox-setup";

/** The settings a server would hand the browser, for a fake client to stand behind. */
export const settings: NotificationsSettings = {
  subscriberId: "bob@example.com",
  subscriberHash: "hash",
  applicationIdentifier: "novu-app",
  apiUrl: "http://localhost:3000",
  socketUrl: "http://localhost:3002",
};

/** The Shell's origin, as `frameData` gives it in Shell mode. */
export const shellOrigin = "https://platform.example";

/** A query client of a test's own, which doesn't retry. */
export function testQueryClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
}

/**
 * Renders `ui` as the root layout gives a page to a signed-in User: with
 * Novu's `settings` (none on a stage without Novu), the Shell's origin
 * (none in Isolation) and the User's `roles` (none by default).
 */
export function renderPage(
  ui: React.ReactNode,
  setup: {
    settings?: NotificationsSettings;
    shellOrigin?: string;
    roles?: readonly string[];
  } = { settings, shellOrigin },
) {
  render(
    <InboxSetup
      settings={setup.settings}
      shellOrigin={setup.shellOrigin}
      roles={setup.roles ?? []}
    >
      <QueryClientProvider client={testQueryClient()}>{ui}</QueryClientProvider>
    </InboxSetup>,
  );
}
