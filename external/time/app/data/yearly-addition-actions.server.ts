import { data, type RouterContextProvider } from "react-router";

import { isLeaveYearUnit } from "../lib/policies";
import type { PolicyFormResult } from "../lib/policy-forms";
import { todayContext } from "../lib/today.server";
import { heldInMinutes } from "../lib/unit-facts";
import { noEnd, yearlyAmountTyped } from "../lib/yearly-additions";
import { entitlementsDataContext } from "./entitlements.server";
import type { YearlyAdditionFailure } from "./making-yearly-additions.server";

export const yearlyAdditionMessages = {
  days: "Days in halves, above 0",
  calendarDays: "Whole calendar days, above 0",
  hours: "Whole hours and minutes, above 0",
  noReason: "Say why: the Worker reads it",
  endNotChosen: "Choose its last Leave year, or no end",
  lastBeforeFirst: "That’s before its first Leave year",
  yearEnded: "That Leave year has ended: choose this one or a later one",
  notALeaveYear: "Their Leave years have moved: open it again",
  countryMoved: "They’ve moved to another Country: open it again",
  workerNotFound: "That Worker is Archived or isn’t there any more",
  typeNotCounted: "That Type no longer counts per Leave year for them",
  wrongUnit: "That Type is now counted in another unit: open it again",
} as const;

/** The field each failure is shown by; the rest are the form's. */
const fieldOf: Partial<Record<YearlyAdditionFailure, string>> = {
  noReason: "reason",
  endNotChosen: "lastYear",
  lastBeforeFirst: "lastYear",
  yearEnded: "firstYear",
};

/**
 * Makes the Yearly addition typed, or for `preview-yearly-addition` says what
 * it would come to, writing nothing. Only from an action that has asked FGA
 * whether the User is an Administrator.
 */
export async function yearlyAdditionAction(
  context: Readonly<RouterContextProvider>,
  values: Record<string, string>,
) {
  const {
    intent = "",
    workerId,
    typeId,
    country,
    unit,
    firstYear = "",
    lastYear = "",
    reason = "",
  } = values;
  if (!workerId || !typeId || !country || !isLeaveYearUnit(unit)) {
    throw data(null, { status: 400 });
  }
  const refused = (errors: Partial<Record<string, string>>) =>
    data({ intent, errors, values } satisfies PolicyFormResult, {
      status: 400,
    });
  const amountError = {
    [heldInMinutes(unit) ? "hours" : "days"]: yearlyAdditionMessages[unit],
  };
  const previews = intent === "preview-yearly-addition";
  const amount = yearlyAmountTyped(unit, values);
  const errors = {
    ...(amount === undefined && amountError),
    ...(lastYear === "" && { lastYear: yearlyAdditionMessages.endNotChosen }),
    ...(!previews &&
      reason.trim() === "" && { reason: yearlyAdditionMessages.noReason }),
  };
  if (amount === undefined || Object.keys(errors).length > 0) {
    return refused(errors);
  }

  const entitlements = context.get(entitlementsDataContext);
  const today = context.get(todayContext);
  const input = {
    workerId,
    typeId,
    country,
    unit,
    amount,
    firstYearStart: firstYear,
    lastYearStart: lastYear === noEnd ? null : lastYear,
  };
  const made = previews
    ? await entitlements.previewYearlyAddition(input, today)
    : await entitlements.addYearlyAddition({ ...input, reason }, today);
  if (!made.ok) {
    if (made.failure === "amount") return refused(amountError);
    return refused({
      [fieldOf[made.failure] ?? "form"]: yearlyAdditionMessages[made.failure],
    });
  }
  return {
    intent,
    ok: true,
    ...("current" in made.value && {
      yearly: { ...made.value, amount, firstYear, lastYear },
    }),
  } satisfies PolicyFormResult;
}
