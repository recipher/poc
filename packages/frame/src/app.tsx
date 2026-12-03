import { useRouteLoaderData } from "react-router";

import { bridgeFallbackScript } from "./bridge";
import { useReportLocation } from "./report";

/** What an app's root loader returns: see `frameLoader` in `app.server`. */
export interface FrameRootData {
  shellOrigin: string | undefined;
  signOutUrl?: string;
}

function useFrameRootData() {
  return useRouteLoaderData<FrameRootData>("root");
}

function useShellOrigin() {
  return useFrameRootData()?.shellOrigin;
}

/**
 * For the app's `<head>`, straight after its meta tags: the client-side
 * fallback that turns a top-level load into the bridge. Renders nothing
 * without a shell.
 */
export function BridgeFallback({ slug }: { slug: string }) {
  const { shellOrigin, signOutUrl } = useFrameRootData() ?? {};
  if (!shellOrigin) return null;

  return (
    <script
      dangerouslySetInnerHTML={{
        __html: bridgeFallbackScript({ shellOrigin, slug, signOutUrl }),
      }}
    />
  );
}

/**
 * For the app's root component and error boundary: tells the shell where the
 * app is after every navigation. The root loader has usually still run when
 * the error boundary shows, e.g. for a 404, so the shell can follow it there.
 */
export function useShellReport() {
  useReportLocation(useShellOrigin());
}
