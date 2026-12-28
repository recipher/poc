// Whom Home is for, as FGA says (ADRs 0035, 0036): the hats a User wears,
// and the two sections anyone but an Administrator has from them, the
// Accounts they manage and their own Worker. Every panel hangs on these.
import {
  type Asker,
  canViewLegalEntities,
  FgaUnavailable,
  platform,
} from "@poc/fga";
import { listCache } from "@poc/fga/server";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";

/**
 * The hats a User wears anywhere, from the Apps' memberships. Which Accounts
 * they wear them on is for `resolveSections` to list.
 */
export interface Hats {
  administrator: boolean;
  accountOwner: boolean;
  workforceManager: boolean;
  payrollManager: boolean;
  accountMember: boolean;
  /** Not a hat: whether they may use Files at all, on either side. */
  filesUser: boolean;
}

const hatQuestions = [
  ["administrator", platform, "administrator"],
  ["accountOwner", "app:account", "member"],
  ["workforceManager", "app:worker", "workforce_manager"],
  ["payrollManager", "app:entities", "payroll_manager"],
  ["accountMember", "app:account", "account_member"],
  ["filesUser", "app:files", "can_view"],
] as const satisfies [keyof Hats, string, string][];

/**
 * The hats `asker`'s User wears, from one BatchCheck, which accepts FGA's
 * lag: a newly gained one shows on the next visit. Throws `FgaUnavailable`
 * when FGA doesn't answer.
 */
export async function askHats(asker: Asker): Promise<Hats> {
  const answers = await asker.checkEach(
    hatQuestions.map(([, object, relation]) => ({ object, relation })),
  );
  return Object.fromEntries(
    hatQuestions.map(([hat], i) => [hat, answers[i]]),
  ) as unknown as Hats;
}

/** An Account by its name, or its id while Home's Copy doesn't hold one. */
export interface NamedAccount {
  id: string;
  name: string;
}

/** The Accounts a User owns or is a member of, and what they do there. */
export interface ManagedAccounts {
  /** Those not Archived, by name. */
  active: NamedAccount[];
  archived: NamedAccount[];
  /**
   * The one Account the page is narrowed to: the one asked for, or the only
   * one in `active`. `null` for all of them.
   */
  scoped: NamedAccount | null;
  /**
   * The ids of the Accounts, of `scoped` or else of `active`, on which the
   * User wears each hat: none, and they don't wear it here. An Account Owner
   * wears both.
   */
  hats: {
    /** Sees the Account's Workers, and their Time. */
    workforce: string[];
    /** Sees the Account's Legal Entities, and their Pay runs. */
    payroll: string[];
  };
}

/** The User's own Worker. */
export interface OwnWorker {
  id: string;
  /** Their name, or their id while Home's Copy doesn't hold it. */
  name: string;
  /** Worker's status, or `null` while Home's Copy doesn't hold them. */
  status: string | null;
  country: string | null;
  /**
   * Their Account's name, or its id, as above; `null` when Unallocated, and
   * `undefined` while Home's Copy doesn't say.
   */
  accountName: string | null | undefined;
  archived: boolean;
}

/**
 * What a section holds; or `null`, for a User who has no such section; or
 * `"unavailable"`, when FGA didn't answer and nothing was cached, so Home
 * can't say, and asks no App for that section's sake either.
 */
export type Section<T> = T | "unavailable" | null;

/** Home's sections, for anyone but an Administrator. */
export interface Sections {
  accounts: Section<ManagedAccounts>;
  worker: Section<OwnWorker>;
}

/**
 * The sections of `asker`'s User, who wears `hats`, an Administrator's
 * aside. `accountId` is the Account asked for: one that's unknown, Archived
 * or not theirs counts as none. Lists come from Home's `list_cache` (ADR
 * 0035), and only those `hats` call for are asked.
 */
export async function resolveSections(
  db: Kysely<DB>,
  asker: Asker,
  hats: Hats,
  accountId: string | null,
): Promise<Sections> {
  const [accounts, worker] = await Promise.all([
    unlessUnavailable(() => managedAccounts(db, asker, hats, accountId)),
    unlessUnavailable(() => ownWorker(db, asker)),
  ]);
  return { accounts, worker };
}

