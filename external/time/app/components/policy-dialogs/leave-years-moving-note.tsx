import { useEffect } from "react";
import { useFetcher } from "react-router";

import {
  leaveYearTyped,
  sameLeaveYearStart,
  sentLeaveYear,
  type TypedLeaveYear,
} from "../../lib/leave-year-setting";
import type { LeaveYear } from "../../lib/policies";
import type { PolicyFormResult } from "../../lib/policy-forms";

/**
 * How many Workers' Leave years saving `typed` would move, and what happens
 * to them (ADR 0106): a note, never a refusal, with no figures for each. The
 * Policy page's action counts them afresh for each start chosen
 * (`preview-leave-year`), writing nothing, and it's asked only where that
 * isn't `now`, when they start already.
 */
export function LeaveYearsMovingNote({
  now,
  typed,
  action,
}: {
  now: LeaveYear;
  /** What's chosen, as the form's fields hold it. */
  typed: TypedLeaveYear;
  /** Where to ask, for a Policy set up in one go: the page's own unless given. */
  action?: string | undefined;
}) {
  const { submit, state, data } = useFetcher<PolicyFormResult>();
  // Nothing for a day that isn't one: saving says what's wrong with it.
  const chosen = leaveYearTyped(typed);
  const asked = chosen !== undefined && !sameLeaveYearStart(chosen, now);
  // By what it says, as `typed` is another object each time it's drawn.
  const fields = JSON.stringify(sentLeaveYear(typed));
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
  if (!asked) return null;
  if (state !== "idle") {
    return (
      <p className="text-xs text-muted-foreground">
        Counting the Workers this moves…
      </p>
    );
  }
  const moving = data && "ok" in data ? data.moving : undefined;
  if (!moving) return null;
  return (
    <p
      role="note"
      className="rounded-md border border-amber-300 bg-amber-50 p-3 text-xs dark:bg-amber-950/30"
    >
      This moves the Leave years of{" "}
      {moving === 1 ? "1 Worker" : `${moving} Workers`}. Leave years that have
      ended stay as they are. The time between the last of those and the new
      start gives a share of the Allowance, and anything left of it carries
      over.
    </p>
  );
}
