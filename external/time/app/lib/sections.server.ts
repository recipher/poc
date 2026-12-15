import { getUser } from "@poc/auth/react-router.server";
import { platform, type Viewable } from "@poc/fga";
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
import { timeDataContext } from "../data/workers.server";

/** Which of Time's sections the request's User has. */
export interface Sections {
  /** The id of the User's own Worker, whose time is My time off, if they own one. */
  myTime: string | undefined;
  /** Whether they may manage another Worker's time, or are an Administrator. */
  team: boolean;
  /** Whether they're an Administrator. */
  policies: boolean;
  /**
   * The Workers whose time they may manage, their own included, from
   * `can_manage_time`'s list: `"all"` for an Administrator, whose isn't
   * asked.
   */
  managed: Viewable;
}

/** Each request's sections, asked once however many loaders want them. */
const asked = new WeakMap<object, Promise<Sections>>();

/**
 * Which of Time's sections the request's User has (ADR 0071), asked of FGA
 * once a request:
 *
 * - **My time off**: the Worker in Time's Copy with the User's email that FGA
 *   says they're `owner` of. An Administrator's Worker is found the same
 *   way, as their lists aren't asked.
 * - **Team**: an Administrator, or a User whose `can_manage_time` list
 *   (ListObjects, cached per User, ADR 0035) has a Worker other than their
 *   own. An Account Owner who is their Account's one Worker has none.
 * - **Policies**: an Administrator.
 *
 * When FGA doesn't answer, throws a 503 for the error boundary.
 */
export function sectionsOf(
  context: Readonly<RouterContextProvider>,
): Promise<Sections> {
  let sections = asked.get(context);
  if (!sections) {
    sections = ask(context);
    asked.set(context, sections);
  }
  return sections;
}

async function ask(
  context: Readonly<RouterContextProvider>,
): Promise<Sections> {
  const timeData = context.get(timeDataContext);
  const { email } = getUser(context);
  const candidates = await timeData.workerIdsByEmail(email);
  return askFga(context, async (asker) => {
    const [administrator, owned] = await Promise.all([
      asker.check(platform, "administrator"),
      ownedOf(candidates, (id) => asker.check(`worker:${id}`, "owner")),
    ]);
    if (administrator) {
      return {
        myTime: owned[0],
        team: true,
        policies: true,
        managed: "all" as const,
      };
    }
    const managed = await timeData.managedWorkers(asker);
    const team = managed === "all" || managed.some((id) => !owned.includes(id));
    return { myTime: owned[0], team, policies: false, managed };
  });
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

/** Those of `ids`, in order, whose Worker `owns` says the User owns. */
async function ownedOf(
  ids: readonly string[],
  owns: (id: string) => Promise<boolean>,
) {
  const answers = await Promise.all(ids.map(owns));
  return ids.filter((_, i) => answers[i]);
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
