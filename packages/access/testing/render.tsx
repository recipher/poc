import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";

import { SignedIn } from "../app/components/signed-in";
import { Toasts } from "../app/components/toasts";

export function testQueryClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
}

export const testShellOrigin = "https://shell.test";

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
