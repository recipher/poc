// Who may see which Legal Entities (ADR 0062). An Administrator sees every
// one. Anyone else past the App gate, an Account's Owner or Payroll
// manager, sees the Legal Entities of the Accounts they hold
// `can_view_legal_entities` on, and an Internal one only as the Employer of
// record of one of those Accounts' EOR workers (ADR 0064): its overview,
// those Workers, and the Live Schedules of the Pay groups they're in, while
// Entities' Copy of Workers holds one there.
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
 * For every page of a Legal Entity and its Pay groups, by its address
 * too, but its overview and Workers tab, and its Pay groups' Schedules,
 * which its Employer of record's Accounts see too (`requireLegalEntityView`,
 * `requirePayGroupView`).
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
 * How the request's User sees a Legal Entity: as anyone who may view it
 * does, or as the Employer of record of the Accounts `accounts`, whose
 * Workers alone they see.
 */
export type LegalEntityView =
  { employerOfRecord: false } | { employerOfRecord: true; accounts: string[] };

/**
 * How the request's User sees the Legal Entity `id`, belonging to the
 * Account `accountId`, or Internal (`null`): an Administrator, and anyone
 * with `can_view_legal_entities` on its Account, as anyone may view it; on
 * an Internal one, anyone else with `can_view_legal_entities` on an Account
 * that Entities' Copy of Workers, read live, shows has a Worker, not
 * Archived, in one of its Pay groups, as those Accounts' Employer of record
 * (ADR 0064). Throws Not permitted, as `requireLegalEntityViewable` does,
 * to anyone else. For its overview and its Workers tab, by its address
 * too; every other page of it stays `requireLegalEntityViewable`'s.
 */
export function requireLegalEntityView(
  context: Readonly<RouterContextProvider>,
  { id, accountId }: { id: string; accountId: string | null },
): Promise<LegalEntityView> {
  return requireView(context, accountId, { legalEntityId: id });
}

/**
 * How the request's User sees the Pay group `payGroupId`'s Schedules, its
 * Legal Entity belonging to the Account `accountId`, or Internal (`null`):
 * as `requireLegalEntityView` says of its Legal Entity, but on an Internal
 * one as the Employer of record only of the Accounts with a Worker, not
 * Archived, in this Pay group itself, so never of its Legal Entity's other
 * Pay groups (ADR 0064). Throws Not permitted to anyone else. For its
 * Schedules tab, by its address too, its Live Schedules alone: its other
 * tabs, and its Drafts, are an Administrator's.
 */
export function requirePayGroupView(
  context: Readonly<RouterContextProvider>,
  { payGroupId, accountId }: { payGroupId: string; accountId: string | null },
): Promise<LegalEntityView> {
  return requireView(context, accountId, { payGroupId });
}

/** Where an Employer of record's Accounts have the Workers they're let in by. */
type Within = { legalEntityId: string } | { payGroupId: string };

/**
 * `requireLegalEntityView` and `requirePayGroupView`, for a Legal Entity
 * belonging to the Account `accountId`, or Internal (`null`), whose
 * Employer of record's Accounts are those with a Worker in `within`.
 */
async function requireView(
  context: Readonly<RouterContextProvider>,
  accountId: string | null,
  within: Within,
): Promise<LegalEntityView> {
  if (accountId !== null) {
    await requireLegalEntityViewable(context, accountId);
    return { employerOfRecord: false };
  }
  if (await isAdministrator(context)) return { employerOfRecord: false };
  const accounts = await employerOfRecordFor(context, within);
  if (accounts.length === 0) notPermitted();
  return { employerOfRecord: true, accounts };
}

/**
 * The Accounts the request's User holds `can_view_legal_entities` on that
 * have a Worker, not Archived, in `within`, as Entities' Copy of Workers
 * holds them now. Their Accounts come from the cached ListObjects filter
 * (ADR 0035), each confirmed by a live Check, so that access ends at the
 * next request once the Copy, or FGA, says so.
 */
async function employerOfRecordFor(
  context: Readonly<RouterContextProvider>,
  within: Within,
): Promise<string[]> {
  const entities = context.get(entitiesDataContext);
  const viewable = await viewableAccounts(context);
  // Only an Administrator sees every Account, and they've been let in.
  if (viewable === "all") return [];
  const employing = await entities.employingAccounts(within, viewable);
  const confirmed = await askFga(context, (asker) =>
    Promise.all(
      employing.map((id) =>
        asker.check(`account:${id}`, "can_view_legal_entities"),
      ),
    ),
  );
  return employing.filter((_, index) => confirmed[index]);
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
