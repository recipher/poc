import { data, type RouterContextProvider } from "react-router";

import { isLeaveYearUnit, type LeaveYearUnit } from "../lib/policies";
import type { PolicyFormResult } from "../lib/policy-forms";
import { todayContext } from "../lib/today.server";
import { heldInMinutes } from "../lib/unit-facts";
import { noEnd, yearlyAmountTyped } from "../lib/yearly-additions";
import type {
  ChangeYearlyAdditionFailure,
  ChangeYearlyAdditionResult,
  PreviewYearlyAdditionChangeResult,
} from "./changing-yearly-additions.server";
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
  lastYearEnded:
    "That Leave year has ended: choose this one or a later one, or stop it",
  notFound: "That Yearly addition isn’t there any more",
  changed:
    "It has changed since you opened this: close it, look at its History and open it again",
} as const;

/** The field each failure is shown by; the rest are the form's. */
const fieldOf: Partial<
  Record<YearlyAdditionFailure | ChangeYearlyAdditionFailure, string>
> = {
  noReason: "reason",
  endNotChosen: "lastYear",
  lastBeforeFirst: "lastYear",
  yearEnded: "firstYear",
  lastYearEnded: "lastYear",
};

/** A form's answer that saves nothing, with the error of each field. */
const refusedWith =
  (values: Record<string, string>) =>
  (errors: Partial<Record<string, string>>) =>
    data(
      {
        intent: values.intent ?? "",
        errors,
        values,
      } satisfies PolicyFormResult,
      { status: 400 },
    );

const amountErrorOf = (unit: LeaveYearUnit) => ({
  [heldInMinutes(unit) ? "hours" : "days"]: yearlyAdditionMessages[unit],
});

/** The errors `failure` shows, of an amount in `unit`. */
const errorsOf = (
  failure: YearlyAdditionFailure | ChangeYearlyAdditionFailure,
  unit: LeaveYearUnit,
) =>
  failure === "amount"
    ? amountErrorOf(unit)
    : { [fieldOf[failure] ?? "form"]: yearlyAdditionMessages[failure] };

/** What was typed of one's amount, Leave years and, unless it `previews`, reason, or the errors of each. */
function typedIn(
  values: Record<string, string>,
  unit: LeaveYearUnit,
  previews: boolean,
) {
  const { firstYear = "", lastYear = "", reason = "" } = values;
  const amount = yearlyAmountTyped(unit, values);
  const errors = {
    ...(amount === undefined && amountErrorOf(unit)),
    ...(lastYear === "" && { lastYear: yearlyAdditionMessages.endNotChosen }),
    ...(!previews &&
      reason.trim() === "" && { reason: yearlyAdditionMessages.noReason }),
  };
  return amount === undefined || Object.keys(errors).length > 0
    ? { errors }
    : {
        typed: {
          amount,
          firstYearStart: firstYear,
          lastYearStart: lastYear === noEnd ? null : lastYear,
          reason,
        },
      };
}

const givingIntents = [
  "add-yearly-addition",
  "preview-yearly-addition",
] as const;
type GivingIntent = (typeof givingIntents)[number];

/** Makes the Yearly addition typed, or says what it would come to, writing nothing. */
async function givingAction(
  context: Readonly<RouterContextProvider>,
  values: Record<string, string>,
  intent: GivingIntent,
) {
  const { workerId, typeId, country, unit, asked = "" } = values;
  if (!workerId || !typeId || !country || !isLeaveYearUnit(unit)) {
    throw data(null, { status: 400 });
  }
  const refused = refusedWith(values);
  const previews = intent === "preview-yearly-addition";
  const { typed, errors } = typedIn(values, unit, previews);
  if (!typed) return refused(errors);

  const entitlements = context.get(entitlementsDataContext);
  const today = context.get(todayContext);
  const input = { workerId, typeId, country, unit, ...typed };
  if (previews) {
    const found = await entitlements.previewYearlyAddition(input, today);
    return found.ok
      ? ({
          intent,
          ok: true,
          yearly: { asked, now: found.value },
        } satisfies PolicyFormResult)
      : refused(errorsOf(found.failure, unit));
  }
  const made = await entitlements.addYearlyAddition(input, today);
  return made.ok
    ? ({ intent, ok: true } satisfies PolicyFormResult)
    : refused(errorsOf(made.failure, unit));
}

const changeIntents = [
  "change-yearly-addition",
  "preview-yearly-addition-change",
  "stop-yearly-addition",
  "preview-stopping-yearly-addition",
] as const;
type ChangeIntent = (typeof changeIntents)[number];

/**
 * Changes a Yearly addition to what was typed, or stops it, or says what
 * either would come to, writing nothing.
 */
async function changeAction(
  context: Readonly<RouterContextProvider>,
  values: Record<string, string>,
  intent: ChangeIntent,
) {
  const { id, unit, asked = "" } = values;
  const version = Number(values.version);
  if (!id || !Number.isInteger(version) || !isLeaveYearUnit(unit)) {
    throw data(null, { status: 400 });
  }
  const refused = refusedWith(values);
  const entitlements = context.get(entitlementsDataContext);
  const today = context.get(todayContext);
  const read = { id, version };
  const saved = (result: ChangeYearlyAdditionResult) =>
    result.ok
      ? ({ intent, ok: true } satisfies PolicyFormResult)
      : refused(errorsOf(result.failure, unit));
  const previewed = (result: PreviewYearlyAdditionChangeResult) =>
    result.ok
      ? ({
          intent,
          ok: true,
          yearly: { asked, ...(result.value ?? { now: null }) },
        } satisfies PolicyFormResult)
      : refused(errorsOf(result.failure, unit));

  if (intent === "stop-yearly-addition") {
    return saved(await entitlements.stopYearlyAddition(read, today));
  }
  if (intent === "preview-stopping-yearly-addition") {
    return previewed(
      await entitlements.previewStoppingYearlyAddition(read, today),
    );
  }
  const previews = intent === "preview-yearly-addition-change";
  const { typed, errors } = typedIn(values, unit, previews);
  if (!typed) return refused(errors);
  const input = { ...read, ...typed };
  return previews
    ? previewed(await entitlements.previewYearlyAdditionChange(input, today))
    : saved(await entitlements.changeYearlyAddition(input, today));
}

const isAmong = <Intent extends string>(
  intents: readonly Intent[],
  intent: string | undefined,
): intent is Intent =>
  (intents as readonly (string | undefined)[]).includes(intent);

/**
 * What a Yearly addition's form asked for, or nothing where `values` are
 * another form's. Only from an action that has asked FGA whether the User is
 * an Administrator.
 */
export async function yearlyAdditionAction(
  context: Readonly<RouterContextProvider>,
  values: Record<string, string>,
) {
  const { intent } = values;
  if (isAmong(givingIntents, intent)) {
    return givingAction(context, values, intent);
  }
  if (isAmong(changeIntents, intent)) {
    return changeAction(context, values, intent);
  }
  return undefined;
}
