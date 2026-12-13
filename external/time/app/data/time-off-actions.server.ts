import { askFga } from "@poc/fga/react-router.server";
import { data, type RouterContextProvider } from "react-router";

import { isIsoDate, shortDayText } from "../lib/days";
import { notPermitted } from "../lib/sections.server";
import {
  spanProblem,
  spanText,
  stateNames,
  type TimeOffSpan,
} from "../lib/time-off";
import {
  mostReasonCharacters,
  oneDayHalves,
  rangeEnds,
  rangeStarts,
  timeOffMessages,
  type TimeOffField,
  type TimeOffFormResult,
} from "../lib/time-off-forms";
import { todayContext } from "../lib/today.server";
import { formValues } from "./policy-actions.server";
import {
  timeOffDataContext,
  type AddOpenAbsenceResult,
  type AddTimeOffResult,
  type ChangeTimeOffResult,
  type EndOpenAbsenceResult,
  type NewOpenAbsence,
  type NewTimeOff,
  type OutsideEmploymentFailure,
  type OverlappingTimeOff,
} from "./time-off.server";

type Errors = Partial<Record<TimeOffField, string>>;

/**
 * The days the form's `values` give, or each wrong field's error. One
 * day's Half days come in `half`; a range's in `from` and `to`.
 */
export function spanInput(
  values: Record<string, string>,
): { ok: true; value: TimeOffSpan } | { ok: false; errors: Errors } {
  const errors: Errors = {};
  const { firstDay = "", lastDay = "" } = values;
  if (!isIsoDate(firstDay)) errors.firstDay = timeOffMessages.firstDay;
  if (!isIsoDate(lastDay)) errors.lastDay = timeOffMessages.lastDay;
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  const oneDay = firstDay === lastDay;
  const half = oneDay ? oneOf(oneDayHalves, values.half, "all") : "all";
  const from = oneDay ? "morning" : oneOf(rangeStarts, values.from, "morning");
  const to = oneDay ? "end" : oneOf(rangeEnds, values.to, "end");
  const value: TimeOffSpan = {
    firstDay,
    lastDay,
    startsAfternoon: half === "afternoon" || from === "afternoon",
    endsMorning: half === "morning" || to === "midday",
  };
  const problem = spanProblem(value);
  if (problem) return { ok: false, errors: { lastDay: problem } };
  return { ok: true, value };
}

/**
 * The Time off the form's `values` give for the Worker with `workerId`,
 * or each wrong field's error, its days as `spanInput` reads them.
 */
export function timeOffInput(
  workerId: string,
  values: Record<string, string>,
): { ok: true; value: NewTimeOff } | { ok: false; errors: Errors } {
  const { typeId = "" } = values;
  const span = spanInput(values);
  if (!typeId) {
    return {
      ok: false,
      errors: {
        typeId: timeOffMessages.typeId,
        ...(span.ok ? {} : span.errors),
      },
    };
  }
  if (!span.ok) return span;
  return { ok: true, value: { workerId, typeId, ...span.value } };
}

/**
 * The Open Absence the form's `values` give for the Worker with
 * `workerId`, sent with `open` checked: a Type and a first day, starting
 * in the afternoon when `from` says so, and no last day. Or each wrong
 * field's error.
 */
export function openAbsenceInput(
  workerId: string,
  values: Record<string, string>,
): { ok: true; value: NewOpenAbsence } | { ok: false; errors: Errors } {
  const { typeId = "", firstDay = "" } = values;
  const errors: Errors = {};
  if (!typeId) errors.typeId = timeOffMessages.typeId;
  if (!isIsoDate(firstDay)) errors.firstDay = timeOffMessages.firstDay;
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: {
      workerId,
      typeId,
      firstDay,
      startsAfternoon:
        oneOf(rangeStarts, values.from, "morning") === "afternoon",
    },
  };
}

/**
 * The last day the end form's `values` give Open Absence: `lastDay`,
 * ending at midday when `to` says so. Or the last day's error.
 */
export function endInput(values: Record<string, string>):
  | { ok: true; value: { lastDay: string; endsMorning: boolean } }
  | {
      ok: false;
      errors: Errors;
    } {
  const { lastDay = "" } = values;
  if (!isIsoDate(lastDay)) {
    return { ok: false, errors: { lastDay: timeOffMessages.lastDay } };
  }
  return {
    ok: true,
    value: {
      lastDay,
      endsMorning: oneOf(rangeEnds, values.to, "end") === "midday",
    },
  };
}

