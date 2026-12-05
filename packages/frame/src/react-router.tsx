import { useLocation, useRouteLoaderData } from "react-router";

import * as core from "./core/app";
import type { FrameRootData } from "./core/frame.server";
import { ShellLink as CoreShellLink, type ShellLinkProps } from "./core/link";
import type { ThemeMessage } from "./message";

export type { FrameRootData } from "./core/frame.server";

function useFrameRootData() {
  return useRouteLoaderData<FrameRootData>("root");
}

function useShellOrigin() {
  return useFrameRootData()?.shellOrigin;
}

/**
 * For the App's `<head>`, straight after its meta tags: the client-side
 * fallback that turns a top-level load into the Bridge. Renders the script
 * the root loader built (`frameLoader`), so the server and the browser render
 * the same string. Renders nothing without a Shell.
 */
export function BridgeFallback() {
  const script = useFrameRootData()?.bridgeFallback;
  if (!script) return null;

  return <script dangerouslySetInnerHTML={{ __html: script }} />;
}

/**
 * For the App's root component and error boundary: tells the Shell where the
 * App is after every navigation. The root loader has usually still run when
 * the error boundary shows, e.g. for a 404, so the Shell can follow it there.
 */
export function useShellReport() {
  core.useShellReport(useShellOrigin(), useLocation());
}

/**
 * For the App's root component and error boundary, beside
 * {@link useShellReport}: calls `onTheme` with each theme the Shell sends
 * (`poc:theme`, ADR 0007), `null` meaning the system's. Inert without a Shell
 * origin, so in Isolation. Each App passes `@poc/chrome`'s `chooseTheme`.
 */
export function useShellTheme(onTheme: (theme: ThemeMessage["theme"]) => void) {
  core.useShellTheme(useShellOrigin(), onTheme);
}

/**
 * A link to `to`, a Location in the App at `app`, at its Shell URL on the
 * root loader's Shell origin. While framed, a plain click asks the Shell to
 * show it without reloading (`poc:navigate`); every other click follows the
 * link. Disabled without a Shell origin, so in Isolation. Needs the root's
 * {@link useShellReport}, which hears whether the Shell carries out
 * Navigation requests.
 */
export function ShellLink(props: Omit<ShellLinkProps, "shellOrigin">) {
  return <CoreShellLink shellOrigin={useShellOrigin()} {...props} />;
}
