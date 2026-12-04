import { useRouteLoaderData } from "react-router";

import { useReportLocation } from "./report";

/** What an app's root loader returns: see `frameLoader` in `app.server`. */
export interface FrameRootData {
  shellOrigin: string | undefined;
  /** Whether the app runs in Isolation, with no shell (ADR 0006). */
  isolated: boolean;
  /** {@link BridgeFallback}'s script, when there's a shell. */
  bridgeFallback?: string;
}

function useFrameRootData() {
  return useRouteLoaderData<FrameRootData>("root");
}

function useShellOrigin() {
  return useFrameRootData()?.shellOrigin;
}

/**
 * For the app's `<head>`, straight after its meta tags: the client-side
 * fallback that turns a top-level load into the bridge. Renders the script
 * the root loader built (`frameLoader`), so the server and the browser render
 * the same string. Renders nothing without a shell.
 */
export function BridgeFallback() {
  const script = useFrameRootData()?.bridgeFallback;
  if (!script) return null;

  return <script dangerouslySetInnerHTML={{ __html: script }} />;
}

/**
 * For the app's root component and error boundary: tells the shell where the
 * app is after every navigation. The root loader has usually still run when
 * the error boundary shows, e.g. for a 404, so the shell can follow it there.
 */
export function useShellReport() {
  useReportLocation(useShellOrigin());
}
