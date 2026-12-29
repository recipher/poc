import { useCallback } from "react";
import { useBeforeUnload, useBlocker } from "react-router";

/**
 * Stops the page being left while `unsaved` says there's something to lose:
 * by a link or the browser's Back, until it's told to `leave` or `stay`, and
 * by closing or reloading the tab, which the browser asks about. Adding what
 * it holds, which redirects, isn't stopped.
 */
export function useLeaveWarning(unsaved: () => boolean) {
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      currentLocation.pathname !== nextLocation.pathname && unsaved(),
  );
  useBeforeUnload(
    useCallback(
      (event) => {
        if (unsaved()) event.preventDefault();
      },
      [unsaved],
    ),
  );
  const leaving = blocker.state === "blocked";
  return {
    /** Whether leaving was stopped, and waits for an answer. */
    leaving,
    leave: () => blocker.proceed?.(),
    stay: () => {
      if (leaving) blocker.reset();
    },
  };
}
