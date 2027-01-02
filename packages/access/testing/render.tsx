import { Toasts } from "@poc/chrome/components/toasts";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";

import { SignedIn } from "../app/components/signed-in";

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

/** The toast showing, with `role`, in the Toaster's corner. */
export async function toast(role: "status" | "alert") {
  const toaster = await screen.findByRole("region", { name: /Notifications/ });
  return within(toaster).findByRole(role);
}
