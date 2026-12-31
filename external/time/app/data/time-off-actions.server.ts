import { askFga } from "@poc/fga/react-router.server";
import { data, type RouterContextProvider } from "react-router";

import {
  type ArrivalFacts,
  arrivalKinds,
  type ArrivalRole,
  mostChildren,
} from "../lib/arrivals";
import { isIsoDate } from "../lib/days";
import { whyNotText } from "../lib/approval-steps";
import { approverRolesOf, ownsWorker } from "../lib/decider";
import { notPermitted } from "../lib/sections.server";
import { spanProblem, type TimeOffSpan } from "../lib/time-off";
import {
  mostReasonCharacters,
  newArrivalChoice,
  newOccasionChoice,
  oneDayHalves,
  rangeEnds,
  rangeStarts,
  timeOffMessages,
  type TimeOffField,
  type TimeOffFormResult,
} from "../lib/time-off-forms";
import { todayContext } from "../lib/today.server";
import { formValues } from "./policy-actions.server";
import type { OccasionChoice } from "./occasions.server";
import type { NewOpenAbsence } from "./open-absence.server";
import type { NewTimeOff } from "./own-time-off.server";
import type { RewrittenTimeOff } from "./time-off-rewrites.server";
import { editOccasionAction } from "./occasion-edit-action.server";
import { timeOffDataContext } from "./time-off.server";
import {
  endRefusalText,
  futureText,
  refusalText,
  stepLeftText,
  undecidedText,
} from "./time-off-refusals.server";

type Errors = Partial<Record<TimeOffField, string>>;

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

export function timeOffInput(
  workerId: string,
  values: Record<string, string>,
): { ok: true; value: NewTimeOff } | { ok: false; errors: Errors } {
  const { typeId = "" } = values;
  const span = spanInput(values);
  const arrival = arrivalInput(values);
  const occasion = occasionInput(values);
  const errors: Errors = {
    ...(typeId ? {} : { typeId: timeOffMessages.typeId }),
    ...(span.ok ? {} : span.errors),
    ...(arrival.ok ? {} : arrival.errors),
    ...(occasion.ok ? {} : occasion.errors),
  };
  if (!span.ok || !arrival.ok || !occasion.ok || !typeId) {
    return { ok: false, errors };
  }
  return {
    ok: true,
    value: {
      workerId,
      typeId,
      ...span.value,
      ...arrival.value,
      ...occasion.value,
    },
  };
}

function occasionInput(
  values: Record<string, string>,
): { ok: true; value: OccasionChoice } | { ok: false; errors: Errors } {
  const { occasion = "", occasionDate = "", occasionCase } = values;
  if (occasion === "") return { ok: true, value: {} };
  if (occasion !== newOccasionChoice) {
    return { ok: true, value: { occasionId: occasion } };
  }
  const errors: Errors = {
    ...(occasionCase === "" && { occasionCase: timeOffMessages.occasionCase }),
    ...(!isIsoDate(occasionDate) && {
      occasionDate: timeOffMessages.occasionDate,
    }),
  };
  return Object.keys(errors).length > 0
    ? { ok: false, errors }
    : {
        ok: true,
        value: {
          newOccasion: {
            date: occasionDate,
            ...(occasionCase !== undefined && { caseName: occasionCase }),
          },
        },
      };
}

function arrivalInput(values: Record<string, string>):
  | {
      ok: true;
      value: Pick<NewTimeOff, "arrivalId" | "newArrival" | "arrivalEdit">;
    }
  | { ok: false; errors: Errors } {
  const { arrival = "" } = values;
  if (arrival === "") return { ok: true, value: {} };
  if (arrival !== newArrivalChoice && values.arrivalEdit !== "on") {
    return { ok: true, value: { arrivalId: arrival } };
  }
  const facts = arrivalFactsInput(values);
  if (!facts.ok) return facts;
  if (arrival !== newArrivalChoice) {
    return {
      ok: true,
      value: { arrivalId: arrival, arrivalEdit: facts.value },
    };
  }
  const { kind, expectedDate, children } = facts.value;
  return { ok: true, value: { newArrival: { kind, expectedDate, children } } };
}

