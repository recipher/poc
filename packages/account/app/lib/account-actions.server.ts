import type { AskOptions } from "@poc/fga";
import { askFga, recordActions } from "@poc/fga/react-router.server";
import type { RouterContextProvider } from "react-router";

/**
 * What an Account's page and its edit form offer, asked together, in one
 * BatchCheck with `can_view`: Edit, Archive or Restore, and changing the
 * Owner.
 */
export const accountPageActions = [
  "can_edit",
  "can_archive",
  "can_change_owner",
] as const;

/** What a User may do with an Account: the page's actions, and adding Workers to it. */
type AccountAction = (typeof accountPageActions)[number] | "can_add_worker";

/**
 * What the request's User may do with the Account `id`, by relation. Throws
 * Not found for an Account they may not view, Archived or not, and a 503
 * when FGA doesn't answer. An action passes `{ mutation: true }`.
 */
export function accountActions<R extends AccountAction>(
  context: Readonly<RouterContextProvider>,
  id: string,
  relations: readonly R[],
  options?: AskOptions,
): Promise<Record<R, boolean>> {
  return recordActions(context, `account:${id}`, relations, options);
}

/**
 * Throws Not found unless the request's User may view the Account `id`: a
 * tab's loader checks the Account itself, as a tab's data can be asked for
 * without the page's (`?_routes=`).
 */
export async function viewableAccount(
  context: Readonly<RouterContextProvider>,
  id: string,
): Promise<void> {
  await accountActions(context, id, []);
}

/**
 * Whether the request's User may create Accounts: `can_create` on
 * `app:account`. Throws a 503 when FGA doesn't answer.
 */
export function mayCreateAccounts(
  context: Readonly<RouterContextProvider>,
  options?: AskOptions,
): Promise<boolean> {
  return askFga(context, (asker) =>
    asker.check("app:account", "can_create", options),
  );
}
