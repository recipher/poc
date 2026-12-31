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
// - A Payroll team's member manages, and so sees, those of the Legal
//   Entities their teams operate now, by Track's Copy, past ones included
//   (ADR 0127). Someone who is several of these sees what any lets them.
//
// Lists take the Accounts and teams from ListObjects, cached per User in
// Track's `list_cache` for 5 minutes and cleared by Account's and Operations
// team's Events. A Pay run's or Pay group's page asks live: a Check of the
// team operating it and of its Account, or, on an Internal Legal Entity, of
// each Account employing a Worker there. So
// access ends at the next request once FGA or the Copy says so. Each throws
// `FgaUnavailable` when FGA doesn't answer and nothing is cached, never a
// "no".
//
// What a User sees of a Pay run they may see is split by whether they manage
// its Legal Entity (`mayManageAs`), decided for each Pay run: only then do
// they see Notes, Blocked and Skipped reasons, Authors and History
// (`withheld`), move Milestones and add Notes.
import {
  type AskOptions,
  type Asker,
  canManageLegalEntities,
  canViewLegalEntities,
  platform,
} from "@poc/fga";
import { listCache } from "@poc/fga/server";
import { type Kysely, type RawBuilder, sql } from "kysely";

import type { DB } from "../../db/types.ts";

/**
 * Whom a list is for: an Administrator, who sees every Pay run, or anyone
 * else, who sees the Pay runs of `accounts`' Legal Entities and of their
 * EOR workers' Pay groups, and those of the Legal Entities the Payroll teams
 * `operationsTeams` operate, which they manage.
 */
export type Viewer =
  | { administrator: true }
  | {
      administrator: false;
      accounts: readonly string[];
      operationsTeams: readonly string[];
    };

/** How a User sees a Pay run or Pay group they may see. */
export interface Seen {
  /** Whether they manage its Legal Entity, so nothing of it is withheld. */
  manages: boolean;
  /** Whether they may open its Account, if it has one, in the Account App. */
  accountViewable: boolean;
}

/**
 * Whether `asker`'s User is an Administrator: `administrator` on
 * `platform:poc`. Pass `{ mutation: true }` before a write.
 */
export const isAdministratorAs = (asker: Asker, options?: AskOptions) =>
  asker.check(platform, "administrator", options);

/**
 * Whether `asker`'s User may manage the Legal Entity `legalEntity`, as
 * Track's Copies hold it (`undefined` while they don't), and so its Pay runs
 * (ADR 0127): an Administrator, or whoever holds `can_manage_legal_entities`
 * on the Payroll team operating it now. One with no team is an
 * Administrator's alone. Pass `{ mutation: true }` before a write.
 */
export async function mayManageAs(
  asker: Asker,
  legalEntity: { operationsTeamId: string | null } | undefined,
  options?: AskOptions,
): Promise<boolean> {
  if (await isAdministratorAs(asker, options)) return true;
  const team = legalEntity?.operationsTeamId;
  return team
    ? asker.check(`operations_team:${team}`, canManageLegalEntities, options)
    : false;
}

/**
 * Whom `asker`'s User's lists are for: an Administrator, from one Check, or
 * else the Accounts ListObjects gives for `can_view_legal_entities` and the
 * Payroll teams it gives for `can_manage_legal_entities`, each
 * cached in `db`'s `list_cache` (ADR 0035). Throws `FgaUnavailable` when
 * FGA doesn't answer and nothing is cached.
 */
export async function viewerOf(db: Kysely<DB>, asker: Asker): Promise<Viewer> {
  if (await isAdministratorAs(asker)) return { administrator: true };
  const cache = listCache(db);
  const [accounts, operationsTeams] = await Promise.all([
    asker.listViewable("account", cache, { relation: canViewLegalEntities }),
    asker.listViewable("operations_team", cache, {
      relation: canManageLegalEntities,
    }),
  ]);
  return accounts === "all" || operationsTeams === "all"
    ? { administrator: true }
    : { administrator: false, accounts, operationsTeams };
}

