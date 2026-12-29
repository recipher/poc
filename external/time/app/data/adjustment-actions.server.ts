import { data, type RouterContextProvider } from "react-router";

import {
  arrivalUnits,
  isLeaveYearUnit,
  type OccasionUnit,
  occasionUnits,
} from "../lib/policies";
import { isIsoDate } from "../lib/days";
import type { PolicyFormResult } from "../lib/policy-forms";
import { requireAdministratorToWrite } from "../lib/sections.server";
import { todayContext } from "../lib/today.server";
import {
  byUnit,
  heldInMinutes,
  partsOfOne,
  type Unit,
} from "../lib/unit-facts";
import { hoursAndMinutesOf, weeksAndDaysOf } from "../lib/units";
import { extendedPartOf } from "./carry-over-extensions.server";
import { entitlementsDataContext } from "./entitlements.server";
import { formValues } from "./policy-actions.server";

/** What the Adjustment dialog says of each field it refuses. */
export const adjustmentMessages = {
  days: "Days in halves, added or taken away, never 0",
  calendarDays: "Whole calendar days, added or taken away, never 0",
  hours: "Whole hours and minutes, both added or both taken away, never 0",
  notWholeMinutes:
    "Whole hours and minutes, both added or both taken away, never 0",
  wrongUnit: "That Type is now counted in another unit: open it again",
  reason: "Say why: the Worker reads it",
  workerNotFound: "That Worker isn’t there any more",
  typeNotCounted: "That Type no longer counts against their Entitlement",
  yearClosed:
    "That Leave year has ended and its Carry-over is fixed: it takes no Adjustments",
} as const;

/** What the Adjustment dialog for an Arrival says of each field it refuses. */
export const arrivalAdjustmentMessages = {
  nothing: "Give an amount, an extension or both",
  amount: "Whole weeks and days, both added or both taken away",
  amountDays: "Days in halves, added or taken away",
  amountHours: "Whole hours and minutes, both added or both taken away",
  amountCalendarDays: "Whole calendar days, added or taken away",
  extension: "Whole weeks and days, both added or both taken away",
  reason: adjustmentMessages.reason,
  noLimit: "It has no limit but its Window: extend that instead",
  workerNotFound: "That Worker is Archived or isn’t there any more",
  arrivalNotFound: "That Arrival has fixed no such setting",
  beforePolicyClose: "That would close the Window before the Policy does",
} as const;

/** What the Adjustment dialog for an Occasion says of each field it refuses. */
export const occasionAdjustmentMessages = {
  weeks: "Whole weeks and days, both added or both taken away, never 0",
  calendarDays: adjustmentMessages.calendarDays,
  days: adjustmentMessages.days,
  hours: adjustmentMessages.hours,
  reason: adjustmentMessages.reason,
  workerNotFound: "That Worker is Archived or isn’t there any more",
  occasionNotFound: "That isn’t there any more",
  noFixedAmount: "It has no fixed amount, so it takes no Adjustments",
} as const;

/** What the Adjustment dialog for a Rolling period says of each field it refuses. */
export const rollingAdjustmentMessages = {
  days: adjustmentMessages.days,
  hours: adjustmentMessages.hours,
  calendarDays: occasionAdjustmentMessages.calendarDays,
  reason: adjustmentMessages.reason,
  notADate: "Give the date it counts by",
  beforeStartDate: "That’s before their Start date",
  afterLeavingDate: "That’s after their Leaving date",
  wrongUnit: adjustmentMessages.wrongUnit,
  workerNotFound: "That Worker is Archived or isn’t there any more",
  typeNotCounted: "That Type no longer counts per Rolling period",
} as const;

/** What the Adjustment dialog's extension says of each field it refuses. */
export const extensionMessages = {
  nothing: "Whole weeks and days, more than none",
  noReason: adjustmentMessages.reason,
  notFound: "That Carry-over or its days aren’t there any more",
  noUseBy: "Those days are kept for good: there’s no date to extend",
  yearClosed:
    "That Leave year has ended and its Carry-over is fixed: it takes no extensions",
} as const;

