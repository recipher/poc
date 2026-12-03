import { useEffect } from "react";
import { useLocation } from "react-router";

import { locationMessage } from "./message";

/**
 * For a framed app: after every navigation, tell the shell at `platformOrigin`
 * where the app is. Does nothing at the top level or without a shell origin,
 * and the browser drops the message if the parent isn't that origin.
 */
export function useReportLocation(platformOrigin: string | undefined) {
  const location = useLocation();

  useEffect(() => {
    if (!platformOrigin || window.parent === window) return;
    window.parent.postMessage(
      locationMessage(location, document.title),
      platformOrigin,
    );
  }, [location, platformOrigin]);
}
