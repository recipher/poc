// Who may see which Legal Entities (ADR 0062). An Administrator sees every
// one. Anyone else past the App gate, an Account's Owner or Payroll
// manager, sees only the Legal Entities of the Accounts they hold
// `can_view_legal_entities` on, and so never an Internal one, which belongs
// to no Account.
import type { Viewable } from "@poc/fga";
import { askFga } from "@poc/fga/react-router.server";
import type { RouterContextProvider } from "react-router";

import { entitiesDataContext } from "../data/legal-entities.server";
import { isAdministrator, notPermitted } from "./fga.server";

/**
 * The Accounts whose Legal Entities the request's User may view, for a
 * list to filter by: `all` for an Administrator. Throws a 503 when FGA
 * doesn't answer and nothing is cached, never a "none".
 */
export function viewableAccounts(
  context: Readonly<RouterContextProvider>,
): Promise<Viewable> {
  const entities = context.get(entitiesDataContext);
  return askFga(context, (asker) => entities.viewableAccounts(asker));
}

/**
 * Throws Not permitted, the 403 the root's error boundary shows as
 * `NotPermitted`, unless the request's User may view a Legal Entity
 * belonging to the Account `accountId`: an Administrator may view every
 * one, as everywhere, whatever FGA holds of the Account; anyone else needs
 * `can_view_legal_entities` on it, so never sees an Internal one (`null`).
 * For every page of a Legal Entity, its Pay groups and its Schedules, by
 * its address too.
 */
export async function requireLegalEntityViewable(
  context: Readonly<RouterContextProvider>,
  accountId: string | null,
): Promise<void> {
  if (await isAdministrator(context)) return;
  const viewable =
    accountId !== null &&
    (await askFga(context, (asker) =>
      asker.check(`account:${accountId}`, "can_view_legal_entities"),
    ));
  if (!viewable) notPermitted();
}

/**
 * Of the Accounts `accountIds`, those whose Workers the request's User may
 * open in the Worker App, so whose names link there: every one for an
 * Administrator, else those they hold `can_view_workers` on, an Account's
 * Owner but not its Payroll manager. One Check per distinct Account. Never
 * Unallocated (`null`), whose Workers only an Administrator opens.
 */
export async function workersViewable(
  context: Readonly<RouterContextProvider>,
  accountIds: readonly (string | null)[],
): Promise<(accountId: string | null) => boolean> {
  if (await isAdministrator(context)) return () => true;
  const distinct = [
    ...new Set(accountIds.filter((id): id is string => id !== null)),
  ];
  const viewable = await askFga(context, (asker) =>
    Promise.all(
      distinct.map((id) => asker.check(`account:${id}`, "can_view_workers")),
    ),
  );
  const accounts = new Set(distinct.filter((_, index) => viewable[index]));
  return (accountId) => accountId !== null && accounts.has(accountId);
}