/**
 * Extends a part of a Carry-over's use-by date, as the Adjustment
 * dialog's extension sends it (ADR 0088), answered as the other
 * Adjustments are.
 */
async function extensionAction(
  context: Readonly<RouterContextProvider>,
  values: Record<string, string>,
) {
  const { intent = "", workerId, typeId, carryOverId, line = "" } = values;
  const part = extendedPartOf(line);
  if (!workerId || !typeId || !carryOverId || !part) {
    throw data(null, { status: 400 });
  }
  const refused = (errors: Partial<Record<string, string>>) =>
    data({ intent, errors, values } satisfies PolicyFormResult, {
      status: 400,
    });
  const extensionDays = weeksAndDaysOf(
    values.extensionWeeks,
    values.extensionDays,
    true,
  );
  const errors: Partial<Record<string, string>> = {};
  const nothing = extensionDays === undefined || extensionDays < 1;
  if (nothing) errors.extension = extensionMessages.nothing;
  if ((values.reason ?? "").trim() === "") {
    errors.reason = extensionMessages.noReason;
  }
  if (extensionDays === undefined || extensionDays < 1 || errors.reason) {
    return refused(errors);
  }
  const made = await context.get(entitlementsDataContext).extendCarryOver({
    workerId,
    typeId,
    carryOverId,
    part,
    extensionDays,
    reason: values.reason!,
  });
  if (made.ok) return { intent, ok: true } satisfies PolicyFormResult;
  if (made.failure === "nothing") {
    return refused({ extension: extensionMessages.nothing });
  }
  if (made.failure === "noReason") {
    return refused({ reason: extensionMessages.noReason });
  }
  return refused({ form: extensionMessages[made.failure] });
}

/**
 * Makes the Adjustment to an Arrival the Entitlements Section's dialog sends,
 * for an Administrator alone, asked afresh, answered as the other
 * Adjustment is.
 */
async function arrivalAdjustmentAction(
  context: Readonly<RouterContextProvider>,
  values: Record<string, string>,
) {
  const { intent = "", workerId, arrivalId, typeId, reason = "" } = values;
  if (!workerId || !arrivalId || !typeId) throw data(null, { status: 400 });
  const refused = (errors: Partial<Record<string, string>>) =>
    data({ intent, errors, values } satisfies PolicyFormResult, {
      status: 400,
    });
  const unit = arrivalUnits.find((known) => known === values.unit) ?? "weeks";
  const amount = heldInMinutes(unit)
    ? hoursAndMinutesOf(values.amountHours, values.amountMinutes)
    : weeksAndDaysOf(
        values.amountWeeks,
        values.amountDays,
        partsOfOne(unit) === 1,
      );
  const extension = weeksAndDaysOf(
    values.extensionWeeks,
    values.extensionDays,
    true,
  );
  const errors: Partial<Record<string, string>> = {};
  const amountMessage = {
    weeks: arrivalAdjustmentMessages.amount,
    days: arrivalAdjustmentMessages.amountDays,
    hours: arrivalAdjustmentMessages.amountHours,
    calendarDays: arrivalAdjustmentMessages.amountCalendarDays,
  }[unit];
  if (amount === undefined) errors.amount = amountMessage;
  if (extension === undefined) {
    errors.extension = arrivalAdjustmentMessages.extension;
  }
  if (reason.trim() === "") errors.reason = arrivalAdjustmentMessages.reason;
  if (amount === 0 && extension === 0) {
    errors.form = arrivalAdjustmentMessages.nothing;
  }
  if (Object.keys(errors).length > 0) return refused(errors);

  const made = await context.get(entitlementsDataContext).addArrivalAdjustment({
    workerId,
    arrivalId,
    typeId,
    amount: amount ?? null,
    extension: extension ?? null,
    reason,
  });
  if (made.ok) return { intent, ok: true } satisfies PolicyFormResult;
  switch (made.failure) {
    case "nothing":
      return refused({ form: arrivalAdjustmentMessages.nothing });
    case "notWhole":
      return refused({ amount: amountMessage });
    case "noReason":
      return refused({ reason: arrivalAdjustmentMessages.reason });
    case "noLimit":
      return refused({ amount: arrivalAdjustmentMessages.noLimit });
    case "beforePolicyClose":
      return refused({
        extension: arrivalAdjustmentMessages.beforePolicyClose,
      });
    default:
      return refused({ form: arrivalAdjustmentMessages[made.failure] });
  }
}

