import type { AskOptions, Viewable } from "@poc/fga";
import { askFga } from "@poc/fga/react-router.server";
import type { RouterContextProvider } from "react-router";

import {
  type LegalEntityView,
  legalEntityViewAs,
  type ListFilter,
  listFilterAs,
  mayManageAs,
  paidWorkersSeenAs,
  type Within,
  workersViewableOf,
} from "../data/legal-entity-access.server";
import { entitiesDataContext } from "../data/legal-entities.server";
import { notPermitted } from "./fga.server";

export function paidWorkersSeen(
  context: Readonly<RouterContextProvider>,
  view: LegalEntityView,
  accountId: string | null,
): Promise<Viewable | undefined> {
  const entities = context.get(entitiesDataContext);
  return askFga(context, (asker) =>
    paidWorkersSeenAs(entities, asker, view, accountId),
  );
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

/**
 * Whether the request's User may manage `within` now, as {@link mayManageAs}
 * says of the team operating it: `false` for one that doesn't exist, but to
 * an Administrator. For a page that is a manager's alone.
 */
export async function mayManage(
  context: Readonly<RouterContextProvider>,
  within: Within,
  options?: AskOptions,
): Promise<boolean> {
  const operationsTeamId = await context
    .get(entitiesDataContext)
    .operatingTeam(within);
  return askFga(context, (asker) =>
    mayManageAs(asker, operationsTeamId, options),
  );
}

export async function requireManager(
  context: Readonly<RouterContextProvider>,
  within: Within,
  options?: AskOptions,
): Promise<void> {
  if (!(await mayManage(context, within, options))) notPermitted();
}

export function workersViewable(
  context: Readonly<RouterContextProvider>,
  accountIds: readonly (string | null)[],
): Promise<(accountId: string | null) => boolean> {
  return askFga(context, (asker) => workersViewableOf(asker, accountIds));
}
