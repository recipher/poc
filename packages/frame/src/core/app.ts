import { useEffect, useEffectEvent } from "react";

import {
  isReportRequest,
  isThemeMessage,
  leaveWarningMessage,
  locationMessage,
  type ThemeMessage,
} from "../message";

/**
 * Where the App is, from whichever router it uses. `key`, where the router
 * has one, tells two navigations to the same URL apart.
 */
export interface Location {
  pathname: string;
  search: string;
  hash: string;
  key?: string;
}

export function useShellMessage<T>(
  shellOrigin: string | undefined,
  accept: (data: unknown) => data is T,
  onMessage: (message: T) => void,
) {
  const handle = useEffectEvent(onMessage);

  useEffect(() => {
    if (!shellOrigin) return;

    function listener(event: MessageEvent) {
      if (event.origin !== shellOrigin) return;
      if (event.source !== window.parent) return;
      if (accept(event.data)) handle(event.data);
    }

    window.addEventListener("message", listener);
    return () => window.removeEventListener("message", listener);
  }, [shellOrigin, accept]);
}

function useReport(
  shellOrigin: string | undefined,
  read: () => Omit<Location, "key">,
  changed: unknown[],
) {
  const report = useEffectEvent(() => {
    if (!shellOrigin || window.parent === window) return;
    window.parent.postMessage(
      locationMessage(read(), document.title),
      shellOrigin,
    );
  });

  useEffect(() => {
    report();
    // Reports when what the caller says has changed, and only then.
  }, changed);

  useShellMessage(shellOrigin, isReportRequest, (request) => {
    navigates = request.navigate === true;
    report();
  });
}

/**
 * Whether the Shell last said it carries out Navigation requests, on its
 * report request. Kept for the whole page, since the Shell says so once per
 * frame, and a link can mount long after: the root's Location report, which
 * is always mounted, hears it. A Shell from before Navigation requests never
 * says so.
 */
let navigates = false;

export function shellNavigates(): boolean {
  return navigates;
}

export function useShellReport(
  shellOrigin: string | undefined,
  location: Location,
) {
  const { pathname, search, hash, key } = location;
  useReport(shellOrigin, () => ({ pathname, search, hash }), [
    pathname,
    search,
    hash,
    key,
  ]);
}

/**
 * {@link useShellReport} for a router that doesn't know the whole Location
 * as it renders, such as Next's, which has no fragment and updates the
 * browser's address only after rendering: each report reads the Location
 * from the browser as it's sent, once anything in `changed` (what the router
 * does know, and the fragment) has changed.
 */
export function useBrowserLocationReport(
  shellOrigin: string | undefined,
  changed: unknown[],
) {
  useReport(shellOrigin, () => window.location, changed);
}

/**
 * For an App, beside {@link useShellReport}: calls `onTheme` with each theme
 * the Shell at `shellOrigin` sends (`poc:theme`, ADR 0007), `null` meaning
 * the system's. Accepts it only from the Shell's origin and the parent
 * window, and does nothing without a Shell origin, so it's inert in
 * Isolation. Each App passes `@poc/chrome`'s `chooseTheme`, which keeps this
 * package from depending on that one.
 */
export function useShellTheme(
  shellOrigin: string | undefined,
  onTheme: (theme: ThemeMessage["theme"]) => void,
) {
  useShellMessage(shellOrigin, isThemeMessage, (message) =>
    onTheme(message.theme),
  );
}

/**
 * For an App: while `active`, has the Shell at `shellOrigin` ask the User
 * before it leaves the App or resets it, showing `message`, plain text saying
 * what would be lost, or words of its own without one. Cleared once it's no
 * longer active, on unmount, and as the App's page goes, which unmounts
 * nothing. Does nothing at the top level or without a Shell origin. The Shell
 * keeps only the last thing it was told, so use it once in a page.
 *
 * It covers only what the Shell does: the App still handles its own
 * navigation, and `beforeunload` for the tab closing.
 */
export function useShellLeaveWarning(
  shellOrigin: string | undefined,
  active: boolean,
  message?: string,
) {
  const send = useEffectEvent((warns: boolean) => {
    if (!shellOrigin || window.parent === window) return;
    window.parent.postMessage(
      warns ? leaveWarningMessage(true, message) : leaveWarningMessage(false),
      shellOrigin,
    );
  });

  useEffect(() => {
    if (!active) return;
    const warn = () => send(true);
    const clear = () => send(false);
    warn();
    window.addEventListener("pagehide", clear);
    // Back from the browser's back/forward cache, as it was left.
    window.addEventListener("pageshow", warn);
    return () => {
      window.removeEventListener("pagehide", clear);
      window.removeEventListener("pageshow", warn);
      clear();
    };
  }, [shellOrigin, active, message]);

  // The Shell may not have been listening when it was first said.
  useShellMessage(shellOrigin, isReportRequest, () => {
    if (active) send(true);
  });
}