/** Whether `unit`, as a form sends it, is one an Occasion counts in. */
const isOccasionUnit = (unit: string | undefined): unit is OccasionUnit =>
  occasionUnits.some((known) => known === unit);

/**
 * Makes the Adjustment to an Occasion the Entitlements Section's dialog
 * sends, for an Administrator alone, asked afresh, answered as the other
 * Adjustment is.
 */
async function occasionAdjustmentAction(
  context: Readonly<RouterContextProvider>,
  values: Record<string, string>,
) {
  const { intent = "", workerId, occasionId, unit, reason = "" } = values;
  if (!workerId || !occasionId || !isOccasionUnit(unit)) {
    throw data(null, { status: 400 });
  }
  const refused = (errors: Partial<Record<string, string>>) =>
    data({ intent, errors, values } satisfies PolicyFormResult, {
      status: 400,
    });
  const amount = heldInMinutes(unit)
    ? hoursAndMinutesOf(values.amountHours, values.amountMinutes)
    : weeksAndDaysOf(
        values.amountWeeks,
        values.amountDays,
        partsOfOne(unit) === 1,
      );
  const errors: Partial<Record<string, string>> = {};
  if (!amount) errors.amount = occasionAdjustmentMessages[unit];
  if (reason.trim() === "") errors.reason = occasionAdjustmentMessages.reason;
  if (!amount || errors.reason) return refused(errors);

  const made = await context
    .get(entitlementsDataContext)
    .addOccasionAdjustment({
      workerId,
      occasionId,
      amount,
      reason,
    });
  if (made.ok) return { intent, ok: true } satisfies PolicyFormResult;
  switch (made.failure) {
    case "notWhole":
      return refused({ amount: occasionAdjustmentMessages[unit] });
    case "noReason":
      return refused({ reason: occasionAdjustmentMessages.reason });
    default:
      return refused({ form: occasionAdjustmentMessages[made.failure] });
  }
}

/**
 * Makes the Adjustment to a Rolling period the Entitlements Section's
 * dialog sends, for an Administrator alone, asked afresh, answered as the
 * other Adjustment is.
 */
async function rollingAdjustmentAction(
  context: Readonly<RouterContextProvider>,
  values: Record<string, string>,
) {
  const {
    intent = "",
    workerId,
    typeId,
    unit,
    date = "",
    reason = "",
  } = values;
  if (!workerId || !typeId || !isLeaveYearUnit(unit)) {
    throw data(null, { status: 400 });
  }
  const refused = (errors: Partial<Record<string, string>>) =>
    data({ intent, errors, values } satisfies PolicyFormResult, {
      status: 400,
    });
  const amount = byUnit(unit, {
    days: () => daysOf(values.amountDays),
    hours: () => minutesOf(values.amountHours, values.amountMinutes),
    calendarDays: () => daysOf(values.amountDays, "calendarDays"),
  });
  const errors: Partial<Record<string, string>> = {};
  if (amount === undefined) errors.amount = rollingAdjustmentMessages[unit];
  if (reason.trim() === "") errors.reason = rollingAdjustmentMessages.reason;
  if (!isIsoDate(date)) errors.date = rollingAdjustmentMessages.notADate;
  if (amount === undefined || Object.keys(errors).length > 0) {
    return refused(errors);
  }

  const made = await context.get(entitlementsDataContext).addRollingAdjustment({
    workerId,
    typeId,
    date,
    unit,
    amount,
    reason,
  });
  if (made.ok) return { intent, ok: true } satisfies PolicyFormResult;
  switch (made.failure) {
    case "notWhole":
      return refused({ amount: rollingAdjustmentMessages[unit] });
    case "noReason":
      return refused({ reason: rollingAdjustmentMessages.reason });
    case "notADate":
    case "beforeStartDate":
    case "afterLeavingDate":
      return refused({ date: rollingAdjustmentMessages[made.failure] });
    default:
      return refused({ form: rollingAdjustmentMessages[made.failure] });
  }
}

