// Who may see which of Track's Pay runs (ADRs 0035, 0062, 0064), asked as
// an asker's User, so the pages and the Tools keep one rule. Visibility is
// by Pay group: every Pay run of a Pay group a User may see, they see.
//
// - An Administrator sees every one, and skips the lists' filter.
// - An Account's Owner or Payroll manager, or an Account team member who
//   covers it (ADR 0123), anyone else past the App gate, sees those of the
//   Legal Entities of the Accounts they hold `can_view_legal_entities` on,
//   Archived ones included, and those of an Internal Legal Entity's Pay
//   group while Track's Copy of Workers holds a Worker of one of those
//   Accounts there, not Archived: their Employer of record's.
//
// Lists take the Accounts from ListObjects, cached per User in Track's
// `list_cache` for 5 minutes and cleared by Account's Events. A Pay run's
// or Pay group's page asks live: a Check of its Account, or, on an
// Internal Legal Entity, of each Account employing a Worker there. So
// access ends at the next request once FGA or the Copy says so. Each throws
// `FgaUnavailable` when FGA doesn't answer and nothing is cached, never a
// "no".
//
// What a User sees of a Pay run they may see is split by `administrator`:
// only an Administrator sees Notes, Blocked and Skipped reasons, Authors
// and History (`withheld`).
import {
  type AskOptions,
  type Asker,
  canViewLegalEntities,
  platform,
} from "@poc/fga";
import { listCache } from "@poc/fga/server";
import { type Kysely, type RawBuilder, sql } from "kysely";

import type { DB } from "../../db/types.ts";

/**
 * Whom a list is for: an Administrator, who sees every Pay run, or anyone
 * else, who sees the Pay runs of `accounts`' Legal Entities and of their
 * EOR workers' Pay groups.
 */
export type Viewer =
  | { administrator: true }
  | { administrator: false; accounts: readonly string[] };

/** How a User sees a Pay run or Pay group they may see. */
export interface Seen {
  /** Whether they're an Administrator, who alone sees what's withheld. */
  administrator: boolean;
}

/**
 * Whether `asker`'s User is an Administrator: `administrator` on
 * `platform:poc`. Pass `{ mutation: true }` before a write.
 */
export const isAdministratorAs = (asker: Asker, options?: AskOptions) =>
  asker.check(platform, "administrator", options);

/**
 * Whom `asker`'s User's lists are for: an Administrator, from one Check, or
 * else the Accounts ListObjects gives for `can_view_legal_entities`,
 * cached in `db`'s `list_cache` (ADR 0035). Throws `FgaUnavailable` when
 * FGA doesn't answer and nothing is cached.
 */
export async function viewerOf(db: Kysely<DB>, asker: Asker): Promise<Viewer> {
  if (await isAdministratorAs(asker)) return { administrator: true };
  const accounts = await asker.listViewable("account", listCache(db), {
    relation: canViewLegalEntities,
  });
  return accounts === "all"
    ? { administrator: true }
    : { administrator: false, accounts };
}

/** The columns, by reference, `listedFor` reads of the outer query. */
export interface ListedColumns {
  /** The Pay group's id. */
  payGroupId: string;
  /** Its Legal Entity's id, from its Copy: null while it's missing. */
  legalEntityId: string;
  /** Its Legal Entity's Account, from its Copy: null when Internal. */
  accountId: string;
}

/**
 * Whether the outer query's row is a Pay group, or a Pay run of one, that
 * `viewer` sees in a list: every one for an Administrator; else one whose
 * Legal Entity belongs to one of their Accounts, or is Internal with a
 * Worker of one of them, not Archived, in the Pay group, as Track's Copies
 * hold them now. A Pay group whose Legal Entity Track's Copies don't hold
 * yet is an Administrator's alone.
 */
export function listedFor(
  viewer: Viewer,
  columns: ListedColumns,
): RawBuilder<boolean> {
  if (viewer.administrator) return sql<boolean>`true`;
  const accounts = [...viewer.accounts];
  const accountId = sql.ref(columns.accountId);
  return sql<boolean>`(${accountId} = any(${accounts}::text[]) or (${sql.ref(
    columns.legalEntityId,
  )} is not null and ${accountId} is null and exists (
    select 1 from worker_copies
    where worker_copies.pay_group_id = ${sql.ref(columns.payGroupId)}
      and not worker_copies.archived
      and worker_copies.account_id = any(${accounts}::text[])
  )))`;
}

/**
 * Whether the outer query's row is one the Account filter of `viewer`'s
 * lists finds for the Account `accountId`: what `listedFor` lists for that
 * Account alone, so its Employer of record's Pay groups too, as Home counts
 * them (ADR 0108). Nothing for an Account that isn't one of theirs, or the
 * filter would tell them whose Workers an Employer of record they share
 * pays.
 */
export function ofAccount(
  viewer: Viewer,
  accountId: string,
  columns: ListedColumns,
): RawBuilder<boolean> {
  return viewer.administrator || viewer.accounts.includes(accountId)
    ? listedFor({ administrator: false, accounts: [accountId] }, columns)
    : sql<boolean>`false`;
}

