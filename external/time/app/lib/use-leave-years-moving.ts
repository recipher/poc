import { useEffect } from "react";
import { useFetcher } from "react-router";

import {
  type LeaveYear,
  leaveYearTyped,
  sameLeaveYearStart,
  sentLeaveYear,
  type TypedLeaveYear,
} from "./leave-year-setting.ts";
import type { PolicyFormResult } from "./policy-forms.ts";

/** How many Workers' Leave years a new start would move, as far as it's known. */
export interface LeaveYearsMoving {
  /** Whether they're still being counted: saving waits, so that it's seen first. */
  counting: boolean;
  /** How many, or nothing for none, no new start, or a count that failed. */
  workers?: number | undefined;
}

/**
 * Counts how many Workers' Leave years saving `typed` would move. The Policy
 * page's action counts them afresh for each start chosen
 * (`preview-leave-year`), writing nothing, and it's asked only where that
 * isn't `now`, when they start already. Nothing's asked without either.
 */
export function useLeaveYearsMoving({
  now,
  typed,
  action,
}: {
  now: LeaveYear | undefined;
  /** What's chosen, as the form's fields hold it. */
  typed: TypedLeaveYear | undefined;
  /** Where to ask, for a Policy set up in one go: the page's own unless given. */
  action?: string | undefined;
}): LeaveYearsMoving {
  const { submit, state, data } = useFetcher<PolicyFormResult>();
  // Nothing for a day that isn't one: saving says what's wrong with it.
  const chosen = typed && leaveYearTyped(typed);
  const asked =
    now !== undefined &&
    chosen !== undefined &&
    !sameLeaveYearStart(chosen, now);
  // By what it says, as `typed` is another object each time it's drawn.
  const fields = JSON.stringify(typed ? sentLeaveYear(typed) : {});
  useEffect(() => {
    if (!asked) return;
    void submit(
      {
        intent: "preview-leave-year",
        ...(JSON.parse(fields) as Record<string, string>),
      },
      { method: "post", ...(action && { action }) },
    );
  }, [asked, submit, fields, action]);
  if (!asked) return { counting: false };
  // Before it's first asked too, as that's only once this has been drawn.
  if (state !== "idle" || !data) return { counting: true };
  return {
    counting: false,
    workers: "ok" in data ? data.moving : undefined,
  };
}
