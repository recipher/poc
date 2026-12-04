"use client";

import {
  focusManager,
  isServer,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";

import { ApiError } from "../lib/api";

/**
 * Retries a failed query twice, but never a refusal (4xx): a 403, 404 or
 * 409 won't change. (A 401 never fails: the page reloads instead.)
 */
function retry(failures: number, error: Error) {
  if (error instanceof ApiError && error.status < 500) return false;
  return failures < 2;
}

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry }, mutations: { retry: false } },
  });
}

// Refetches when the window regains focus as well as visibility, which is
// all TanStack Query listens to by default: clicking back into Access's frame
// from the Shell, say, changes no visibility. Stands in for the other Apps'
// `useRevalidateOnVisible` (ADR 0008).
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
 * TanStack Query for Access's pages, which get their data only from its own
 * `/api/*` (ADR 0008). Nothing is fetched on the server: a page renders its
 * loading state there and in its first render in the browser alike.
 */
export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <QueryClientProvider client={queryClient()}>{children}</QueryClientProvider>
  );
}
