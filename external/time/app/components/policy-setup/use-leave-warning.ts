import { useShellLeaveWarning } from "@poc/frame/react-router";
import { useCallback } from "react";
import { useBeforeUnload, useBlocker } from "react-router";

export interface LeaveWarning {
  /** Whether it was stopped, and waits for an answer. */
  leaving: boolean;
  leave: () => void;
  stay: () => void;
}

/** What leaving would lose, said here and by the Shell. */
export const leaveQuestion =
  "Leave without adding this Policy? What you’ve set here will be lost.";

/**
 * Stops the page being left while there's something `unsaved` to lose: by a
 * link or the browser's Back, until it's told to `leave` or `stay`; by the
 * Shell, which asks for itself; and by closing or reloading the tab, which
 * the browser asks about. Adding what it holds, which redirects, isn't
 * stopped.
 */
export function useLeaveWarning(unsaved: boolean): LeaveWarning {
  useShellLeaveWarning(unsaved, leaveQuestion);
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      currentLocation.pathname !== nextLocation.pathname && unsaved,
  );
  useBeforeUnload(
    useCallback(
      (event) => {
        if (unsaved) event.preventDefault();
      },
      [unsaved],
    ),
  );
  const leaving = blocker.state === "blocked";
  return {
    leaving,
    leave: () => blocker.proceed?.(),
    stay: () => {
      if (leaving) blocker.reset();
    },
  };
}
