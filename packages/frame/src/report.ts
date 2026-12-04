import { useEffect, useEffectEvent } from "react";
import { useLocation } from "react-router";

import { isReportRequest, locationMessage } from "./message";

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
 * For a framed app: after every navigation, and whenever the shell asks, tell
 * the shell at `shellOrigin` where the app is. Does nothing at the top
 * level or without a shell origin, and the browser drops the message if the
 * parent isn't that origin.
 */
export function useReportLocation(shellOrigin: string | undefined) {
  const location = useLocation();

  const report = useEffectEvent(() => {
    if (!shellOrigin || window.parent === window) return;
    window.parent.postMessage(
      locationMessage(location, document.title),
      shellOrigin,
    );
  });

  useEffect(() => {
    report();
  }, [location]);

  useShellMessage(shellOrigin, isReportRequest, () => report());
}