/** `resolve`'s section, or `"unavailable"` if FGA didn't answer for it. */
async function unlessUnavailable<T>(
  resolve: () => Promise<T | null>,
): Promise<Section<T>> {
  try {
    return await resolve();
  } catch (error) {
    if (error instanceof FgaUnavailable) return "unavailable";
    throw error;
  }
}

/** The ids of the records of `type` that `asker`'s User is `relation` of. */
async function listed(
  db: Kysely<DB>,
  asker: Asker,
  type: "account" | "worker",
  relation: string,
): Promise<string[]> {
  const ids = await asker.listViewable(type, listCache(db), { relation });
  // Only an Administrator's is "all", and they have no sections.
  return ids === "all" ? [] : ids;
}

async function managedAccounts(
  db: Kysely<DB>,
  asker: Asker,
  hats: Hats,
  accountId: string | null,
): Promise<ManagedAccounts | null> {
  const workforce = hats.accountOwner || hats.workforceManager;
  const payroll = hats.accountOwner || hats.payrollManager;
  if (!workforce && !payroll && !hats.accountMember) return null;

  const none: string[] = [];
  const list = (relation: string) => listed(db, asker, "account", relation);
  const [viewable, withWorkers, withLegalEntities] = await Promise.all([
    list("can_view"),
    workforce ? list("can_view_workers") : none,
    payroll ? list(canViewLegalEntities) : none,
  ]);
  if (viewable.length === 0) return null;

  const { active, archived } = await nameAccounts(db, viewable);
  const scoped =
    active.find(({ id }) => id === accountId) ??
    (active.length === 1 ? active[0] : null);
  const inScope = (scoped ? [scoped] : active).map(({ id }) => id);
  return {
    active,
    archived,
    scoped,
    hats: {
      workforce: inScope.filter((id) => withWorkers.includes(id)),
      payroll: inScope.filter((id) => withLegalEntities.includes(id)),
    },
  };
}

/**
 * The Accounts `ids`, by name, apart from the Archived ones. One Home's Copy
 * doesn't hold yet counts as active: FGA says it's there.
 */
async function nameAccounts(
  db: Kysely<DB>,
  ids: string[],
): Promise<Pick<ManagedAccounts, "active" | "archived">> {
  const rows = await db
    .selectFrom("accountCopies")
    .select(["id", "name", "archived"])
    .where("id", "in", ids)
    .execute();
  const held = new Map(rows.map((row) => [row.id, row]));
  const accounts = ids
    .map((id) => ({ id, name: held.get(id)?.name ?? id }))
    .sort(
      (a, b) => a.name.localeCompare(b.name, "en-GB") || (a.id < b.id ? -1 : 1),
    );
  const isArchived = ({ id }: NamedAccount) => held.get(id)?.archived === true;
  return {
    active: accounts.filter((account) => !isArchived(account)),
    archived: accounts.filter(isArchived),
  };
}

/**
 * The Worker `asker`'s User owns: one, by Worker's own rule, so if a list
 * holds more, as while one is handed on, one that isn't Archived.
 */
async function ownWorker(
  db: Kysely<DB>,
  asker: Asker,
): Promise<OwnWorker | null> {
  const ids = await listed(db, asker, "worker", "owner");
  const [id] = ids;
  if (id === undefined) return null;
  const row = await db
    .selectFrom("workerCopies")
    .leftJoin("accountCopies", "accountCopies.id", "workerCopies.accountId")
    .select((eb) => [
      "workerCopies.id",
      eb.fn.coalesce("workerCopies.name", "workerCopies.id").as("name"),
      "workerCopies.status",
      "workerCopies.country",
      eb.fn
        .coalesce("accountCopies.name", "workerCopies.accountId")
        .as("accountName"),
      "workerCopies.archived",
      // A row without a name is from before the Copy kept an Account either.
      eb("workerCopies.name", "is not", null).as("filled"),
    ])
    .where("workerCopies.id", "in", ids)
    .orderBy("workerCopies.archived")
    .orderBy("workerCopies.id")
    .limit(1)
    .executeTakeFirst();
  if (!row) {
    return {
      id,
      name: id,
      status: null,
      country: null,
      accountName: undefined,
      archived: false,
    };
  }
  const { filled, accountName, ...worker } = row;
  return { ...worker, accountName: filled ? accountName : undefined };
}
