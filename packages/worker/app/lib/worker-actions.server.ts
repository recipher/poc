import { type AskOptions, FgaUnavailable, platform } from "@poc/fga";
import { askFga, fgaContext } from "@poc/fga/react-router.server";
import type { RouterContextProvider } from "react-router";

import { legalEntitiesViewableBy } from "../data/legal-entities-viewable.server";

export const workerPageActions = [
  "can_edit",
  "can_change_email",
  "can_change_account",
  "can_archive",
] as const;

export const workerEditActions = [...workerPageActions, "owner"] as const;

/**
 * Whether the User may change a Worker's Start date, Service date and
 * Leaving date, from what FGA answered on the Worker: their Account's Owner or an
 * Administrator, the two `can_change_account` gives, not a Workforce
 * manager or an HR team member, and never the Worker themself, though
 * they're their Account's Owner too, as the dates decide their Entitlement
 * in Time.
 */
export function datesEditable(may: {
  can_change_account: boolean;
  owner: boolean;
}): boolean {
  return may.can_change_account && !may.owner;
}

/**
 * Whether the request's User may add a Worker to the Account `id`, or move
 * one to it: `can_add_worker`, asked with `HIGHER_CONSISTENCY`, as only an
 * action asks it. Throws a 503 when FGA doesn't answer.
 */
export function mayAddWorkerTo(
  context: Readonly<RouterContextProvider>,
  id: string,
): Promise<boolean> {
  return askFga(context, (asker) =>
    asker.check(`account:${id}`, "can_add_worker", { mutation: true }),
  );
}

/**
 * Whether the request's User is an Administrator, who alone may leave a
 * Worker with no Account. Pass `{ mutation: true }` from an action. Throws a
 * 503 when FGA doesn't answer.
 */
export function isAdministrator(
  context: Readonly<RouterContextProvider>,
  options?: AskOptions,
): Promise<boolean> {
  return askFga(context, (asker) =>
    asker.check(platform, "administrator", options),
  );
}

/** Throws a 503 when FGA doesn't answer. */
export function isHrTeamMember(
  context: Readonly<RouterContextProvider>,
): Promise<boolean> {
  return askFga(context, (asker) =>
    asker.check("app:worker", "hr_team_member"),
  );
}

/**
 * Whether the request's User may still view a Worker they have just saved,
 * asked live. FGA's silence is a yes: the save is in, so it mustn't look
 * like it failed.
 */
export async function stillViewable(
  context: Readonly<RouterContextProvider>,
  id: string,
): Promise<boolean> {
  try {
    return await context
      .get(fgaContext)
      .check(`worker:${id}`, "can_view", { mutation: true });
  } catch (error) {
    if (error instanceof FgaUnavailable) return true;
    throw error;
  }
}

/**
 * The Accounts of `ids` the request's User may view, so a Worker's Account
 * links to its page only for them. It accepts FGA's lag, as only a link
 * hangs on it. Throws a 503 when FGA doesn't answer.
 */
export async function viewableAccounts(
  context: Readonly<RouterContextProvider>,
  ids: readonly string[],
): Promise<string[]> {
  if (ids.length === 0) return [];
  const answers = await askFga(context, (asker) =>
    asker.checkEach(
      ids.map((id) => ({ object: `account:${id}`, relation: "can_view" })),
    ),
  );
  return ids.filter((_, i) => answers[i]);
}

/**
 * `legalEntitiesViewableBy` for the request's User. Throws a 503 when FGA
 * doesn't answer.
 */
export function legalEntitiesViewable(
  context: Readonly<RouterContextProvider>,
  accountIds: readonly (string | null)[],
): Promise<(string | null)[]> {
  return askFga(context, (asker) => legalEntitiesViewableBy(asker, accountIds));
}
