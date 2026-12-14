import { data, type RouterContextProvider } from "react-router";

import type { PolicyFormResult } from "../lib/policy-forms";
import { requireAdministratorToWrite } from "../lib/sections.server";
import { todayContext } from "../lib/today.server";
import { entitlementsDataContext } from "./entitlements.server";
import { formValues } from "./policy-actions.server";

/** What the Adjustment dialog says of each field it refuses. */
export const adjustmentMessages = {
  days: "Days in halves, added or taken away, never 0",
  reason: "Say why: the Worker reads it",
  workerNotFound: "That Worker isn’t there any more",
  typeNotCounted: "That Type no longer counts against their Entitlement",
  yearClosed:
    "That Leave year has ended and its Carry-over is fixed: it takes no Adjustments",
} as const;

/** Signed days in halves, never 0, as typed, or nothing. */
function daysOf(value: string | undefined) {
  if (value === undefined || value.trim() === "") return undefined;
  const days = Number(value);
  return Number.isFinite(days) && days !== 0 && Number.isInteger(days * 2)
    ? days
    : undefined;
}

/**
 * Makes the Adjustment the Entitlements tab's dialog sends, for an
 * Administrator alone, asked afresh: answered as the Policy pages' forms
 * are, with each wrong field's error, keeping the dialog open.
 */
export async function adjustmentAction(
  request: Request,
  context: Readonly<RouterContextProvider>,
) {
  await requireAdministratorToWrite(context);
  const values = await formValues(request);
  const { intent = "", workerId, typeId, leaveYear, reason = "" } = values;
  if (
    intent !== "add-adjustment" ||
    !workerId ||
    !typeId ||
    (leaveYear !== "this" && leaveYear !== "next")
  ) {
    throw data(null, { status: 400 });
  }
  const refused = (errors: Partial<Record<string, string>>) =>
    data({ intent, errors, values } satisfies PolicyFormResult, {
      status: 400,
    });
  const days = daysOf(values.days);
  const errors: Partial<Record<string, string>> = {};
  if (days === undefined) errors.days = adjustmentMessages.days;
  if (reason.trim() === "") errors.reason = adjustmentMessages.reason;
  if (days === undefined || errors.reason) return refused(errors);

  const made = await context
    .get(entitlementsDataContext)
    .addAdjustment(
      { workerId, typeId, days, reason, leaveYear },
      context.get(todayContext),
    );
  if (made.ok) return { intent, ok: true } satisfies PolicyFormResult;
  if (made.failure === "notHalves") {
    return refused({ days: adjustmentMessages.days });
  }
  if (made.failure === "noReason") {
    return refused({ reason: adjustmentMessages.reason });
  }
  return refused({ form: adjustmentMessages[made.failure] });
}
