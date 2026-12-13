import { askFga } from "@poc/fga/react-router.server";
import { data, type RouterContextProvider } from "react-router";

import { isIsoDate, shortDayText } from "../lib/days";
import { notPermitted } from "../lib/sections.server";
import { spanProblem, spanText, stateNames } from "../lib/time-off";
import {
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
  type NewTimeOff,
} from "./time-off.server";

type Errors = Partial<Record<TimeOffField, string>>;

/**
 * The Time off the form's `values` give for the Worker with `workerId`,
 * or each wrong field's error. One day's Half days come in `half`; a
 * range's in `from` and `to`.
 */
export function timeOffInput(
  workerId: string,
  values: Record<string, string>,
): { ok: true; value: NewTimeOff } | { ok: false; errors: Errors } {
  const errors: Errors = {};
  const { typeId = "", firstDay = "", lastDay = "" } = values;
  if (!typeId) errors.typeId = timeOffMessages.typeId;
  if (!isIsoDate(firstDay)) errors.firstDay = timeOffMessages.firstDay;
  if (!isIsoDate(lastDay)) errors.lastDay = timeOffMessages.lastDay;
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  const oneDay = firstDay === lastDay;
  const half = oneDay ? oneOf(oneDayHalves, values.half, "all") : "all";
  const from = oneDay ? "morning" : oneOf(rangeStarts, values.from, "morning");
  const to = oneDay ? "end" : oneOf(rangeEnds, values.to, "end");
  const value: NewTimeOff = {
    workerId,
    typeId,
    firstDay,
    lastDay,
    startsAfternoon: half === "afternoon" || from === "afternoon",
    endsMorning: half === "morning" || to === "midday",
  };
  const problem = spanProblem(value);
  if (problem) return { ok: false, errors: { lastDay: problem } };
  return { ok: true, value };
}

/** `value` if it's one of `options`, otherwise `fallback`. */
function oneOf<T extends string>(
  options: readonly T[],
  value: string | undefined,
  fallback: T,
): T {
  return options.includes(value as T) ? (value as T) : fallback;
}

/** Why adding Time off was refused, in words, for the form. */
export function refusalText(
  result: Exclude<AddTimeOffResult, { ok: true }>,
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
    case "workerNotFound":
      throw data(null, { status: 404 });
  }
}

/**
 * Adds the Time off My time's form sends, for the request's User's own
 * Worker `workerId`, asked afresh as their owner with `HIGHER_CONSISTENCY`
 * (ADR 0036): nobody acts on My time for someone else. A form that
 * doesn't validate, or that the data refuses, comes back with each wrong
 * field's error and what was sent.
 */
export async function addOwnTimeOff(
  request: Request,
  context: Readonly<RouterContextProvider>,
  workerId: string,
) {
  const owns = await askFga(context, (asker) =>
    asker.check(`worker:${workerId}`, "owner", { mutation: true }),
  );
  if (!owns) notPermitted();
  const values = await formValues(request);
  const { intent = "" } = values;
  if (intent !== "add-time-off") throw data(null, { status: 400 });
  const refused = (errors: Errors) =>
    data({ intent, errors, values } satisfies TimeOffFormResult, {
      status: 400,
    });
  const input = timeOffInput(workerId, values);
  if (!input.ok) return refused(input.errors);
  const timeOff = context.get(timeOffDataContext);
  const result = await timeOff.addTimeOff(
    input.value,
    context.get(todayContext),
  );
  if (result.ok) return { intent, ok: true } satisfies TimeOffFormResult;
  const typeName =
    result.failure === "tooFarBack"
      ? (await timeOff.workerPolicy(workerId))?.policy.types.find(
          ({ type }) => type.id === input.value.typeId,
        )?.type.name
      : undefined;
  return refused(refusalText(result, typeName));
}
