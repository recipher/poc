import { useEffect, useEffectEvent } from "react";
import { useRouteLoaderData } from "react-router";

import { isThemeMessage, type ThemeMessage } from "./message";
import { useReportLocation } from "./report";

/** What an app's root loader returns: see `frameLoader` in `app.server`. */
export interface FrameRootData {
  /** Undefined without a shell, or in Isolation (ADR 0006). */
  shellOrigin: string | undefined;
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

/**
 * For the App's root component and error boundary, beside
 * {@link useShellReport}: calls `onTheme` with each theme the Shell sends
 * (`poc:theme`, ADR 0007), `null` meaning the system's. Accepts it only from
 * the Shell's origin and the parent window, and does nothing without a Shell
 * origin, so it's inert in Isolation. Each App passes `@poc/chrome`'s
 * `chooseTheme`, which keeps this package from depending on that one.
 */
export function useShellTheme(onTheme: (theme: ThemeMessage["theme"]) => void) {
  const shellOrigin = useShellOrigin();
  const handle = useEffectEvent(onTheme);

  useEffect(() => {
    if (!shellOrigin) return;

    function listener(event: MessageEvent) {
      if (event.origin !== shellOrigin) return;
      if (event.source !== window.parent) return;
      if (isThemeMessage(event.data)) handle(event.data.theme);
    }

    window.addEventListener("message", listener);
    return () => window.removeEventListener("message", listener);
  }, [shellOrigin]);
}
