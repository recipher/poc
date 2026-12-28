// Who may see which Legal Entities, for a loader: the data layer's rules
// (`app/data/legal-entity-access.server.ts`), asked as the request's User,
// with Not permitted for a page they may not see.
import type { Viewable } from "@poc/fga";
import { askFga } from "@poc/fga/react-router.server";
import type { RouterContextProvider } from "react-router";

import {
  type LegalEntityView,
  legalEntityViewAs,
  type ListFilter,
  listFilterAs,
  type Within,
  workersViewableOf,
} from "../data/legal-entity-access.server";
import { entitiesDataContext } from "../data/legal-entities.server";
import { notPermitted } from "./fga.server";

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
 * What a list of Legal Entities shows the request's User: the data layer's
 * `listFilterAs`, for the search to filter by. Throws a 503 when FGA
 * doesn't answer, never a "none".
 */
export function listFilter(
  context: Readonly<RouterContextProvider>,
): Promise<ListFilter> {
  const entities = context.get(entitiesDataContext);
  return askFga(context, (asker) => listFilterAs(entities, asker));
}

/**
 * How the request's User sees the Legal Entity `id`, belonging to the
 * Account `accountId`, or Internal (`null`): whole, for an Administrator
 * and anyone with `can_view_legal_entities` on its Account; else the part
 * their Accounts' Employer of record shows them (ADR 0064), or the Payroll
 * providers they're a member of (ADR 0110). Throws Not permitted, the 403
 * the root's error boundary shows as `NotPermitted`, to anyone else. For
 * its page and each of its tabs, by its address too, which then leave out,
 * or refuse, what that part doesn't have.
 */
export function requireLegalEntityView(
  context: Readonly<RouterContextProvider>,
  { id, accountId }: { id: string; accountId: string | null },
): Promise<LegalEntityView> {
  return requireView(context, accountId, {
    by: "legalEntity",
    legalEntityId: id,
  });
}

/**
 * How the request's User sees the Pay group `payGroupId`'s Schedules, its
 * Legal Entity belonging to the Account `accountId`, or Internal (`null`):
 * as `requireLegalEntityView` says of its Legal Entity, but as the Employer
 * of record only of the Accounts with a Worker, not Archived, in this Pay
 * group itself, and as a Payroll provider's member only while it runs this
 * Pay group, so never of its Legal Entity's other Pay groups. Throws Not
 * permitted to anyone else. For its Schedules tab, by its address too: its
 * other tabs are an Administrator's, and its Drafts are for those who see
 * it whole.
 */
export function requirePayGroupView(
  context: Readonly<RouterContextProvider>,
  { payGroupId, accountId }: { payGroupId: string; accountId: string | null },
): Promise<LegalEntityView> {
  return requireView(context, accountId, { by: "payGroup", payGroupId });
}

/** The data layer's `legalEntityViewAs`, with Not permitted for no view. */
async function requireView(
  context: Readonly<RouterContextProvider>,
  accountId: string | null,
  within: Within,
): Promise<LegalEntityView> {
  const entities = context.get(entitiesDataContext);
  const view = await askFga(context, (asker) =>
    legalEntityViewAs(entities, asker, accountId, within),
  );
  if (!view) notPermitted();
  return view;
}

/**
 * Of the Accounts `accountIds`, those whose Workers the request's User may
 * open in the Worker App, so whose names link there: the data layer's
 * `workersViewableOf`.
 */
export function workersViewable(
  context: Readonly<RouterContextProvider>,
  accountIds: readonly (string | null)[],
): Promise<(accountId: string | null) => boolean> {
  return askFga(context, (asker) => workersViewableOf(asker, accountIds));
}
