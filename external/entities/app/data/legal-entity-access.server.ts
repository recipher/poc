// Who may see which Legal Entities (ADR 0062), asked as an asker's User, so
// a page's loader and a Tool keep one rule. An Administrator sees every
// one. Anyone else past the App gate, an Account's Owner or Payroll
// manager, sees the Legal Entities of the Accounts they hold
// `can_view_legal_entities` on, and an Internal one only as the Employer of
// record of one of those Accounts' EOR workers (ADR 0064), while Entities'
// Copy of Workers holds one there. Each throws `FgaUnavailable` when FGA
// doesn't answer, never a "no".
import { type AskOptions, type Asker, platform, type Viewable } from "@poc/fga";

import type { PayGroup } from "../lib/pay-groups.ts";
import type {
  AccountListing,
  BelongsTo,
  EntitiesData,
} from "./legal-entities.server.ts";
import type { PaidBy } from "./workers.server.ts";

/**
 * Whether `asker`'s User is an Administrator: `administrator` on
 * `platform:poc`. Pass `{ mutation: true }` before a write.
 */
export const isAdministratorAs = (asker: Asker, options?: AskOptions) =>
  asker.check(platform, "administrator", options);

/**
 * Whether `asker`'s User may view a Legal Entity belonging to the Account
 * `accountId`: an Administrator may view every one, whatever FGA holds of
 * the Account; anyone else needs `can_view_legal_entities` on it, so never
 * sees an Internal one (`null`) this way.
 */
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
 * How a User sees a Legal Entity: as anyone who may view it does, or as the
 * Employer of record of the Accounts `accounts`, whose Workers alone they
 * see.
 */
export type LegalEntityView =
  { employerOfRecord: false } | { employerOfRecord: true; accounts: string[] };

/**
 * Where an Employer of record's Accounts have the Workers they're let in
 * by: a Legal Entity, or a Pay group, as a Tool is asked by them.
 */
export type Within = Exclude<PaidBy, { by: "account" }>;

/**
 * How `asker`'s User sees a Legal Entity belonging to the Account
 * `accountId`, or Internal (`null`), or `undefined` if they may not: as
 * {@link legalEntitiesViewableOf} says, and, on an Internal one, anyone
 * else with `can_view_legal_entities` on an Account that Entities' Copy of
 * Workers, read live, shows has a Worker, not Archived, in `within`, as
 * those Accounts' Employer of record (ADR 0064). Their Accounts come from
 * the cached ListObjects filter (ADR 0035), each confirmed by a live Check,
 * so that access ends at the next request once the Copy, or FGA, says so.
 */
/**
 * {@link legalEntityViewAs} for `legalEntity`, as its page asks: by whom it
 * belongs to, and the Workers its Pay groups pay.
 */
export const legalEntityViewOf = (
  entities: Pick<EntitiesData, "viewableAccounts" | "employingAccounts">,
  asker: Asker,
  legalEntity: { id: string; belongsTo: { id: string } | null },
) =>
  legalEntityViewAs(entities, asker, legalEntity.belongsTo?.id ?? null, {
    by: "legalEntity",
    legalEntityId: legalEntity.id,
  });

export async function legalEntityViewAs(
  entities: Pick<EntitiesData, "viewableAccounts" | "employingAccounts">,
  asker: Asker,
  accountId: string | null,
  within: Within,
): Promise<LegalEntityView | undefined> {
  if (accountId !== null) {
    return (await legalEntitiesViewableOf(asker, accountId))
      ? { employerOfRecord: false }
      : undefined;
  }
  if (await isAdministratorAs(asker)) return { employerOfRecord: false };
  const viewable = await entities.viewableAccounts(asker);
  // Only an Administrator sees every Account, and they've been let in.
  if (viewable === "all") return undefined;
  const employing = await entities.employingAccounts(within, viewable);
  const confirmed = await Promise.all(
    employing.map((id) =>
      asker.check(`account:${id}`, "can_view_legal_entities"),
    ),
  );
  const accounts = employing.filter((_, index) => confirmed[index]);
  return accounts.length === 0
    ? undefined
    : { employerOfRecord: true, accounts };
}

/**
 * Whether the Legal Entities list may be filtered to `belongsTo` for a User
 * whose Accounts are `viewable`, `accounts` being Entities' Copy of them
 * (`listAccounts(viewable)`): an Account only if it's one of theirs, and
 * Internal only for an Administrator, who sees every Account.
 */
export function offersBelongsTo(
  belongsTo: BelongsTo,
  viewable: Viewable,
  accounts: readonly AccountListing[],
): boolean {
  return belongsTo === "internal"
    ? viewable === "all"
    : accounts.some(({ id }) => id === belongsTo);
}

/**
 * The Pay groups of the Legal Entity `legalEntityId` a User with `view` of
 * it may see, in `listPayGroups`' order: every one, Archived ones too, for
 * anyone who may view it; for its Employer of record's Accounts, only those
 * one of their Workers, not Archived, is in, the ones its Workers tab and
 * Schedules show them (ADR 0064).
 */
export async function listPayGroupsSeenAs(
  entities: Pick<EntitiesData, "listPayGroups" | "listLegalEntityWorkers">,
  view: LegalEntityView,
  legalEntityId: string,
): Promise<PayGroup[]> {
  const payGroups = await entities.listPayGroups(legalEntityId);
  if (!view.employerOfRecord) return payGroups;
  const { payGroups: paying } = await entities.listLegalEntityWorkers(
    legalEntityId,
    { accounts: view.accounts },
  );
  const seen = new Set(paying.map(({ id }) => id));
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
