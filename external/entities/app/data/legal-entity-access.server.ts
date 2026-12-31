// Who may see which Legal Entities (ADR 0062), asked as an asker's User, so
// a page's loader and a Tool keep one rule. An Administrator sees every
// one. An Account's Owner or Payroll manager, or an Account team member who
// covers it (ADR 0123), sees the Legal Entities of the Accounts they hold
// `can_view_legal_entities` on, and an Internal one only as the Employer of
// record of one of those Accounts' EOR workers (ADR 0064), while Entities'
// Copy of Workers holds one there. A Payroll
// provider's member sees part of the Legal Entities it runs, or runs a Pay
// group of, now (ADR 0110). A Payroll team's member manages the Legal
// Entities it operates now, so sees all of each (ADR 0127). Someone who is
// several of these sees what any of them lets them. Each throws `FgaUnavailable` when FGA
// doesn't answer, never a "no".
import {
  type AskOptions,
  type Asker,
  canManageLegalEntities,
  canViewPaidWorkers,
  platform,
  type Viewable,
} from "@poc/fga";

import type { PayGroup } from "../lib/pay-groups.ts";
import type {
  AccountListing,
  BelongsTo,
  EntitiesData,
} from "./legal-entities.server.ts";
import type { PaidBy } from "./workers.server.ts";

export const isAdministratorAs = (asker: Asker, options?: AskOptions) =>
  asker.check(platform, "administrator", options);

/**
 * The one rule for who may manage a Legal Entity (ADR 0127): an
 * Administrator, or whoever holds `can_manage_legal_entities` on the
 * Operations team operating it now, `operationsTeamId`. One with no team
 * (`null`) is an Administrator's alone. Ask with `{ mutation: true }` before
 * a write.
 */
export async function mayManageAs(
  asker: Asker,
  operationsTeamId: string | null,
  options?: AskOptions,
): Promise<boolean> {
  if (await isAdministratorAs(asker, options)) return true;
  return (
    operationsTeamId !== null &&
    (await asker.check(
      `operations_team:${operationsTeamId}`,
      canManageLegalEntities,
      options,
    ))
  );
}

export async function legalEntitiesViewableOf(
  asker: Asker,
  accountId: string | null,
): Promise<boolean> {
  if (await isAdministratorAs(asker)) return true;
  return (
    accountId !== null &&
    (await asker.check(`account:${accountId}`, "can_view_legal_entities"))
  );
}

/**
 * How a User sees a Legal Entity or a Pay group: whole, as anyone who may
 * view it does, or the part one or both of these let them see: as its
 * Employer of record, the Workers of the Accounts `accounts` (ADR 0064),
 * and as a member of the Payroll providers `payrollProviders`, what they
 * run (ADR 0110). At least one of the two has something in it.
 *
 * Whoever sees it whole `manages` it, as {@link mayManageAs} says, or sees it
 * `byAccount`, for viewing its Account's Legal Entities, or both. Only the
 * latter may open the Account.
 */
export type LegalEntityView =
  | { whole: true; manages: boolean; byAccount: boolean }
  | { whole: false; accounts: string[]; payrollProviders: string[] };

/** By which of their roles a User sees a Legal Entity or a Pay group. */
export interface SeenAs {
  /** As anyone who may view it: all of it, but what only managing it shows. */
  whole: boolean;
  /** As an Administrator, or a member of the Payroll team operating it. */
  manages: boolean;
  /** As someone who may view its Account's Legal Entities. */
  byAccount: boolean;
  /** As someone whose Accounts' Workers it employs. */
  employerOfRecord: boolean;
  /** As a member of a Payroll provider that runs it, or a Pay group of it. */
  payrollProvider: boolean;
}

/** `view`, as its page is told it: by which roles, with no ids. */
export const seenAs = (view: LegalEntityView): SeenAs => ({
  whole: view.whole,
  manages: view.whole && view.manages,
  byAccount: view.whole && view.byAccount,
  employerOfRecord: !view.whole && view.accounts.length > 0,
  payrollProvider: !view.whole && view.payrollProviders.length > 0,
});

/**
 * The Accounts whose Workers `asker`'s User sees as paid by a Legal Entity,
 * or a Pay group, of the Account `accountId` (`null` for an Internal one)
 * that they have `view` of, or `undefined` if they may see none there. Every
 * one for whoever manages it (ADR 0127), and otherwise only
 * those they hold `can_view_paid_workers` on, which an Account team member
 * (ADR 0123) and a Payroll provider's member (ADR 0110) don't.
 */
export async function paidWorkersSeenAs(
  entities: Pick<EntitiesData, "paidWorkersViewable">,
  asker: Asker,
  view: LegalEntityView,
  accountId: string | null,
): Promise<Viewable | undefined> {
  if (view.whole && view.manages) return "all";
  if (await isAdministratorAs(asker)) return "all";
  const asked = view.whole
    ? accountId === null
      ? []
      : [accountId]
    : view.accounts;
  const allowed = await Promise.all(
    asked.map((id) => asker.check(`account:${id}`, canViewPaidWorkers)),
  );
  const confirmed = asked.filter((_, index) => allowed[index]);
  if (confirmed.length === 0) return undefined;
  return view.whole ? entities.paidWorkersViewable(asker) : confirmed;
}

