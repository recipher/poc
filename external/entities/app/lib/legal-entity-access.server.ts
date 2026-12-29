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

export function viewableAccounts(
  context: Readonly<RouterContextProvider>,
): Promise<Viewable> {
  const entities = context.get(entitiesDataContext);
  return askFga(context, (asker) => entities.viewableAccounts(asker));
}

export function listFilter(
  context: Readonly<RouterContextProvider>,
): Promise<ListFilter> {
  const entities = context.get(entitiesDataContext);
  return askFga(context, (asker) => listFilterAs(entities, asker));
}

export function requireLegalEntityView(
  context: Readonly<RouterContextProvider>,
  { id, accountId }: { id: string; accountId: string | null },
): Promise<LegalEntityView> {
  return requireView(context, accountId, {
    by: "legalEntity",
    legalEntityId: id,
  });
}

export function requirePayGroupView(
  context: Readonly<RouterContextProvider>,
  { payGroupId, accountId }: { payGroupId: string; accountId: string | null },
): Promise<LegalEntityView> {
  return requireView(context, accountId, { by: "payGroup", payGroupId });
}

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

export function workersViewable(
  context: Readonly<RouterContextProvider>,
  accountIds: readonly (string | null)[],
): Promise<(accountId: string | null) => boolean> {
  return askFga(context, (asker) => workersViewableOf(asker, accountIds));
}