/**
 * The Accounts, of those `viewer` sees, with a Worker, not Archived, in one
 * of the Pay groups `payGroupIds`, as Track's Copies hold them now: whose
 * Employer of record those of an Internal Legal Entity's are.
 */
export async function employedAccounts(
  db: Kysely<DB>,
  viewer: Viewer,
  payGroupIds: readonly string[],
): Promise<{ id: string; name: string }[]> {
  const accounts = viewer.administrator ? undefined : [...viewer.accounts];
  const rows = await db
    .selectFrom("workerCopies")
    .leftJoin("accountCopies", "accountCopies.id", "workerCopies.accountId")
    .select(["workerCopies.accountId", "accountCopies.name"])
    .distinct()
    .where("workerCopies.archived", "=", false)
    .where(
      "workerCopies.payGroupId",
      "=",
      sql<string>`any(${[...payGroupIds]}::text[])`,
    )
    .$if(accounts !== undefined, (q) =>
      q.where(
        "workerCopies.accountId",
        "=",
        sql<string>`any(${accounts}::text[])`,
      ),
    )
    .execute();
  return rows.flatMap(({ accountId, name }) =>
    accountId === null ? [] : [{ id: accountId, name: name ?? accountId }],
  );
}

/**
 * How `asker`'s User sees the Pay group `payGroupId`, of the Legal Entity
 * `legalEntity` as Track's Copies hold it (`undefined` while they don't),
 * and its Pay runs, or `undefined` if they may not, asked live: an
 * Administrator sees every one; anyone else, one of an Account they hold
 * `can_view_legal_entities` on, by a Check; on an Internal Legal Entity,
 * one with a Worker, not Archived, of one of the Accounts their cached list
 * names, each of those confirmed by a Check, as Entities'
 * `legalEntityViewAs` does (ADR 0064).
 */
export async function payGroupSeenBy(
  db: Kysely<DB>,
  asker: Asker,
  payGroupId: string,
  legalEntity: { accountId: string | null } | undefined,
): Promise<Seen | undefined> {
  if (await isAdministratorAs(asker)) return { administrator: true };
  if (!legalEntity) return undefined;
  const { accountId } = legalEntity;
  if (accountId !== null) {
    return (await asker.check(`account:${accountId}`, canViewLegalEntities))
      ? { administrator: false }
      : undefined;
  }
  const viewable = await asker.listViewable("account", listCache(db), {
    relation: canViewLegalEntities,
  });
  if (viewable === "all") return { administrator: true };
  const employing = await employingAccounts(db, payGroupId, viewable);
  const confirmed = await Promise.all(
    employing.map((id) => asker.check(`account:${id}`, canViewLegalEntities)),
  );
  return confirmed.includes(true) ? { administrator: false } : undefined;
}

/**
 * How `asker`'s User sees the Pay run `id`, as `payGroupSeenBy` says of
 * its Pay group, or `undefined` when Track holds none or they may not.
 */
export async function payRunSeenBy(
  db: Kysely<DB>,
  asker: Asker,
  id: string,
): Promise<Seen | undefined> {
  const row = await db
    .selectFrom("payRuns")
    .leftJoin("payGroupCopies", "payGroupCopies.id", "payRuns.payGroupId")
    .leftJoin(
      "legalEntityCopies",
      "legalEntityCopies.id",
      "payGroupCopies.legalEntityId",
    )
    .select([
      "payRuns.payGroupId",
      "legalEntityCopies.id as legalEntityId",
      "legalEntityCopies.accountId",
    ])
    .where("payRuns.id", "=", id)
    .executeTakeFirst();
  return row && payGroupSeenBy(db, asker, row.payGroupId, legalEntityOf(row));
}

/**
 * The Legal Entity a row names, as `payGroupSeenBy` asks of it, or
 * `undefined` while Track's Copies don't hold it.
 */
export const legalEntityOf = (row: {
  legalEntityId: string | null;
  accountId: string | null;
}) => (row.legalEntityId === null ? undefined : { accountId: row.accountId });

/**
 * Of the Accounts `accountIds`, those with a Worker, not Archived, in the
 * Pay group `payGroupId`, as Track's Copy of Workers holds them now.
 */
async function employingAccounts(
  db: Kysely<DB>,
  payGroupId: string,
  accountIds: readonly string[],
): Promise<string[]> {
  if (accountIds.length === 0) return [];
  const rows = await db
    .selectFrom("workerCopies")
    .select("accountId")
    .distinct()
    .where("payGroupId", "=", payGroupId)
    .where("archived", "=", false)
    .where("accountId", "=", sql<string>`any(${[...accountIds]}::text[])`)
    .execute();
  return rows.flatMap(({ accountId }) => (accountId ? [accountId] : []));
}

/** What only an Administrator sees of a Milestone, live or as it stood. */
interface Withholdable {
  reason: string | null;
  completedBy: unknown;
}

/**
 * `milestone` as `seen` may see it: whole for an Administrator, and for
 * anyone else with its reason and the Author who Completed it withheld.
 * Its name, planned date, state and completed-at stay.
 */
export function withheld<M extends Withholdable>(milestone: M, seen: Seen): M {
  return seen.administrator
    ? milestone
    : { ...milestone, reason: null, completedBy: null };
}