/** Other Time off, named with its dates and state, as refusals say it. */
const otherText = (other: OverlappingTimeOff) => {
  const dates =
    other.lastDay === null
      ? `from ${shortDayText(other.firstDay)}, with no last day yet`
      : spanText({ ...other, lastDay: other.lastDay });
  return `your ${other.typeName}, ${dates} (${stateNames[other.state]})`;
};

/** Days refused for falling outside the Worker's employment, in words. */
export const outsideText = (result: OutsideEmploymentFailure) =>
  result.failure === "beforeStartDate"
    ? `The Start date is ${shortDayText(result.startDate)}: no Time off can fall before it`
    : `The Leaving date is ${shortDayText(result.leavingDate)}: no Time off can fall after it`;

/** `value` if it's one of `options`, otherwise `fallback`. */
function oneOf<T extends string>(
  options: readonly T[],
  value: string | undefined,
  fallback: T,
): T {
  return options.includes(value as T) ? (value as T) : fallback;
}

/** Why adding or changing Time off was refused, in words, for the form. */
export function refusalText(
  result:
    | Exclude<AddTimeOffResult, { ok: true }>
    | Exclude<AddOpenAbsenceResult, { ok: true }>
    | Exclude<ChangeTimeOffResult, { ok: true }>,
  typeName: string | undefined,
): Errors {
  switch (result.failure) {
    case "overlaps":
      return {
        form: `It overlaps ${otherText(result.other)}: change or cancel that first`,
      };
    case "notOpenable":
      return {
        form: "Only Absence that needs no approval, starting today or earlier, can be left without a last day",
      };
    case "alreadyOpen":
      return {
        form: "You have Absence with no last day already: end it first",
      };
    case "noWorkingDays":
      return {
        form: "It has no Working days: every day of it is a weekend day, a Holiday or a Closure",
      };
    case "tooFarBack":
      return {
        firstDay: `${typeName ?? "That Type"} can’t start before ${shortDayText(result.earliest)}`,
      };
    case "typeNotOffered":
      return { typeId: "That Type isn’t offered to you any more" };
    case "workerArchived":
      return { form: "You’re Archived, so no new Time off can be added" };
    case "notASpan":
      return { lastDay: "The last day can’t be before the first" };
    case "beforeStartDate":
    case "afterLeavingDate":
      return { form: outsideText(result) };
    case "notAllowed":
      return { form: "You can’t change this now: an Approver can" };
    case "unchanged":
      return { form: "Those are the dates it has already" };
    case "notGivingBack":
      return {
        form: "Only days still to come can be given back: adding or moving days is a new request",
      };
    case "workerNotFound":
    case "notFound":
      throw data(null, { status: 404 });
  }
}

/** Why ending Open Absence was refused, in words, for its form. */
export function endRefusalText(
  result: Exclude<EndOpenAbsenceResult, { ok: true }>,
): Errors {
  switch (result.failure) {
    case "overlaps":
      return {
        form: `It can’t end inside or after ${otherText(result.other)}: end it before then, or ask an Approver to cancel or cut that.`,
      };
    case "notASpan":
      return { lastDay: "The last day can’t be before the first" };
    case "noWorkingDays":
      return {
        form: "It would have no Working days: every day of it is a weekend day, a Holiday or a Closure",
      };
    case "notAllowed":
      return { form: "This has a last day already" };
    case "afterLeavingDate":
      return {
        lastDay: `It can end no later than today or the Leaving date, ${shortDayText(result.leavingDate)}`,
      };
    case "beforeStartDate":
      return { form: outsideText(result) };
    case "notFound":
      throw data(null, { status: 404 });
  }
}

/**
 * Acts on the Worker `workerId`'s own Time off, as My time's forms send:
 * adds it (`add-time-off`, with no last day when `open` is sent), changes
 * its dates (`change-time-off`), gives Open Absence its last day
 * (`end-time-off`), or cancels or withdraws it (`cancel-time-off`). The User is asked afresh
 * whether they own the Worker, with `HIGHER_CONSISTENCY` (ADR 0036):
 * nobody acts on My time for someone else. A form that doesn't validate,
 * or that the data refuses, comes back with each wrong field's error and
 * what was sent.
 */
