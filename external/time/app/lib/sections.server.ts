import { getUser } from "@poc/auth/react-router.server";
import { platform } from "@poc/fga";
import {
  askFga,
  notPermittedStatus,
  notPermittedStatusText,
} from "@poc/fga/react-router.server";
import { data, type RouterContextProvider } from "react-router";

import {
  timesheetDataContext,
  type TimesheetAccess,
} from "../data/timesheet.server";
import { type Sections, timeDataContext } from "../data/workers.server";

/** Each request's sections, asked once however many loaders want them. */
const asked = new WeakMap<object, Promise<Sections>>();

/**
 * Which of Time's sections the request's User has, by the data layer's rule
 * (`sections`), asked of FGA once a request. When FGA doesn't answer,
 * throws a 503 for the error boundary.
 */
export function sectionsOf(
  context: Readonly<RouterContextProvider>,
): Promise<Sections> {
  let sections = asked.get(context);
  if (!sections) {
    const timeData = context.get(timeDataContext);
    const { email } = getUser(context);
    sections = askFga(context, (asker) => timeData.sections(asker, email));
    asked.set(context, sections);
  }
  return sections;
}

/**
 * The User's own Worker and who may see and write their Timesheet, for My
 * timesheet (ADR 0075): none when they own no Worker, or their Timesheet
 * isn't shown, Off with nothing recorded.
 */
export async function myTimesheetOf(
  context: Readonly<RouterContextProvider>,
): Promise<{ workerId: string; access: TimesheetAccess } | undefined> {
  const { myTime } = await sectionsOf(context);
  if (!myTime) return undefined;
  const access = await context.get(timesheetDataContext).access(myTime);
  return access?.shown ? { workerId: myTime, access } : undefined;
}

/**
 * Not permitted: the 403 the root's error boundary shows as `NotPermitted`,
 * for a section that isn't the request's User's.
 */
export function notPermitted(): never {
  throw data(null, {
    status: notPermittedStatus,
    statusText: notPermittedStatusText,
  });
}

/**
 * Throws {@link notPermitted} unless the request's User has Policies, an
 * Administrator's alone: for every loader under it, by its address too.
 */
export async function requirePolicies(
  context: Readonly<RouterContextProvider>,
): Promise<void> {
  if (!(await sectionsOf(context)).policies) notPermitted();
}

/**
 * The same, for an action that writes Types or Policies: asked afresh with
 * `HIGHER_CONSISTENCY` (ADR 0036), so a former Administrator can't act
 * while FGA's reads lag. Throws a 503 when FGA doesn't answer.
 */
export async function requireAdministratorToWrite(
  context: Readonly<RouterContextProvider>,
): Promise<void> {
  const administrator = await askFga(context, (asker) =>
    asker.check(platform, "administrator", { mutation: true }),
  );
  if (!administrator) notPermitted();
}
