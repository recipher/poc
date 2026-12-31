import type { AskOptions, Viewable } from "@poc/fga";
import { askFga } from "@poc/fga/react-router.server";
import type { RouterContextProvider } from "react-router";

import {
  type LegalEntityView,
  legalEntityViewAs,
  type ListFilter,
  type ManagedTeams,
  listFilterAs,
  managedTeamsAs,
  managedTeamsIn,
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
 * Lets on whoever may manage the Legal Entity `id` now, as {@link mayManageAs}
 * says of the team operating it, and refuses anyone else, for one that
 * doesn't exist too. Pass `{ mutation: true }` from an action, so a former
 * member can't act while FGA's reads lag (ADR 0036).
 */
export function requireLegalEntityManager(
  context: Readonly<RouterContextProvider>,
  id: string,
  options?: AskOptions,
): Promise<void> {
  return requireManager(
    context,
    { by: "legalEntity", legalEntityId: id },
    options,
  );
}

/** The same, for the Legal Entity of the Pay group `id`. */
export function requirePayGroupManager(
  context: Readonly<RouterContextProvider>,
  id: string,
  options?: AskOptions,
): Promise<void> {
  return requireManager(context, { by: "payGroup", payGroupId: id }, options);
}

/** Whether `teams` are any at all, so whoever manages theirs may generate. */
export const managesAny = (teams: ManagedTeams) =>
  teams === "all" || teams.length > 0;

/**
 * Whether the request's User may generate Schedules at all, to be offered the
 * form: an Administrator, or a member of a Payroll team, as a list has it.
 */
export async function mayGenerate(
  context: Readonly<RouterContextProvider>,
): Promise<boolean> {
  return managesAny(managedTeamsIn(await listFilter(context)));
}

/**
 * The teams whose Legal Entities the request's User manages, asked live, or
 * Not permitted for whoever has none.
 */
export async function requireManagedTeams(
  context: Readonly<RouterContextProvider>,
  options?: AskOptions,
): Promise<ManagedTeams> {
  const entities = context.get(entitiesDataContext);
  const teams = await askFga(context, (asker) =>
    managedTeamsAs(entities, asker, options),
  );
  if (!managesAny(teams)) notPermitted();
  return teams;
}

async function requireManager(
  context: Readonly<RouterContextProvider>,
  within: Within,
  options?: AskOptions,
): Promise<void> {
  const operationsTeamId = await context
    .get(entitiesDataContext)
    .operatingTeam(within);
  const manages = await askFga(context, (asker) =>
    mayManageAs(asker, operationsTeamId, options),
  );
  if (!manages) notPermitted();
}

export function workersViewable(
  context: Readonly<RouterContextProvider>,
  accountIds: readonly (string | null)[],
): Promise<(accountId: string | null) => boolean> {
  return askFga(context, (asker) => workersViewableOf(asker, accountIds));
}