/**
 * Whether the Workers tab, showing the Workers of `paidWorkers`, names every
 * Pay group `view` lets its User see: not while they're let in by an Account
 * whose Workers they may not see too, as an Account team member's, nor as a
 * Payroll provider's member.
 */
export const workersNamePayGroups = (
  view: LegalEntityView,
  paidWorkers: Viewable | undefined,
): boolean =>
  paidWorkers !== undefined &&
  !view.whole &&
  view.payrollProviders.length === 0 &&
  (paidWorkers === "all" ||
    view.accounts.every((id) => paidWorkers.includes(id)));

/**
 * Where an Employer of record's Accounts have the Workers they're let in
 * by, or a Payroll provider's members what it runs: a Legal Entity, or a
 * Pay group, as a Tool is asked by them.
 */
export type Within = Exclude<PaidBy, { by: "account" }>;

/** What {@link legalEntityViewAs} reads. */
type ViewReads = Pick<
  EntitiesData,
  | "viewableAccounts"
  | "employingAccounts"
  | "payrollProvidersRunning"
  | "operatingTeam"
>;

/**
 * {@link legalEntityViewAs} for `legalEntity`, as its page asks: by whom it
 * belongs to, the Workers its Pay groups pay, and who runs them.
 */
export const legalEntityViewOf = (
  entities: ViewReads,
  asker: Asker,
  legalEntity: { id: string; belongsTo: { id: string } | null },
) =>
  legalEntityViewAs(entities, asker, legalEntity.belongsTo?.id ?? null, {
    by: "legalEntity",
    legalEntityId: legalEntity.id,
  });

/**
 * How `asker`'s User sees `within`, of a Legal Entity belonging to the
 * Account `accountId`, or Internal (`null`), or `undefined` if they may
 * not: whole, as {@link mayManageAs} or {@link legalEntitiesViewableOf}
 * says; else as the
 * Employer of record of their Accounts, or as a member of a Payroll
 * provider that runs it, or both.
 */
export async function legalEntityViewAs(
  entities: ViewReads,
  asker: Asker,
  accountId: string | null,
  within: Within,
): Promise<LegalEntityView | undefined> {
  const [manages, byAccount] = await Promise.all([
    entities
      .operatingTeam(within)
      .then((operationsTeamId) => mayManageAs(asker, operationsTeamId)),
    legalEntitiesViewableOf(asker, accountId),
  ]);
  if (manages || byAccount) return { whole: true, manages, byAccount };
  const [accounts, payrollProviders] = await Promise.all([
    accountId === null ? accountsEmployedIn(entities, asker, within) : [],
    entities
      .payrollProvidersRunning(within)
      .then((ids) => payrollProvidersConfirmed(asker, ids)),
  ]);
  return accounts.length === 0 && payrollProviders.length === 0
    ? undefined
    : { whole: false, accounts, payrollProviders };
}

/**
 * The Accounts `asker`'s User has `can_view_legal_entities` on that
 * Entities' Copy of Workers, read live, shows have a Worker, not Archived,
 * in `within`, of an Internal Legal Entity: those it's the Employer of
 * record of (ADR 0064). Their Accounts come from the cached ListObjects
 * filter (ADR 0035), each confirmed by a live Check, so that access ends at
 * the next request once the Copy, or FGA, says so.
 */
async function accountsEmployedIn(
  entities: ViewReads,
  asker: Asker,
  within: Within,
): Promise<string[]> {
  const viewable = await entities.viewableAccounts(asker);
  // Only an Administrator sees every Account, and they've been let in.
  if (viewable === "all") return [];
  const employing = await entities.employingAccounts(within, viewable);
  const confirmed = await Promise.all(
    employing.map((id) =>
      asker.check(`account:${id}`, "can_view_legal_entities"),
    ),
  );
  return employing.filter((_, index) => confirmed[index]);
}

/**
 * Of the Payroll providers `ids`, those `asker`'s User may see the Legal
 * Entities of, as a member, each by a live Check: an Archived one's
 * members hold nothing in FGA (ADR 0110).
 */
export async function payrollProvidersConfirmed(
  asker: Asker,
  ids: readonly string[],
): Promise<string[]> {
  const confirmed = await Promise.all(
    ids.map((id) =>
      asker.check(`payroll_provider:${id}`, "can_view_legal_entities"),
    ),
  );
  return ids.filter((_, index) => confirmed[index]);
}

/**
 * What the Legal Entities and Schedules lists show `asker`'s User, for
 * their searches to filter by: the Accounts whose Legal Entities they may
 * view (`all` for an Administrator), and the Payroll providers and Payroll
 * teams they're a member of, each adding to the others.
 */
