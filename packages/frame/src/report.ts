import { useEffect, useEffectEvent } from "react";
import { useLocation } from "react-router";

import { isReportRequest, locationMessage } from "./message";

/**
 * For a framed app: after every navigation, and whenever the shell asks, tell
 * the shell at `platformOrigin` where the app is. Does nothing at the top
 * level or without a shell origin, and the browser drops the message if the
 * parent isn't that origin.
 */
export function useReportLocation(platformOrigin: string | undefined) {
  const location = useLocation();

  const report = useEffectEvent(() => {
    if (!platformOrigin || window.parent === window) return;
    window.parent.postMessage(
      locationMessage(location, document.title),
      platformOrigin,
    );
  });

  useEffect(() => {
    report();
  }, [location]);

  useEffect(() => {
    if (!platformOrigin) return;

    function listener(event: MessageEvent) {
      if (event.origin !== platformOrigin) return;
      if (event.source !== window.parent) return;
      if (isReportRequest(event.data)) report();
    }

    window.addEventListener("message", listener);
    return () => window.removeEventListener("message", listener);
  }, [platformOrigin]);
}