export function arrivalFactsInput(
  values: Record<string, string>,
): { ok: true; value: ArrivalFacts } | { ok: false; errors: Errors } {
  const { expectedDate = "", actualDate = "", children = "" } = values;
  const count = Number(children);
  const errors: Errors = {};
  if (!isIsoDate(expectedDate)) {
    errors.expectedDate = timeOffMessages.expectedDate;
  }
  if (actualDate !== "" && !isIsoDate(actualDate)) {
    errors.actualDate = timeOffMessages.actualDate;
  }
  if (!Number.isInteger(count) || count < 1 || count > mostChildren) {
    errors.children = timeOffMessages.children;
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: {
      kind: oneOf(arrivalKinds, values.kind, "birth"),
      expectedDate,
      actualDate: actualDate === "" ? null : actualDate,
      children: count,
    },
  };
}

export function openAbsenceInput(
  workerId: string,
  values: Record<string, string>,
): { ok: true; value: NewOpenAbsence } | { ok: false; errors: Errors } {
  const { typeId = "", firstDay = "" } = values;
  const occasion = occasionInput(values);
  const errors: Errors = occasion.ok ? {} : { ...occasion.errors };
  if (!typeId) errors.typeId = timeOffMessages.typeId;
  if (!isIsoDate(firstDay)) errors.firstDay = timeOffMessages.firstDay;
  if (!occasion.ok || Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }
  return {
    ok: true,
    value: {
      workerId,
      typeId,
      firstDay,
      startsAfternoon:
        oneOf(rangeStarts, values.from, "morning") === "afternoon",
      ...occasion.value,
    },
  };
}

export function openStartInput(
  values: Record<string, string>,
):
  | { ok: true; value: { firstDay: string; startsAfternoon: boolean } }
  | { ok: false; errors: Errors } {
  const { firstDay = "" } = values;
  if (!isIsoDate(firstDay)) {
    return { ok: false, errors: { firstDay: timeOffMessages.firstDay } };
  }
  return {
    ok: true,
    value: {
      firstDay,
      startsAfternoon:
        oneOf(rangeStarts, values.from, "morning") === "afternoon",
    },
  };
}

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

/** `value` if it's one of `options`, otherwise `fallback`. */
function oneOf<T extends string>(
  options: readonly T[],
  value: string | undefined,
  fallback: T,
): T {
  return options.includes(value as T) ? (value as T) : fallback;
}

/**
 * Edits the Worker `workerId`'s Arrival as the "Edit Arrival" form's
 * `values` say (`edit-arrival`), as `role`, who the page has asked FGA
 * afresh the User is. An edit that changes nothing is saved; nothing is
 * announced (ADR 0083).
 */
async function editArrivalAction(
  context: Readonly<RouterContextProvider>,
  workerId: string,
  values: Record<string, string>,
  role: ArrivalRole,
) {
  const { intent = "", id = "" } = values;
  const refused = (errors: Errors) =>
    data({ intent, errors, values } satisfies TimeOffFormResult, {
      status: 400,
    });
  const facts = arrivalFactsInput(values);
  if (!facts.ok) return refused(facts.errors);
  const result = await context
    .get(timeOffDataContext)
    .editArrival(
      { id, workerId, ...facts.value },
      role,
      context.get(todayContext),
    );
  if (result.ok || result.failure === "unchanged") {
    return { intent, ok: true } satisfies TimeOffFormResult;
  }
  switch (result.failure) {
    case "notFound":
      throw data(null, { status: 404 });
    case "workerArchived":
      return refused({
        form: `${role === "worker" ? "You’re" : "They’re"} Archived, so nobody can change this Arrival`,
      });
    case "notAllowed":
      return refused({
        form: "Its date is in, so only an Approver can change it now",
      });
    case "actualInFuture":
      return refused({ actualDate: futureText });
  }
}

