import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";

import { SignedIn } from "../app/components/signed-in";
import { Toasts } from "../app/components/toasts";

/** A query client of a test's own, which doesn't retry. */
export function testQueryClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
}

/** The Shell's origin pages are given in tests. */
export const testShellOrigin = "https://shell.test";

/**
 * Renders `ui` as the root layout gives a page to an Administrator, beside
 * its Toaster, signed in as `signedInId`, framed by the Shell at
 * `testShellOrigin`, with `queryClient` (a fresh one unless given). Gives
 * back the client, to look at what's cached.
 */
export function renderPage(
  ui: React.ReactNode,
  {
    signedInId = "auth0|admin",
    queryClient = testQueryClient(),
  }: { signedInId?: string; queryClient?: QueryClient } = {},
) {
  render(
    <SignedIn id={signedInId} shellOrigin={testShellOrigin}>
      <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>
      <Toasts />
    </SignedIn>,
  );
  return queryClient;
}
