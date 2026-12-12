// Who may see which Legal Entities (ADR 0062). An Administrator sees every
// one. Anyone else past the App gate, an Account's Owner or Payroll
// manager, sees only the Legal Entities of the Accounts they hold
// `can_view_legal_entities` on, and so never an Internal one, which belongs
// to no Account.
import { type Viewable, platform } from "@poc/fga";
import {
  askFga,
  notPermittedStatus,
  notPermittedStatusText,
} from "@poc/fga/react-router.server";
import { data, type RouterContextProvider } from "react-router";

import { entitiesDataContext } from "../data/legal-entities.server";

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
  const viewable = await askFga(
    context,
    async (asker) =>
      (await asker.check(platform, "administrator")) ||
      (accountId !== null &&
        (await asker.check(`account:${accountId}`, "can_view_legal_entities"))),
  );
  if (viewable) return;
  throw data(null, {
    status: notPermittedStatus,
    statusText: notPermittedStatusText,
  });
}