export async function listFilterAs(
  entities: Pick<
    EntitiesData,
    "viewableAccounts" | "memberPayrollProviders" | "memberOperationsTeams"
  >,
  asker: Asker,
): Promise<ListFilter> {
  const [viewable, payrollProviders, operationsTeams] = await Promise.all([
    entities.viewableAccounts(asker),
    entities.memberPayrollProviders(asker),
    entities.memberOperationsTeams(asker),
  ]);
  return { viewable, payrollProviders, operationsTeams };
}

/**
 * The Operations teams whose Legal Entities a User manages, or `all` for an
 * Administrator, who manages one with no team too: {@link mayManageAs} for
 * many Legal Entities at once, which `legalEntityManagedBy` asks in SQL.
 */
export type ManagedTeams = Viewable;

export const managedTeamsIn = ({
  viewable,
  operationsTeams,
}: Pick<ListFilter, "viewable" | "operationsTeams">): ManagedTeams =>
  viewable === "all" ? "all" : [...operationsTeams];

/**
 * {@link managedTeamsIn} for `asker`'s User, each team confirmed by a live
 * Check: for a page, or a write with `{ mutation: true }`.
 */
export async function managedTeamsAs(
  entities: Pick<EntitiesData, "memberOperationsTeams">,
  asker: Asker,
  options?: AskOptions,
): Promise<ManagedTeams> {
  if (await isAdministratorAs(asker, options)) return "all";
  const listed = await entities.memberOperationsTeams(asker);
  const confirmed = await Promise.all(
    listed.map((id) =>
      asker.check(`operations_team:${id}`, canManageLegalEntities, options),
    ),
  );
  return listed.filter((_, index) => confirmed[index]);
}

/** What a list of Legal Entities is filtered by, as {@link listFilterAs} says. */
export interface ListFilter {
  viewable: Viewable;
  payrollProviders: readonly string[];
  /** The Payroll teams whose Legal Entities they manage (ADR 0127). */
  operationsTeams: readonly string[];
}

/** What the Legal Entities list's Belongs to offers a User. */
export interface BelongsToOffered {
  /**
   * Internal: to an Administrator, and to a member of a Payroll team that
   * operates an Internal Legal Entity.
   */
  internal: boolean;
  /**
   * The Accounts they view the Legal Entities of, and those with one that
   * their Payroll teams operate.
   */
  accounts: AccountListing[];
}

export function offersBelongsTo(
  belongsTo: BelongsTo,
  { internal, accounts }: BelongsToOffered,
): boolean {
  return belongsTo === "internal"
    ? internal
    : accounts.some(({ id }) => id === belongsTo);
}

/**
 * The Pay groups of the Legal Entity `legalEntityId` a User with `view` of
 * it may see, in `listPayGroups`' order: every one, Archived ones too, for
 * anyone who sees it whole; for its Employer of record's Accounts, those
 * one of their Workers, not Archived, is in, the ones its Workers tab and
 * Schedules show them (ADR 0064); and for a Payroll provider's members,
 * those it runs now, Archived ones too (ADR 0110).
 */
export async function listPayGroupsSeenAs(
  entities: Pick<
    EntitiesData,
    "listPayGroups" | "listLegalEntityWorkers" | "payGroupsRunBy"
  >,
  view: LegalEntityView,
  legalEntityId: string,
): Promise<PayGroup[]> {
  if (view.whole) return entities.listPayGroups(legalEntityId);
  const [payGroups, paying, run] = await Promise.all([
    entities.listPayGroups(legalEntityId),
    view.accounts.length === 0
      ? []
      : entities
          .listLegalEntityWorkers(legalEntityId, { accounts: view.accounts })
          .then(({ payGroups }) => payGroups.map(({ id }) => id)),
    entities.payGroupsRunBy(legalEntityId, view.payrollProviders),
  ]);
  const seen = new Set([...paying, ...run]);
  return payGroups.filter(({ id }) => seen.has(id));
}

/**
 * Of the Accounts `accountIds`, those whose Workers `asker`'s User may
 * open in the Worker App, so whose names link there: every one for an
 * Administrator, else those they hold `can_view_workers` on, an Account's
 * Owner but not its Payroll manager. One Check per distinct Account. Never
 * Unallocated (`null`), whose Workers only an Administrator opens.
 */
export async function workersViewableOf(
  asker: Asker,
  accountIds: readonly (string | null)[],
): Promise<(accountId: string | null) => boolean> {
  if (await isAdministratorAs(asker)) return () => true;
  const distinct = [
    ...new Set(accountIds.filter((id): id is string => id !== null)),
  ];
  const viewable = await Promise.all(
    distinct.map((id) => asker.check(`account:${id}`, "can_view_workers")),
  );
  const accounts = new Set(distinct.filter((_, index) => viewable[index]));
  return (accountId) => accountId !== null && accounts.has(accountId);
}
