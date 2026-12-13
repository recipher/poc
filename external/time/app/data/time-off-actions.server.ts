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
  type AddTimeOffResult,
  type ChangeTimeOffResult,
  type NewTimeOff,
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
    | Exclude<ChangeTimeOffResult, { ok: true }>,
  typeName: string | undefined,
): Errors {
  switch (result.failure) {
    case "overlaps": {
      const { other } = result;
      const dates =
        other.lastDay === null
          ? `from ${shortDayText(other.firstDay)}, with no last day yet`
          : spanText({ ...other, lastDay: other.lastDay });
      return {
        form: `It overlaps your ${other.typeName}, ${dates} (${stateNames[other.state]}): change or cancel that first`,
      };
    }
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

/**
 * Acts on the Worker `workerId`'s own Time off, as My time's forms send:
 * adds it (`add-time-off`), changes its dates (`change-time-off`), or
 * cancels or withdraws it (`cancel-time-off`). The User is asked afresh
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
          ? (await timeOff.ownTimeOff(workerId, id))?.timeOff.typeName
          : undefined;
      return refused(refusalText(result, typeName));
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
      );
      if (result.ok) return { intent, ok: true } satisfies TimeOffFormResult;
      if (result.failure === "notFound") throw data(null, { status: 404 });
      return refused({ form: "It’s been decided already" });
    }
    default:
      throw data(null, { status: 400 });
  }
}
