import { useEffect, useEffectEvent } from "react";

import {
  isReportRequest,
  isThemeMessage,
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

/**
 * For an App: calls `onMessage` for each message `accept` lets through from
 * the Shell at `shellOrigin`: only from that origin, and only from
 * `window.parent`. Listens to nothing without a Shell origin. Every message
 * an App takes from the Shell goes through this guard.
 */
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

/**
 * For a framed App: after every navigation to `location`, and whenever the
 * Shell asks, tells the Shell at `shellOrigin` where the App is (a Location
 * report). Does nothing at the top level or without a Shell origin, and the
 * browser drops the message if the parent isn't that origin.
 */
export function useShellReport(
  shellOrigin: string | undefined,
  location: Location,
) {
  const { pathname, search, hash, key } = location;

  const report = useEffectEvent(() => {
    if (!shellOrigin || window.parent === window) return;
    window.parent.postMessage(
      locationMessage({ pathname, search, hash }, document.title),
      shellOrigin,
    );
  });

  useEffect(() => {
    report();
  }, [pathname, search, hash, key]);

  useShellMessage(shellOrigin, isReportRequest, () => report());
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
