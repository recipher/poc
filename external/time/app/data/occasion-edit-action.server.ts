import { data, type RouterContextProvider } from "react-router";

import { isIsoDate } from "../lib/days";
import {
  caseKeptStart,
  occasionKeptText,
  type OccasionRole,
} from "../lib/occasions";
import { timeOffMessages, type TimeOffFormResult } from "../lib/time-off-forms";
import { timeOffDataContext } from "./time-off.server";

/**
 * Changes what the Worker `workerId`'s leave is for as the "Change what it's
 * for" form's `values` say (`edit-occasion`): its `occasionDate`, and the
 * Case picked in `occasionCase`, blank or not sent where that stays. As
 * `role`, who the page has asked FGA afresh the User is. A change of nothing
 * is saved; nothing is announced (ADR 0103).
 */
export async function editOccasionAction(
  context: Readonly<RouterContextProvider>,
  workerId: string,
  values: Record<string, string>,
  role: OccasionRole,
) {
  const { intent = "", id = "", occasionDate = "", occasionCase = "" } = values;
  const refused = (
    errors: Extract<TimeOffFormResult, { errors: unknown }>["errors"],
  ) =>
    data({ intent, errors, values } satisfies TimeOffFormResult, {
      status: 400,
    });
  if (!isIsoDate(occasionDate)) {
    return refused({ occasionDate: timeOffMessages.occasionDate });
  }
  const result = await context.get(timeOffDataContext).editOccasion(
    {
      id,
      workerId,
      date: occasionDate,
      ...(occasionCase && { caseName: occasionCase }),
    },
    role,
  );
  if (result.ok || result.failure === "unchanged") {
    return { intent, ok: true } satisfies TimeOffFormResult;
  }
  switch (result.failure) {
    case "notFound":
      throw data(null, { status: 404 });
    case "workerArchived":
    case "notAllowed":
      return refused({
        form: occasionKeptText({
          role,
          archived: result.failure === "workerArchived",
        }),
      });
    case "caseNotFound":
    case "noCases":
      return refused({
        occasionCase: "That isn’t one of the choices any more: choose another",
      });
    case "notPerOccasion":
    case "unitDiffers":
      return refused({
        form: `${caseKeptStart}, as its Type counts differently: only its date can`,
      });
  }
}
