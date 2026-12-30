import {
  isRouteErrorResponse,
  useLocation,
  useRouteError,
  useRouteLoaderData,
} from "react-router";

import * as core from "./core/app";
import type { FrameRootData } from "./core/frame.server";
import { ShellLink as CoreShellLink, type ShellLinkProps } from "./core/link";
import type { ThemeMessage } from "./message";

export type { FrameRootData } from "./core/frame.server";

/**
 * The root's data, for its `Layout`, component and error boundary: its
 * loader's, or, when a root middleware refused the request before any
 * loader ran (as `@poc/fga`'s App gate does), the data that refusal carries,
 * which is what the loader would have given. Undefined if neither has it,
 * e.g. when the root loader itself failed. `T` is as `useRouteLoaderData`'s:
 * the data, or `typeof loader`.
 */
export function useRootData<T>(): ReturnType<typeof useRouteLoaderData<T>> {
  const loaderData = useRouteLoaderData<T>("root");
  const error = useRouteError();
  if (loaderData !== undefined) return loaderData;
  return isRouteErrorResponse(error) &&
    typeof error.data === "object" &&
    error.data !== null
    ? (error.data as ReturnType<typeof useRouteLoaderData<T>>)
    : undefined;
}

function useFrameRootData() {
  return useRootData<FrameRootData>();
}

function useShellOrigin() {
  return useFrameRootData()?.shellOrigin;
}

export function BridgeFallback() {
  const script = useFrameRootData()?.bridgeFallback;
  if (!script) return null;

  return <script dangerouslySetInnerHTML={{ __html: script }} />;
}

export function useShellReport() {
  core.useShellReport(useShellOrigin(), useLocation());
}

export function useShellTheme(onTheme: (theme: ThemeMessage["theme"]) => void) {
  core.useShellTheme(useShellOrigin(), onTheme);
}

export function useShellLeaveWarning(active: boolean, message?: string) {
  core.useShellLeaveWarning(useShellOrigin(), active, message);
}

export function ShellLink(props: Omit<ShellLinkProps, "shellOrigin">) {
  return <CoreShellLink shellOrigin={useShellOrigin()} {...props} />;
}