/** The columns, by reference, `listedFor` reads of the outer query. */
export interface ListedColumns {
  /** The Pay group's id. */
  payGroupId: string;
  /** Its Legal Entity's id, from its Copy: null while it's missing. */
  legalEntityId: string;
  /** Its Legal Entity's Account, from its Copy: null when Internal. */
  accountId: string;
  /** The team operating its Legal Entity, from its Copy: null for none. */
  operationsTeamId: string;
}

/** Whether a team of `viewer`'s operates the outer query's Legal Entity. */
function managedBy(
  viewer: Viewer & { administrator: false },
  columns: ListedColumns,
): RawBuilder<boolean> {
  return sql<boolean>`coalesce(${sql.ref(columns.operationsTeamId)} = any(${[
    ...viewer.operationsTeams,
  ]}::text[]), false)`;
}

/**
 * Whether the outer query's row is a Pay group, or a Pay run of one, that
 * `viewer` sees in a list: every one for an Administrator; else one whose
 * Legal Entity belongs to one of their Accounts, or is Internal with a
 * Worker of one of them, not Archived, in the Pay group, or is operated by
 * one of their Payroll teams, as Track's Copies hold them now. A Pay group whose Legal Entity Track's Copies don't hold
 * yet is an Administrator's alone.
 */