export async function ownTimeOffAction(
  request: Request,
  context: Readonly<RouterContextProvider>,
  workerId: string,
) {
  const owns = await askFga(context, (asker) =>
    asker.check(`worker:${workerId}`, "owner", { mutation: true }),
  );
  if (!owns) notPermitted();
  const values = await formValues(request);
  const { intent = "", id = "" } = values;
  const refused = (errors: Errors) =>
    data({ intent, errors, values } satisfies TimeOffFormResult, {
      status: 400,
    });
  const saved = { intent, ok: true } satisfies TimeOffFormResult;
  const timeOff = context.get(timeOffDataContext);
  const today = context.get(todayContext);
  const typeNameOf = async (typeId: string) =>
    (await timeOff.workerPolicy(workerId))?.policy.types.find(
      ({ type }) => type.id === typeId,
    )?.type.name;

  switch (intent) {
    case "add-time-off": {
      if (values.open === "on") {
        const input = openAbsenceInput(workerId, values);
        if (!input.ok) return refused(input.errors);
        const result = await timeOff.addOpenAbsence(input.value, today);
        if (result.ok) return saved;
        const typeName =
          result.failure === "tooFarBack"
            ? await typeNameOf(input.value.typeId)
            : undefined;
        return refused(refusalText(result, typeName));
      }
      const input = timeOffInput(workerId, values);
      if (!input.ok) return refused(input.errors);
      const result = await timeOff.addTimeOff(input.value, today);
      if (result.ok) return saved;
      const typeName =
        result.failure === "tooFarBack"
          ? await typeNameOf(input.value.typeId)
          : undefined;
      return refused(refusalText(result, typeName));
    }
    case "change-time-off": {
      const span = spanInput(values);
      if (!span.ok) return refused(span.errors);
      const result = await timeOff.changeOwnTimeOff(
        { ...span.value, id, workerId },
        today,
      );
      if (result.ok) return saved;
      const typeName =
        result.failure === "tooFarBack"
          ? (await timeOff.ownTimeOff(workerId, id, today))?.timeOff.typeName
          : undefined;
      return refused(refusalText(result, typeName));
    }
    case "end-time-off": {
      const end = endInput(values);
      if (!end.ok) return refused(end.errors);
      const result = await timeOff.endOpenAbsence(
        { ...end.value, id, workerId },
        today,
      );
      if (result.ok) return saved;
      return refused(endRefusalText(result));
    }
    case "cancel-time-off": {
      const result = await timeOff.cancelOwnTimeOff({ id, workerId }, today);
      if (result.ok) return saved;
      if (result.failure === "notFound") throw data(null, { status: 404 });
      return refused({
        form: "You can’t cancel this now: an Approver can",
      });
    }
    default:
      throw data(null, { status: 400 });
  }
}

/**
 * Acts on the Worker `workerId`'s Time off as an Approver, as a Worker's
 * page in Team sends: approves or declines a request (`decide-time-off`,
 * with `id`, `decision` `approve` or `decline`, and a decline's optional
 * `reason`). The User is asked afresh whether they may decide the
 * Worker's time (`can_decide_time`, `HIGHER_CONSISTENCY`, ADR 0036 and
 * ADR 0071): nobody decides their own. A request decided already comes
 * back refused.
 */
export async function approverTimeOffAction(
  request: Request,
  context: Readonly<RouterContextProvider>,
  workerId: string,
) {
  const decides = await askFga(context, (asker) =>
    asker.check(`worker:${workerId}`, "can_decide_time", { mutation: true }),
  );
  if (!decides) notPermitted();
  const values = await formValues(request);
  const { intent = "", id = "", decision = "", reason = "" } = values;
  const refused = (errors: Errors) =>
    data({ intent, errors, values } satisfies TimeOffFormResult, {
      status: 400,
    });
  const timeOff = context.get(timeOffDataContext);

  switch (intent) {
    case "decide-time-off": {
      if (decision !== "approve" && decision !== "decline") {
        throw data(null, { status: 400 });
      }
      if (reason.trim().length > mostReasonCharacters) {
        return refused({
          form: `Keep the reason to ${mostReasonCharacters} characters`,
        });
      }
      const result = await timeOff.decideTimeOff(
        decision === "approve"
          ? { id, workerId, decision: "approved" }
          : { id, workerId, decision: "declined", reason },
        context.get(todayContext),
      );
      if (result.ok) return { intent, ok: true } satisfies TimeOffFormResult;
      if (result.failure === "notFound") throw data(null, { status: 404 });
      return refused({ form: "It’s been decided already" });
    }
    default:
      throw data(null, { status: 400 });
  }
}