/**
 * Acts on the Worker `workerId`'s own Time off, as My time off's forms send:
 * adds it (`add-time-off`, with no last day when `open` is sent), changes
 * its dates (`change-time-off`, or `preview-change-time-off` to be told what
 * that would do to a request's Approval steps, saving nothing), gives Open Absence its last day
 * (`end-time-off`), or cancels or withdraws it (`cancel-time-off`). The User is asked afresh
 * whether they own the Worker, with `HIGHER_CONSISTENCY` (ADR 0036):
 * nobody acts on My time off for someone else. A form that doesn't validate,
 * or that the data refuses, comes back with each wrong field's error and
 * what was sent.
 */
export async function ownTimeOffAction(
  request: Request,
  context: Readonly<RouterContextProvider>,
  workerId: string,
) {
  const owns = await askFga(context, (asker) => ownsWorker(asker, workerId));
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
      return refused(refusalText(result, await typeNameOf(input.value.typeId)));
    }
    case "preview-change-time-off":
    case "change-time-off": {
      const span = spanInput(values);
      if (!span.ok) return refused(span.errors);
      const dryRun = intent === "preview-change-time-off";
      const result = await timeOff.changeOwnTimeOff(
        { ...span.value, id, workerId, shown: values.shown || null },
        today,
        { dryRun },
      );
      if (result.ok) return dryRun ? previewed(intent, result.value) : saved;
      const typeName = (await timeOff.ownTimeOff(workerId, id, today))?.timeOff
        .typeName;
      const errors = refusalText(result, typeName);
      return result.failure === "changed"
        ? readAgain(intent, errors, values)
        : refused(errors);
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
    case "edit-arrival":
      return editArrivalAction(context, workerId, values, "worker");
    case "edit-occasion":
      return editOccasionAction(context, workerId, values, "worker");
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
 * What refuses a form as its request changed since it was shown. Not a 400,
 * which would leave the page as it was: it's read again, to show what the
 * User is to check, or who decides it now.
 */
const readAgain = (
  intent: string,
  errors: Errors,
  values: Record<string, string>,
) => ({ intent, errors, values }) satisfies TimeOffFormResult;

/** What a dry run of a change of dates would do to a request's steps. */
const previewed = (intent: string, { steps, shown }: RewrittenTimeOff) =>
  ({
    intent,
    ok: true,
    ...(steps && { editing: steps }),
    ...(shown !== undefined && { shown }),
  }) satisfies TimeOffFormResult;

/**
 * Acts, as an Approver, on the Worker `workerId`'s Time off, as their page
 * in Team sends: records it (`add-time-off`, with no last day when `open`
 * is sent), unbound by the Type's backdating limit, passing the first
 * Approval step where they may, with a `reason` to override it; decides a request (`decide-time-off`), or several at once
 * (`decide-time-offs`, their `ids` joined by commas), each sent with what
 * its card showed (`shown`, joined likewise); corrects its dates
 * (`change-time-off`, only the first day of Open Absence, sent with
 * `open`, and previewed as the Worker's own is), days added to Approved Time off only where their approval alone
 * would pass every step; cancels it with an optional reason
 * (`cancel-time-off`); or gives Open Absence its last day
 * (`end-time-off`). Each intent asks FGA afresh, with `HIGHER_CONSISTENCY`
 * (ADR 0036, ADR 0071): recording Absence needing no approval and ending
 * Open Absence need `can_manage_time`; recording anything else, correcting
 * and cancelling need `can_decide_time`; and deciding needs a relation the
 * request's Approval step names, or an Administrator's reason for overriding
 * it, one request at a time (ADR 0126). So nobody does them to their own. A form that doesn't validate, or that the data refuses, comes
 * back with each wrong field's error and what was sent.
 */
export async function approverTimeOffAction(
  request: Request,
  context: Readonly<RouterContextProvider>,
  workerId: string,
) {
  const may = async (relation: "can_manage_time" | "can_decide_time") => {
    const allowed = await askFga(context, (asker) =>
      asker.check(`worker:${workerId}`, relation, { mutation: true }),
    );
    if (!allowed) notPermitted();
  };
  /** What the User is to the Worker, for the Approval steps they may pass. */
  const askRoles = () =>
    askFga(context, (asker) =>
      approverRolesOf(asker, workerId, { mutation: true }),
    );
  /** The same, for one who may decide any request. */
  const rolesToDecide = async () => {
    const roles = await askRoles();
    if (roles.own || (roles.kinds.length === 0 && !roles.overrides)) {
      notPermitted();
    }
    return roles;
  };
  const values = await formValues(request);
  const {
    intent = "",
    id = "",
    decision = "",
    reason = "",
    shown = "",
  } = values;
  const refused = (errors: Errors) =>
    data({ intent, errors, values } satisfies TimeOffFormResult, {
      status: 400,
    });
  const saved = { intent, ok: true } satisfies TimeOffFormResult;
  const timeOff = context.get(timeOffDataContext);
  const today = context.get(todayContext);
  const tooLong = (reasonField: "form" | "reason" = "form") =>
    reason.trim().length > mostReasonCharacters
      ? refused({
          [reasonField]: `Keep the reason to ${mostReasonCharacters} characters`,
        })
      : undefined;

  switch (intent) {
    case "add-time-off": {
      const offered = (await timeOff.workerPolicy(workerId))?.policy.types.find(
        ({ type }) => type.id === values.typeId,
      );
      // Absence recorded straight away is managing a Worker's time; Leave,
      // or anything needing approval, is deciding it.
      await may(
        offered &&
          offered.type.family === "absence" &&
          !offered.settings.approval
          ? "can_manage_time"
          : "can_decide_time",
      );
      if (values.open === "on") {
        const input = openAbsenceInput(workerId, values);
        if (!input.ok) return refused(input.errors);
        const result = await timeOff.addOpenAbsence(input.value, today, {
          recording: true,
        });
        if (result.ok) return saved;
        return refused(refusalText(result, offered?.type.name, "their"));
      }
      const input = timeOffInput(workerId, values);
      if (!input.ok) return refused(input.errors);
      const long = tooLong("reason");
      if (long) return long;
      const result = await timeOff.addTimeOff(input.value, today, {
        recording: { roles: await askRoles(), reason },
      });
      if (result.ok) return saved;
      return refused(refusalText(result, offered?.type.name, "their"));
    }
    case "decide-time-off": {
      const roles = await rolesToDecide();
      if (decision !== "approve" && decision !== "decline") {
        throw data(null, { status: 400 });
      }
      const long = tooLong();
      if (long) return long;
      const result = await timeOff.decideTimeOff(
        {
          id,
          workerId,
          shown,
          roles,
          reason,
          ...(decision === "approve"
            ? {
                decision: "approved",
                // What it's for as the Approver saw it (ADR 0103).
                ...(values.occasionVersion && {
                  occasionVersion: Number(values.occasionVersion),
                }),
              }
            : { decision: "declined" }),
        },
        today,
      );
      if (result.ok) return saved;
      const again = (form: string) => readAgain(intent, { form }, values);
      switch (result.failure) {
        case "notFound":
          throw data(null, { status: 404 });
        case "notRequested":
          return refused({ form: "It’s been decided already" });
        case "changed":
          return again(timeOffMessages.requestChanged);
        case "occasionChanged":
          return again(timeOffMessages.occasionChanged);
        case "reasonNeeded":
          return again(timeOffMessages.reasonNeeded);
        case "stepLeft":
          return again(stepLeftText(result));
      }
      return again(whyNotText(result.why, result.waitsFor));
    }
    case "decide-time-offs": {
      // "Approve all" or "Decline all" on an Arrival's card: each its own
      // decision, the rest decided when one can't be, and never an override.
      const roles = { ...(await rolesToDecide()), overrides: false };
      if (decision !== "approve" && decision !== "decline") {
        throw data(null, { status: 400 });
      }
      const ids = (values.ids ?? "").split(",").filter(Boolean);
      if (ids.length === 0) throw data(null, { status: 400 });
      const long = tooLong();
      if (long) return long;
      const showns = shown.split(",");
      const results = await timeOff.decideTimeOffs(
        ids.map((id, index) => ({
          id,
          workerId,
          shown: showns[index] ?? "",
          roles,
          ...(decision === "approve"
            ? { decision: "approved" as const }
            : { decision: "declined" as const, reason }),
        })),
        today,
      );
      const undecided: string[] = [];
      for (const [index, result] of results.entries()) {
        if (result.ok) continue;
        const found = await timeOff.ownTimeOff(workerId, ids[index]!, today);
        undecided.push(undecidedText(found?.timeOff, result));
      }
      return undecided.length > 0 ? { ...saved, undecided } : saved;
    }
    case "preview-change-time-off":
    case "change-time-off": {
      await may("can_decide_time");
      if (values.open === "on") {
        const start = openStartInput(values);
        if (!start.ok) return refused(start.errors);
        const result = await timeOff.correctOpenAbsence(
          { ...start.value, id, workerId },
          today,
        );
        if (result.ok) return saved;
        return refused(refusalText(result, undefined, "their"));
      }
      const span = spanInput(values);
      if (!span.ok) return refused(span.errors);
      const dryRun = intent === "preview-change-time-off";
      const long = tooLong("reason");
      if (long) return long;
      const result = await timeOff.correctTimeOff(
        {
          ...span.value,
          id,
          workerId,
          shown: values.shown || null,
          roles: await askRoles(),
          reason,
        },
        today,
        { dryRun },
      );
      if (result.ok) return dryRun ? previewed(intent, result.value) : saved;
      const typeName = (await timeOff.ownTimeOff(workerId, id, today))?.timeOff
        .typeName;
      const errors = refusalText(result, typeName, "their");
      return result.failure === "changed"
        ? readAgain(intent, errors, values)
        : refused(errors);
    }
    case "cancel-time-off": {
      await may("can_decide_time");
      const long = tooLong();
      if (long) return long;
      const result = await timeOff.cancelTimeOff(
        { id, workerId, reason },
        today,
      );
      if (result.ok) return saved;
      if (result.failure === "notFound") throw data(null, { status: 404 });
      return refused({
        form: "Only Approved or Recorded Time off can be cancelled: decline a request",
      });
    }
    case "edit-arrival":
    case "edit-occasion": {
      // An Approver, or the Worker on their own page, an Administrator
      // who is the Worker counting as the Worker.
      const [decides, owns] = await askFga(context, (asker) =>
        Promise.all([
          asker.check(`worker:${workerId}`, "can_decide_time", {
            mutation: true,
          }),
          ownsWorker(asker, workerId),
        ]),
      );
      if (!decides && !owns) notPermitted();
      const edit =
        intent === "edit-arrival" ? editArrivalAction : editOccasionAction;
      return edit(context, workerId, values, decides ? "approver" : "worker");
    }
    case "end-time-off": {
      await may("can_manage_time");
      const end = endInput(values);
      if (!end.ok) return refused(end.errors);
      const result = await timeOff.endOpenAbsence(
        { ...end.value, id, workerId },
        today,
      );
      if (result.ok) return saved;
      return refused(endRefusalText(result, "their"));
    }
    default:
      throw data(null, { status: 400 });
  }
}
