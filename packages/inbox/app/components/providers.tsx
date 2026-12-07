"use client";

import {
  focusManager,
  isServer,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: 2 }, mutations: { retry: false } },
  });
}

// Refetches when the window regains focus as well as visibility, as Access
// does: clicking back into the Inbox's frame from the Shell changes no
// visibility.
if (!isServer) {
  focusManager.setEventListener((handleFocus) => {
    const changed = () => handleFocus();
    window.addEventListener("visibilitychange", changed);
    window.addEventListener("focus", changed);
    return () => {
      window.removeEventListener("visibilitychange", changed);
      window.removeEventListener("focus", changed);
    };
  });
}

let browserQueryClient: QueryClient | undefined;

/** One client in the browser; a fresh one for each server render. */
function queryClient() {
  if (isServer) return makeQueryClient();
  return (browserQueryClient ??= makeQueryClient());
}

/**
 * TanStack Query for the Inbox's pages, which read Notifications from Novu
 * in the browser through `@poc/notifications`. Nothing is fetched on the
 * server.
 */
export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <QueryClientProvider client={queryClient()}>{children}</QueryClientProvider>
  );
}