export function listedFor(
  viewer: Viewer,
  columns: ListedColumns,
): RawBuilder<boolean> {
  if (viewer.administrator) return sql<boolean>`true`;
  const accounts = [...viewer.accounts];
  const accountId = sql.ref(columns.accountId);
  return sql<boolean>`(${managedBy(viewer, columns)} or ${accountId} = any(${accounts}::text[]) or (${sql.ref(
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
 * them (ADR 0108). For an Account that isn't one of theirs, only of what
 * they manage, or the filter would tell them whose Workers an Employer of
 * record they share pays.
 */
export function ofAccount(
  viewer: Viewer,
  accountId: string,
  columns: ListedColumns,
): RawBuilder<boolean> {
  const its = listedFor(
    { administrator: false, accounts: [accountId], operationsTeams: [] },
    columns,
  );
  return viewer.administrator || viewer.accounts.includes(accountId)
    ? its
    : sql<boolean>`(${managedBy(viewer, columns)} and ${its})`;
}

/**
 * The Accounts, of those `viewer` sees, with a Worker, not Archived, in one
 * of the Pay groups `payGroups`, as Track's Copies hold them now: whose
 * Employer of record those of an Internal Legal Entity's are. Every one, in
 * a Pay group they manage.
 */
export async function employedAccounts(
  db: Kysely<DB>,
  viewer: Viewer,
  payGroups: readonly {
    payGroupId: string;
    operationsTeamId: string | null;
  }[],
): Promise<{ id: string; name: string }[]> {
  const ids = (of: typeof payGroups) => of.map(({ payGroupId }) => payGroupId);
  const managed = viewer.administrator
    ? payGroups
    : payGroups.filter(
        ({ operationsTeamId }) =>
          operationsTeamId !== null &&
          viewer.operationsTeams.includes(operationsTeamId),
      );
  const accounts = viewer.administrator ? [] : [...viewer.accounts];
  const rows = await db
    .selectFrom("workerCopies")
    .leftJoin("accountCopies", "accountCopies.id", "workerCopies.accountId")
    .select(["workerCopies.accountId", "accountCopies.name"])
    .distinct()
    .where("workerCopies.archived", "=", false)
    .where(
      "workerCopies.payGroupId",
      "=",
      sql<string>`any(${ids(payGroups)}::text[])`,
    )
    .where((eb) =>
      eb.or([
        eb(
          "workerCopies.payGroupId",
          "=",
          sql<string>`any(${ids(managed)}::text[])`,
        ),
        eb(
          "workerCopies.accountId",
          "=",
          sql<string>`any(${accounts}::text[])`,
        ),
      ]),
    )
    .execute();
  return rows.flatMap(({ accountId, name }) =>
    accountId === null ? [] : [{ id: accountId, name: name ?? accountId }],
  );
}

/**
 * How `asker`'s User sees the Pay group `payGroupId`, of the Legal Entity
 * `legalEntity` as Track's Copies hold it (`undefined` while they don't),
 * and its Pay runs, or `undefined` if they may not, asked live: whoever
 * manages it (`mayManageAs`) sees it; anyone else, one of an Account they hold
 * `can_view_legal_entities` on, by a Check; on an Internal Legal Entity,
 * one with a Worker, not Archived, of one of the Accounts their cached list
 * names, each of those confirmed by a Check, as Entities'
 * `legalEntityViewAs` does (ADR 0064).
 */
export async function payGroupSeenBy(
  db: Kysely<DB>,
  asker: Asker,
  payGroupId: string,
  legalEntity:
    { accountId: string | null; operationsTeamId: string | null } | undefined,
): Promise<Seen | undefined> {
  const accountId = legalEntity?.accountId ?? null;
  if (await mayManageAs(asker, legalEntity)) {
    return {
      manages: true,
      accountViewable:
        accountId === null ||
        (await isAdministratorAs(asker)) ||
        (await asker.check(`account:${accountId}`, "can_view")),
    };
  }
  if (!legalEntity) return undefined;
  // Whoever views an Account's Legal Entities may view the Account.
  const viewing = { manages: false, accountViewable: true };
  if (accountId !== null) {
    return (await asker.check(`account:${accountId}`, canViewLegalEntities))
      ? viewing
      : undefined;
  }
  const viewable = await asker.listViewable("account", listCache(db), {
    relation: canViewLegalEntities,
  });
  // Only an Administrator sees every Account, and they've been let in.
  if (viewable === "all") return undefined;
  const employing = await employingAccounts(db, payGroupId, viewable);
  const confirmed = await Promise.all(
    employing.map((id) => asker.check(`account:${id}`, canViewLegalEntities)),
  );
  return confirmed.includes(true) ? viewing : undefined;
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
  const row = await payRunParents(db, id);
  return row && payGroupSeenBy(db, asker, row.payGroupId, legalEntityOf(row));
}

/**
 * Whether `asker`'s User may manage the Pay run `id`, as `mayManageAs` says
 * of its Legal Entity: always, for an Administrator, even while Track holds
 * no such Pay run.
 */
export async function mayManagePayRunAs(
  db: Kysely<DB>,
  asker: Asker,
  id: string,
  options?: AskOptions,
): Promise<boolean> {
  const row = await payRunParents(db, id);
  return mayManageAs(asker, row && legalEntityOf(row), options);
}

/** The Pay group, Account and team of the Pay run `id`, by Track's Copies. */
const payRunParents = (db: Kysely<DB>, id: string) =>
  db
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
      "legalEntityCopies.operationsTeamId",
    ])
    .where("payRuns.id", "=", id)
    .executeTakeFirst();

/**
 * The Legal Entity a row names, as `payGroupSeenBy` asks of it, or
 * `undefined` while Track's Copies don't hold it.
 */
export const legalEntityOf = (row: {
  legalEntityId: string | null;
  accountId: string | null;
  operationsTeamId: string | null;
}) =>
  row.legalEntityId === null
    ? undefined
    : { accountId: row.accountId, operationsTeamId: row.operationsTeamId };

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

/** What only whoever manages it sees of a Milestone, live or as it stood. */
interface Withholdable {
  reason: string | null;
  completedBy: unknown;
}

/**
 * `milestone` as `seen` may see it: whole if they manage its Pay run, and
 * otherwise with its reason and the Author who Completed it withheld.
 * Its name, planned date, state and completed-at stay.
 */
export function withheld<M extends Withholdable>(milestone: M, seen: Seen): M {
  return seen.manages
    ? milestone
    : { ...milestone, reason: null, completedBy: null };
}
