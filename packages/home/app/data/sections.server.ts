// Whom Home is for, as FGA says (ADRs 0035, 0036): the hats a User wears,
// and the sections anyone but an Administrator has from them: the Accounts
// they manage or cover, the Workers their HR teams cover and their own
// Worker. Every panel hangs on these.
import {
  type Asker,
  canViewLegalEntities,
  coveredByHr,
  FgaUnavailable,
  platform,
} from "@poc/fga";
import { listCache } from "@poc/fga/server";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { offersChoice } from "../lib/account-filter.ts";

export interface Hats {
  administrator: boolean;
  accountOwner: boolean;
  workforceManager: boolean;
  hrManager: boolean;
  payrollManager: boolean;
  accountMember: boolean;
  filesUser: boolean;
  hrTeamMember: boolean;
  accountTeamMember: boolean;
}

const hatQuestions = [
  ["administrator", platform, "administrator"],
  ["accountOwner", "app:account", "member"],
  ["workforceManager", "app:worker", "workforce_manager"],
  ["hrManager", "app:worker", "hr_manager"],
  ["payrollManager", "app:entities", "payroll_manager"],
  ["accountMember", "app:account", "account_member"],
  ["filesUser", "app:files", "can_view"],
  ["hrTeamMember", "app:worker", "hr_team_member"],
  ["accountTeamMember", "app:account", "account_team_member"],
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

export interface NamedAccount {
  id: string;
  name: string;
}

export interface ManagedAccounts {
  active: NamedAccount[];
  archived: NamedAccount[];
  /**
   * The one Account the page is narrowed to: the only one in `active`, or
   * the one asked for while there's a choice (`offersChoice`). `null` for all
   * of them.
   */
  scoped: NamedAccount | null;
  /**
   * Whether they may see the Workers of any Account, Archived ones too and
   * whatever `scoped` is: whether Worker's own list holds any for it.
   */
  managesWorkers: boolean;
  /**
   * The ids of the Accounts, of `scoped` or else of `active`, on which the
   * User wears each hat: none, and they don't wear it here. An Account Owner
   * wears both, an Account team member `payroll` alone.
   */
  hats: {
    workforce: string[];
    payroll: string[];
  };
}

export interface OwnWorker {
  id: string;
  name: string;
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

export interface Sections {
  /** Of none, for a member of Account teams that cover none. */
  accounts: Section<ManagedAccounts>;
  /**
   * The ids of the Workers the User's HR teams cover, Archived ones too
   * (ADR 0123): none for teams that cover nobody.
   */
  coveredWorkers: Section<string[]>;
  worker: Section<OwnWorker>;
}

/**
 * The sections of `asker`'s User, who wears `hats`, an Administrator's
 * aside. `accountId` is the Account asked for: one that's unknown, Archived,
 * not theirs, or of too many to choose from counts as none. Lists come from
 * Home's `list_cache` (ADR 0035), and only those `hats` call for are asked.
 */
export async function resolveSections(
  db: Kysely<DB>,
  asker: Asker,
  hats: Hats,
  accountId: string | null,
): Promise<Sections> {
  const [accounts, coveredWorkers, worker] = await Promise.all([
    unlessUnavailable(() => managedAccounts(db, asker, hats, accountId)),
    unlessUnavailable(async () =>
      hats.hrTeamMember
        ? asker.listHeld("worker", coveredByHr, listCache(db))
        : null,
    ),
    unlessUnavailable(() => ownWorker(db, asker)),
  ]);
  return { accounts, coveredWorkers, worker };
}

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
  const workforce =
    hats.accountOwner || hats.workforceManager || hats.hrManager;
  const payroll =
    hats.accountOwner || hats.payrollManager || hats.accountTeamMember;
  if (!workforce && !payroll && !hats.accountMember) return null;

  const none: string[] = [];
  const list = (relation: string) => listed(db, asker, "account", relation);
  const [viewable, withWorkers, withLegalEntities] = await Promise.all([
    list("can_view"),
    workforce ? list("can_view_workers") : none,
    payroll ? list(canViewLegalEntities) : none,
  ]);
  if (viewable.length === 0 && !hats.accountTeamMember) return null;

  const { active, archived } = await nameAccounts(db, viewable);
  const scoped =
    active.length === 1
      ? active[0]
      : offersChoice(active)
        ? (active.find(({ id }) => id === accountId) ?? null)
        : null;
  const inScope = (scoped ? [scoped] : active).map(({ id }) => id);
  return {
    active,
    archived,
    scoped,
    managesWorkers: withWorkers.length > 0,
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
  if (ids.length === 0) return { active: [], archived: [] };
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