/** Signed days, in halves, or whole in calendar days, never 0, as typed, or nothing. */
function daysOf(value: string | undefined, unit: Unit = "days") {
  if (value === undefined || value.trim() === "") return undefined;
  const days = Number(value);
  return days !== 0 && Number.isInteger(days * partsOfOne(unit))
    ? days
    : undefined;
}

/**
 * Signed whole minutes, never 0, as typed in hours and minutes signed
 * alike, or nothing.
 */
function minutesOf(hours: string | undefined, minutes: string | undefined) {
  const total = hoursAndMinutesOf(hours, minutes);
  return total === undefined || total === 0 ? undefined : total;
}

/**
 * Makes the Adjustment the Entitlements Section's dialog sends, to a Leave
 * year or, by its intent, to an Arrival, an Occasion or a Rolling period,
 * for an Administrator alone, asked afresh: answered as the Policy pages' forms
 * are, with each wrong field's error, keeping the dialog open.
 */
export async function adjustmentAction(
  request: Request,
  context: Readonly<RouterContextProvider>,
) {
  await requireAdministratorToWrite(context);
  const values = await formValues(request);
  if (values.intent === "add-arrival-adjustment") {
    return arrivalAdjustmentAction(context, values);
  }
  if (values.intent === "add-occasion-adjustment") {
    return occasionAdjustmentAction(context, values);
  }
  if (values.intent === "add-rolling-adjustment") {
    return rollingAdjustmentAction(context, values);
  }
  if (values.intent === "extend-carry-over") {
    return extensionAction(context, values);
  }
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
  // In hours and minutes for a Type counted in hours, else in days.
  const unit = isLeaveYearUnit(values.unit) ? values.unit : "days";
  const amount = heldInMinutes(unit)
    ? minutesOf(values.hours, values.minutes)
    : daysOf(values.days, unit);
  const errors: Partial<Record<string, string>> = {};
  if (amount === undefined) {
    errors[heldInMinutes(unit) ? "hours" : "days"] = adjustmentMessages[unit];
  }
  if (reason.trim() === "") errors.reason = adjustmentMessages.reason;
  if (amount === undefined || errors.reason) return refused(errors);

  const made = await context.get(entitlementsDataContext).addAdjustment(
    {
      workerId,
      typeId,
      ...(heldInMinutes(unit) ? { minutes: amount } : { unit, days: amount }),
      reason,
      leaveYear,
    },
    context.get(todayContext),
  );
  if (made.ok) return { intent, ok: true } satisfies PolicyFormResult;
  if (made.failure === "notHalves") {
    return refused({ days: adjustmentMessages.days });
  }
  if (made.failure === "notWholeDays") {
    return refused({ days: adjustmentMessages.calendarDays });
  }
  if (made.failure === "notWholeMinutes") {
    return refused({ hours: adjustmentMessages.hours });
  }
  if (made.failure === "noReason") {
    return refused({ reason: adjustmentMessages.reason });
  }
  return refused({ form: adjustmentMessages[made.failure] });
}
